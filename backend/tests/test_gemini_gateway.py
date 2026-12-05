import logging
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from google.genai import types

from app.core.ai_errors import AiBusy, AiNotConfigured, AiQuotaExhausted, AiRejectedInput, AiTimeout, AiUnavailable
from app.services.gemini_gateway import GeminiGateway, QuotaMemory, ai_request, seconds_until_pacific_midnight
from tests.gateway_helpers import PER_DAY, PER_MINUTE, FakeClient, client_error, quota_error, server_error

# 07:00 PST: the next Pacific midnight is 17 hours away.
FIXED_NOW = datetime(2026, 12, 4, 15, 0, tzinfo=UTC)
OK = "ok-response"
TEXT_MODEL = "gemini-2.5-flash"
EMBED_MODEL = "gemini-embedding-001"


class Clock:
    def __init__(self):
        self.t = 1000.0

    def __call__(self):
        return self.t


class Harness:
    def __init__(self, script, now=FIXED_NOW, memory=None):
        self.client = FakeClient(script)
        self.clock = Clock()
        self.sleeps = []
        self.now = now
        self.memory = memory or QuotaMemory()

        def sleep(seconds):
            self.sleeps.append(seconds)
            self.clock.t += seconds

        self.gateway = GeminiGateway(
            self.client, sleep=sleep, clock=self.clock, now=lambda: self.now, rand=lambda: 0.0,
            quota_memory=self.memory,
        )

    @property
    def calls(self):
        return self.client.models.calls

    def generate(self, has_audio=False, contents="prompt", model=TEXT_MODEL):
        return self.gateway.generate(
            operation="writing_eval", model=model, contents=contents,
            config=types.GenerateContentConfig(temperature=0.1), has_audio=has_audio,
        )

    def embed(self):
        return self.gateway.embed(
            operation="embed_query", model=EMBED_MODEL, contents=["q"], config=types.EmbedContentConfig()
        )


def sdk_timeout_ms(call):
    return call[1]["config"].http_options.timeout


def test_success_first_try():
    h = Harness([OK])
    assert h.generate() == OK
    assert len(h.calls) == 1 and h.sleeps == []


def test_timeout_passed_to_sdk():
    h = Harness([OK, OK])
    h.generate()
    h.generate(has_audio=True)
    assert sdk_timeout_ms(h.calls[0]) == 45000
    assert sdk_timeout_ms(h.calls[1]) == 100000


def test_retries_5xx_then_succeeds():
    h = Harness([server_error(503), server_error(500), OK])
    assert h.generate() == OK
    assert h.sleeps == [1.0, 2.0]


def test_5xx_exhausted_raises_unavailable():
    h = Harness([server_error(503)] * 3)
    with pytest.raises(AiUnavailable):
        h.generate()
    assert len(h.calls) == 3


def test_short_429_waits_retry_delay():
    h = Harness([quota_error("4s", PER_MINUTE), OK])
    assert h.generate() == OK
    assert h.sleeps == [4]


def test_long_429_not_retried():
    h = Harness([quota_error("37s", PER_MINUTE)])
    with pytest.raises(AiBusy) as exc:
        h.generate()
    assert exc.value.retry_after == 37
    assert len(h.calls) == 1


def test_429_without_details_is_short_term_30s():
    h = Harness([quota_error()])
    with pytest.raises(AiBusy) as exc:
        h.generate()
    assert exc.value.retry_after == 30
    assert len(h.calls) == 1


def test_429_with_bad_retry_delay():
    h = Harness([quota_error("abc", PER_MINUTE)])
    with pytest.raises(AiBusy) as exc:
        h.generate()
    assert exc.value.retry_after == 30


def test_daily_quota_not_retried_and_remembered():
    h = Harness([quota_error("20s", PER_DAY)])
    with pytest.raises(AiQuotaExhausted) as exc:
        h.generate()
    assert exc.value.retry_after == 61200
    with pytest.raises(AiQuotaExhausted):
        h.generate()
    assert len(h.calls) == 1


def test_quota_memory_is_per_model():
    h = Harness([quota_error("20s", PER_DAY), OK])
    with pytest.raises(AiQuotaExhausted):
        h.generate()
    assert h.embed() == OK
    assert len(h.calls) == 2


def test_quota_memory_expires_at_reset():
    h = Harness([quota_error("20s", PER_DAY), OK])
    with pytest.raises(AiQuotaExhausted):
        h.generate()
    h.now = FIXED_NOW + timedelta(hours=17, seconds=1)
    assert h.generate() == OK


def test_generate_read_timeout_not_retried():
    h = Harness([httpx.ReadTimeout("x")])
    with pytest.raises(AiTimeout):
        h.generate()
    assert len(h.calls) == 1


def test_embed_read_timeout_retried():
    h = Harness([httpx.ReadTimeout("x"), OK])
    assert h.embed() == OK


def test_connect_error_retried():
    h = Harness([httpx.ConnectError("x"), OK])
    assert h.generate() == OK


@pytest.mark.parametrize(
    "error",
    [httpx.ReadError("reset"), httpx.WriteError("broken pipe"), httpx.RemoteProtocolError("disconnected")],
)
def test_generate_transport_error_after_sending_is_timeout_not_retried(error):
    # The request may have reached Gemini and been counted, so a retry could spend another call.
    h = Harness([error, OK])
    with pytest.raises(AiTimeout):
        h.generate()
    assert len(h.calls) == 1


@pytest.mark.parametrize("error", [httpx.ReadError("reset"), httpx.RemoteProtocolError("disconnected")])
def test_embed_transport_error_retried(error):
    h = Harness([error, OK])
    assert h.embed() == OK


def test_bad_api_key_is_not_configured():
    h = Harness([client_error(400, "INVALID_ARGUMENT", reason="API_KEY_INVALID"), client_error(403, "PERMISSION_DENIED")])
    with pytest.raises(AiNotConfigured):
        h.generate(has_audio=True)
    with pytest.raises(AiNotConfigured):
        h.generate()
    assert len(h.calls) == 2


def test_other_400_is_rejected_input():
    h = Harness([client_error(400, "INVALID_ARGUMENT")])
    with pytest.raises(AiRejectedInput) as exc:
        h.generate(has_audio=True)
    assert exc.value.http_status == 400
    assert len(h.calls) == 1


def test_no_retry_when_deadline_too_close():
    h = Harness([server_error(503), OK])
    with ai_request(user_id=None, budget_s=10.5, started_at=h.clock()):
        with pytest.raises(AiUnavailable):
            h.generate()
    assert len(h.calls) == 1


def test_deadline_already_spent_raises_timeout():
    h = Harness([OK])
    with ai_request(user_id=None, budget_s=5, started_at=h.clock()):
        h.clock.t += 6
        with pytest.raises(AiTimeout):
            h.generate()
    assert h.calls == []


def test_timeout_capped_by_deadline():
    h = Harness([OK])
    with ai_request(user_id=None, budget_s=30, started_at=h.clock()):
        h.generate()
    assert sdk_timeout_ms(h.calls[0]) <= 30000


def test_logs_each_attempt_without_content(caplog):
    h = Harness([server_error(503), OK])
    with caplog.at_level(logging.INFO, logger="app.services.gemini_gateway"):
        h.generate(contents="SECRET ESSAY")
    records = [r for r in caplog.records if r.getMessage() == "gemini_call"]
    assert [r.outcome for r in records] == ["retry", "ok"]
    assert [r.attempt for r in records] == [1, 2]
    assert records[0].http_status == 503 and records[0].operation == "writing_eval"
    assert all("SECRET ESSAY" not in str(vars(r)) for r in caplog.records)


def test_seconds_until_pacific_midnight():
    assert seconds_until_pacific_midnight(FIXED_NOW) == 61200
    assert seconds_until_pacific_midnight(datetime(2026, 7, 1, 6, 30, tzinfo=UTC)) == 1800


# --- per-user limits through the gateway ------------------------------------------------------------------------


class RecordingLimiter:
    def __init__(self):
        self.charges = []
        self.refunds = []

    def charge(self, user_id):
        token = (user_id, len(self.charges))
        self.charges.append(token)
        return token

    def refund(self, charge):
        self.refunds.append(charge)


def limited_harness(script):
    h = Harness(script)
    h.limiter = RecordingLimiter()
    h.gateway.limiter = h.limiter
    return h


def test_charged_once_per_request():
    h = limited_harness([server_error(503), OK, OK])
    with ai_request(user_id=1, budget_s=None):
        h.generate()
        h.generate()
    assert h.limiter.charges == [(1, 0)]
    assert h.limiter.refunds == []


def test_refund_on_quota_exhausted():
    h = limited_harness([quota_error("20s", PER_DAY)])
    with ai_request(user_id=1, budget_s=None):
        with pytest.raises(AiQuotaExhausted):
            h.generate()
    assert h.limiter.refunds == [(1, 0)]


def test_refund_when_quota_memory_blocks_the_call():
    h = limited_harness([quota_error("20s", PER_DAY)])
    with ai_request(user_id=1, budget_s=None):
        with pytest.raises(AiQuotaExhausted):
            h.generate()
    with ai_request(user_id=1, budget_s=None):
        with pytest.raises(AiQuotaExhausted):
            h.generate()
    assert len(h.limiter.refunds) == len(h.limiter.charges)


def test_no_refund_after_success():
    h = limited_harness([OK, quota_error("37s", PER_MINUTE)])
    with ai_request(user_id=1, budget_s=None):
        h.generate()
        with pytest.raises(AiBusy):
            h.generate()
    assert h.limiter.refunds == []


def test_no_refund_on_unavailable():
    h = limited_harness([server_error(503)] * 3)
    with ai_request(user_id=1, budget_s=None):
        with pytest.raises(AiUnavailable):
            h.generate()
    assert h.limiter.refunds == []


def test_embed_never_charged():
    h = limited_harness([OK])
    with ai_request(user_id=1, budget_s=None):
        h.embed()
    assert h.limiter.charges == []


def test_no_user_no_charge():
    h = limited_harness([OK])
    h.generate()
    assert h.limiter.charges == []


def test_default_limiter_comes_from_settings():
    from app.services.ai_rate_limit import get_rate_limiter

    h = Harness([OK])
    with ai_request(user_id=99, budget_s=None):
        h.generate()
    assert get_rate_limiter().used(99) == 1


# --- GEMINI_BASE_URL ----------------------------------------------------------------------------------------------


def _base_url(gateway) -> str:
    return str(gateway.client._api_client._http_options.base_url)


def test_build_gateway_uses_base_url_when_set():
    from app.core.config import Settings
    from app.services.gemini_gateway import build_gateway

    gateway = build_gateway(Settings(database_url="sqlite://", gemini_api_key="k", gemini_base_url="http://fake:8090"))

    assert _base_url(gateway).startswith("http://fake:8090")


def test_build_gateway_default_base_url():
    from app.core.config import Settings
    from app.services.gemini_gateway import build_gateway

    gateway = build_gateway(Settings(database_url="sqlite://", gemini_api_key="k"))

    assert "generativelanguage.googleapis.com" in _base_url(gateway)
