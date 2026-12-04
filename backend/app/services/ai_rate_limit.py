"""Per-user limits on AI grading, so one user (or one stuck button) cannot spend the whole Gemini quota.

Two sliding windows per user: AI_RATE_LIMIT_PER_MINUTE requests per 60 s and AI_RATE_LIMIT_PER_DAY per 24 h
(0 turns a window off). Counts live in memory: one backend process, and a restart starts them again at zero.

The gateway charges a request once, at its first generate_content call, and refunds it when Gemini itself
refused (busy, daily quota, bad key) before anything succeeded. See gemini_gateway.
"""

import logging
import math
import time
from collections import defaultdict, deque
from collections.abc import Callable
from dataclasses import dataclass
from threading import Lock

from app.core.ai_errors import UserRateLimited

logger = logging.getLogger(__name__)

MINUTE_S = 60.0
DAY_S = 24 * 3600.0


@dataclass(frozen=True)
class Charge:
    user_id: int
    at: float


class AiRateLimiter:
    def __init__(self, per_minute: int, per_day: int, *, clock: Callable[[], float] = time.monotonic):
        self.windows = [("minute", per_minute, MINUTE_S), ("day", per_day, DAY_S)]
        self.clock = clock
        self._stamps: dict[int, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def charge(self, user_id: int) -> Charge:
        """Count one AI request for `user_id`, or raise UserRateLimited without counting it."""
        with self._lock:
            now = self.clock()
            stamps = self._stamps[user_id]
            longest = max((span for _, limit, span in self.windows if limit > 0), default=0.0)
            while stamps and stamps[0] <= now - longest:
                stamps.popleft()
            for window, limit, span in self.windows:
                if limit <= 0:
                    continue
                inside = [t for t in stamps if t > now - span]
                if len(inside) >= limit:
                    retry_after = max(1, math.ceil(inside[0] + span - now))
                    logger.info("rate_limited", extra={"user_id": user_id, "window": window,
                                                       "retry_after_s": retry_after})
                    raise UserRateLimited(retry_after, window, limit)
            stamps.append(now)
            return Charge(user_id, now)

    def refund(self, charge: Charge) -> None:
        """Take back one charge, e.g. when Gemini refused the request before it did any work."""
        with self._lock:
            stamps = self._stamps.get(charge.user_id)
            if stamps and charge.at in stamps:
                stamps.remove(charge.at)

    def used(self, user_id: int) -> int:
        """Requests counted for `user_id` in the longest active window (for tests and diagnostics)."""
        with self._lock:
            return len(self._stamps.get(user_id, ()))


_limiter: AiRateLimiter | None = None
_limiter_lock = Lock()


def get_rate_limiter() -> AiRateLimiter:
    """The process-wide limiter, built from settings on first use."""
    global _limiter
    with _limiter_lock:
        if _limiter is None:
            from app.core.config import get_settings

            settings = get_settings()
            _limiter = AiRateLimiter(settings.ai_rate_limit_per_minute, settings.ai_rate_limit_per_day)
        return _limiter


def reset_rate_limiter() -> None:
    """Forget every count and rebuild from settings on next use (tests)."""
    global _limiter
    with _limiter_lock:
        _limiter = None
