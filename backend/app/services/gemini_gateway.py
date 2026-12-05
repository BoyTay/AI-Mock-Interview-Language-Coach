"""Every call to Gemini goes through `GeminiGateway`.

It gives each call a timeout, retries the failures that are worth retrying (5xx, a connection that never got
through, a per-minute 429 that clears within seconds), remembers a used-up daily quota until it resets, and turns
every failure into one of the `AiError` classes. It never retries a daily-quota 429: that only burns calls.

A route wraps its AI work in `ai_request(...)`: that sets the request's deadline (no attempt or retry may run past
it) and the user it charges against the per-user limits.

Each attempt logs one `gemini_call` record with what happened, never what was sent or received.
"""

import logging
import math
import random
import re
import time
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from threading import Lock

import httpx
from google.genai import errors as genai_errors
from google.genai import types

from app.core.config import Settings
from app.core.errors import AppError
from app.core.ai_errors import (
    AiBusy,
    AiError,
    AiNotConfigured,
    AiQuotaExhausted,
    AiRejectedInput,
    AiTimeout,
    AiUnavailable,
)

logger = logging.getLogger(__name__)

DEFAULT_RETRY_AFTER_SECONDS = 30
_RETRYABLE_5XX = {500, 502, 503, 504}
_DELAY = re.compile(r"^\s*(\d+(?:\.\d+)?)s\s*$")


@dataclass(frozen=True)
class GatewayConfig:
    timeout_s: float = 45.0
    audio_timeout_s: float = 100.0
    max_retries: int = 2
    base_delay_s: float = 1.0
    max_delay_s: float = 8.0
    # A per-minute 429 asking for a longer wait than this goes back to the user instead of being waited out.
    short_retry_max_s: int = 10
    # A retry must leave at least this much of the request's deadline for the call itself.
    min_remaining_s: float = 10.0


# --- the request context -----------------------------------------------------------------------------------


@dataclass
class _RequestState:
    user_id: int | None
    deadline: float | None  # a time.monotonic() value
    charge: object | None = None
    succeeded: bool = False


_REQUEST: ContextVar[_RequestState | None] = ContextVar("ai_request", default=None)


@contextmanager
def ai_request(*, user_id: int | None, budget_s: float | None, started_at: float | None = None) -> Iterator[None]:
    """Run the enclosed AI calls for `user_id` with `budget_s` seconds in total, counted from `started_at`."""
    start = time.monotonic() if started_at is None else started_at
    state = _RequestState(user_id=user_id, deadline=None if budget_s is None else start + budget_s)
    token = _REQUEST.set(state)
    try:
        yield
    finally:
        _REQUEST.reset(token)


def remaining_seconds() -> float | None:
    """Seconds left before the current request's deadline; None outside a request or without a deadline."""
    state = _REQUEST.get()
    if state is None or state.deadline is None:
        return None
    return state.deadline - time.monotonic()


# --- daily quota ---------------------------------------------------------------------------------------------


class QuotaMemory:
    """Models whose daily quota is used up, and until when. Lost on restart, which is the way to clear it early."""

    def __init__(self):
        self._until: dict[str, datetime] = {}
        self._lock = Lock()

    def exhausted_until(self, model: str, now: datetime) -> datetime | None:
        with self._lock:
            until = self._until.get(model)
            if until is not None and until <= now:
                del self._until[model]
                return None
            return until

    def mark(self, model: str, until: datetime) -> None:
        with self._lock:
            self._until[model] = until

    def clear(self) -> None:
        with self._lock:
            self._until.clear()


QUOTA_MEMORY = QuotaMemory()

_tz_warning_logged = False


def _pacific():
    # Gemini API daily quotas (requests per day) reset at midnight Pacific time:
    # https://ai.google.dev/gemini-api/docs/rate-limits
    global _tz_warning_logged
    try:
        from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

        try:
            return ZoneInfo("America/Los_Angeles")
        except ZoneInfoNotFoundError:
            pass
    except ImportError:
        pass
    if not _tz_warning_logged:
        _tz_warning_logged = True
        logger.warning("tzdata_missing", extra={"fallback": "UTC-8"})
    from datetime import timezone

    return timezone(timedelta(hours=-8))


def seconds_until_pacific_midnight(now: datetime) -> int:
    pacific = _pacific()
    local = now.astimezone(pacific)
    next_day = (local + timedelta(days=1)).date()
    midnight = datetime(next_day.year, next_day.month, next_day.day, tzinfo=pacific)
    return max(1, math.ceil((midnight.astimezone(UTC) - now.astimezone(UTC)).total_seconds()))


# --- reading Gemini's errors -----------------------------------------------------------------------------------


def _error_details(exc: genai_errors.APIError) -> list[dict]:
    body = exc.details if isinstance(exc.details, dict) else {}
    error = body.get("error") if isinstance(body.get("error"), dict) else {}
    details = error.get("details")
    return [d for d in details if isinstance(d, dict)] if isinstance(details, list) else []


@dataclass(frozen=True)
class _QuotaInfo:
    retry_after: int | None
    daily: bool
    quota_id: str | None


def _quota_info(exc: genai_errors.APIError) -> _QuotaInfo:
    retry_after = None
    quota_ids: list[str] = []
    for detail in _error_details(exc):
        kind = str(detail.get("@type", ""))
        if kind.endswith("RetryInfo"):
            match = _DELAY.match(str(detail.get("retryDelay", "")))
            if match:
                retry_after = max(1, math.ceil(float(match.group(1))))
        elif kind.endswith("QuotaFailure"):
            violations = detail.get("violations")
            for violation in violations if isinstance(violations, list) else []:
                if isinstance(violation, dict) and isinstance(violation.get("quotaId"), str):
                    quota_ids.append(violation["quotaId"])
    daily = any("PerDay" in quota_id for quota_id in quota_ids)
    return _QuotaInfo(retry_after, daily, quota_ids[0] if quota_ids else None)


def _reasons(exc: genai_errors.APIError) -> set[str]:
    return {str(d.get("reason")) for d in _error_details(exc) if d.get("reason")}


# --- the gateway -------------------------------------------------------------------------------------------------


@dataclass
class _Failure:
    error: Exception
    wait: float | None  # seconds to wait before a retry; None means do not retry
    http_status: int | None = None
    quota_id: str | None = None


def _resolve_limiter():
    """The process-wide per-user limiter (AI_RATE_LIMIT_PER_MINUTE / _PER_DAY)."""
    from app.services.ai_rate_limit import get_rate_limiter

    return get_rate_limiter()


class GeminiGateway:
    def __init__(
        self,
        client,
        config: GatewayConfig = GatewayConfig(),
        *,
        sleep: Callable[[float], None] = time.sleep,
        clock: Callable[[], float] = time.monotonic,
        now: Callable[[], datetime] = lambda: datetime.now(UTC),
        rand: Callable[[], float] = random.random,
        quota_memory: QuotaMemory = QUOTA_MEMORY,
        limiter=None,
    ):
        self.client = client
        self.config = config
        self.sleep = sleep
        self.clock = clock
        self.now = now
        self.rand = rand
        self.quota_memory = quota_memory
        self.limiter = limiter

    def generate(
        self, *, operation: str, model: str, contents, config: types.GenerateContentConfig, has_audio: bool
    ) -> types.GenerateContentResponse:
        base_timeout = self.config.audio_timeout_s if has_audio else self.config.timeout_s
        return self._run(
            operation,
            model,
            base_timeout,
            lambda timeout_s: self.client.models.generate_content(
                model=model, contents=contents, config=_with_timeout(config, timeout_s)
            ),
            retry_read_timeout=False,
            chargeable=True,
        )

    def embed(
        self, *, operation: str, model: str, contents: list[str], config: types.EmbedContentConfig
    ) -> types.EmbedContentResponse:
        return self._run(
            operation,
            model,
            self.config.timeout_s,
            lambda timeout_s: self.client.models.embed_content(
                model=model, contents=contents, config=_with_timeout(config, timeout_s)
            ),
            retry_read_timeout=True,
            chargeable=False,
        )

    # -- internals --

    def _run(self, operation, model, base_timeout, call, *, retry_read_timeout: bool, chargeable: bool):
        state = _REQUEST.get()
        user_id = state.user_id if state else None

        until = self.quota_memory.exhausted_until(model, self.now())
        if until is not None:
            error = AiQuotaExhausted(max(1, math.ceil((until - self.now()).total_seconds())))
            self._log(operation, model, 0, 0.0, "failed", user_id, error=error, skipped=True)
            self._refund_if_needed(state, error)
            raise error

        if chargeable:
            self._charge_if_needed(state)

        attempt = 0
        while True:
            attempt += 1
            remaining = self._remaining(state)
            if remaining is not None and remaining <= 0:
                error = AiTimeout()
                self._log(operation, model, attempt, 0.0, "failed", user_id, error=error, skipped=True)
                raise error
            timeout_s = base_timeout if remaining is None else min(base_timeout, remaining)

            started = self.clock()
            try:
                response = call(timeout_s)
            except Exception as exc:
                duration = self.clock() - started
                failure = self._classify(exc, model, retry_read_timeout, attempt)
                remaining = self._remaining(state)
                can_retry = (
                    failure.wait is not None
                    and attempt <= self.config.max_retries
                    and (remaining is None or remaining >= failure.wait + self.config.min_remaining_s)
                )
                self._log(
                    operation, model, attempt, duration, "retry" if can_retry else "failed", user_id,
                    error=failure.error, http_status=failure.http_status, quota_id=failure.quota_id,
                )
                if not can_retry:
                    self._refund_if_needed(state, failure.error)
                    if failure.error is exc:
                        raise
                    raise failure.error from exc
                self.sleep(failure.wait)
                continue

            if state is not None:
                state.succeeded = True
            self._log(operation, model, attempt, self.clock() - started, "ok", user_id)
            return response

    def _remaining(self, state: _RequestState | None) -> float | None:
        if state is None or state.deadline is None:
            return None
        return state.deadline - self.clock()

    def _backoff(self, attempt: int) -> float:
        delay = min(self.config.max_delay_s, self.config.base_delay_s * 2 ** (attempt - 1))
        return min(self.config.max_delay_s, delay * (1 + 0.5 * self.rand()))

    def _classify(self, exc: Exception, model: str, retry_read_timeout: bool, attempt: int) -> _Failure:
        if isinstance(exc, genai_errors.APIError):
            status = exc.code
            if status == 429:
                info = _quota_info(exc)
                if info.daily:
                    retry_after = seconds_until_pacific_midnight(self.now())
                    self.quota_memory.mark(model, self.now() + timedelta(seconds=retry_after))
                    return _Failure(AiQuotaExhausted(retry_after), None, status, info.quota_id)
                retry_after = info.retry_after or DEFAULT_RETRY_AFTER_SECONDS
                wait = None
                if retry_after <= self.config.short_retry_max_s:
                    wait = retry_after * (1 + 0.1 * self.rand())
                return _Failure(AiBusy(retry_after), wait, status, info.quota_id)
            if status in (401, 403) or (status == 400 and "API_KEY_INVALID" in _reasons(exc)):
                return _Failure(AiNotConfigured(), None, status)
            if status in _RETRYABLE_5XX:
                return _Failure(AiUnavailable(), self._backoff(attempt), status)
            if status >= 500:
                return _Failure(AiUnavailable(), None, status)
            return _Failure(AiRejectedInput(status), None, status)
        if isinstance(exc, (httpx.ConnectError, httpx.ConnectTimeout)):
            # The request never reached Gemini, so a retry costs nothing.
            return _Failure(AiTimeout(), self._backoff(attempt))
        if isinstance(exc, httpx.TransportError):
            # Read/write timeouts, a reset or dropped connection: the request may have reached Gemini and been
            # counted, so only cheap embeddings are worth asking again.
            return _Failure(AiTimeout(), self._backoff(attempt) if retry_read_timeout else None)
        return _Failure(exc, None)

    def _charge_if_needed(self, state: _RequestState | None) -> None:
        if state is None or state.user_id is None or state.charge is not None:
            return
        limiter = self.limiter if self.limiter is not None else _resolve_limiter()
        if limiter is not None:
            state.charge = limiter.charge(state.user_id)

    def _refund_if_needed(self, state: _RequestState | None, error: Exception) -> None:
        if state is None or state.charge is None or state.succeeded:
            return
        if not isinstance(error, (AiBusy, AiQuotaExhausted, AiNotConfigured)):
            return
        limiter = self.limiter if self.limiter is not None else _resolve_limiter()
        if limiter is not None:
            limiter.refund(state.charge)
            state.charge = None

    def _log(self, operation, model, attempt, duration_s, outcome, user_id, *, error=None, http_status=None,
             quota_id=None, skipped=False) -> None:
        fields = {
            "operation": operation,
            "model": model,
            "attempt": attempt,
            "duration_ms": round(duration_s * 1000),
            "outcome": outcome,
            "user_id": user_id,
        }
        if error is not None:
            fields["error_kind"] = type(error).__name__
            if isinstance(error, AiError) and error.retry_after is not None:
                fields["retry_after_s"] = error.retry_after
        if http_status is not None:
            fields["http_status"] = http_status
        if quota_id is not None:
            fields["quota_id"] = quota_id
        if skipped:
            fields["skipped"] = True
        level = logging.INFO if outcome == "ok" else logging.WARNING
        if isinstance(error, (AiNotConfigured, AiRejectedInput)):
            level = logging.ERROR
        logger.log(level, "gemini_call", extra=fields)


def build_gateway(settings: Settings) -> GeminiGateway:
    """The gateway for the configured API key; 503 AI_NOT_CONFIGURED when there is none."""
    if not settings.gemini_api_key:
        raise AppError(503, "AI_NOT_CONFIGURED", "GEMINI_API_KEY is not set")
    from google import genai

    config = GatewayConfig(
        timeout_s=settings.gemini_timeout_seconds, audio_timeout_s=settings.gemini_audio_timeout_seconds
    )
    options = {}
    if settings.gemini_base_url:
        options["http_options"] = types.HttpOptions(base_url=settings.gemini_base_url)
    return GeminiGateway(genai.Client(api_key=settings.gemini_api_key, **options), config)


def _with_timeout(config, timeout_s: float):
    """A copy of `config` whose HTTP timeout (milliseconds) is `timeout_s`."""
    options = config.http_options.model_copy() if config.http_options else types.HttpOptions()
    options.timeout = max(1, int(timeout_s * 1000))
    return config.model_copy(update={"http_options": options})
