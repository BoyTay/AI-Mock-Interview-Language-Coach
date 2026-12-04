# Gemini Error Handling, Rate Limits and Timeouts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every Gemini call goes through one gateway (timeouts, retries with backoff, error classes, daily-quota memory, per-user limits, JSON logs), and the AI screens show Vietnamese error messages with a retry countdown without ever losing the user's input.

**Architecture:**
- **Backend:**
  - `app/core/ai_errors.py` defines the error classes, and `core/errors.py` turns them into the standard error body.
  - `app/services/gemini_gateway.py` wraps `client.models.generate_content` and `embed_content`. It reads a per-request context, set by the routes with `ai_request(...)` and carried in a `contextvar`, that holds the deadline and the user id for rate limiting.
  - `app/services/ai_rate_limit.py` holds the in-memory sliding windows.
  - `app/core/logging_config.py` sets up one-line JSON logs.
- **Frontend:**
  - `utils/aiErrors.js` maps error codes to Vietnamese text.
  - `hooks/useRetryCountdown.js` drives the countdown and the button lock.
  - The interview answer box keeps a draft with `useDraft`.

**Tech Stack:**
- Backend: Python 3.12, FastAPI 0.115, `google-genai==2.33.0`, pytest.
- Frontend: React (Vite), Vitest and Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-04-ai-error-handling-design.md`

## Global Constraints

**Dependencies:**
- No new dependencies, backend or frontend: no `slowapi`, no `tenacity`.

**Timeouts and retries:**
- Timeouts:
  - `GEMINI_TIMEOUT_SECONDS`: default 45, for text-only calls.
  - `GEMINI_AUDIO_TIMEOUT_SECONDS`: default 100, for calls with audio.
- Retries: at most 2, so at most 3 calls. The delays are 1 s and then 2 s, each plus 0–50 % random jitter, capped at 8 s.
- What is retried:
  - HTTP 500, 502, 503 and 504.
  - Connection errors that happen before the request reaches Gemini.
  - A read timeout, but **only for `embed_content`**.
  - A 429 whose `retryDelay` is ≤ 10 s and whose quota is **not** a daily one. Wait `retryDelay` instead of the backoff delay.
- Never start a retry if the request has less time left than the wait plus 10 s.

**Error classes:**

| Condition | code | HTTP | Retry-After |
|---|---|---|---|
| Short-term 429 that is final | `AI_BUSY` | 429 | yes |
| Daily quota | `AI_QUOTA_EXHAUSTED` | 429 | yes |
| 5xx that is final | `AI_UNAVAILABLE` | 503 | **none** |
| Timeout, connection error or deadline | `AI_TIMEOUT` | 504 | — |
| 401, 403 or 400 `API_KEY_INVALID` | `AI_NOT_CONFIGURED` | 503 | logged at `error` |
| Any other 400 or 404 | `AI_REQUEST_REJECTED` | 502 | logged at `error` |

- `retry_after`:
  - Take it from `RetryInfo.retryDelay`, rounded up to whole seconds.
  - If it is missing, use 30.
  - For a daily quota, use the seconds until the next midnight `America/Los_Angeles`.
- A quota counts as daily when `QuotaFailure.violations[].quotaId` contains `PerDay`.
- Daily-quota memory:
  - Kept in memory, one entry per model. The text model and the embedding model are separate.
  - It lasts until the reset time.
  - While it lasts, calls fail at once with `AI_QUOTA_EXHAUSTED` and never reach Gemini.
  - A restart clears it.

**Deadlines** (seconds, counted from when the request reaches the server; the frontend timeouts stay as they are):

| Endpoint | Deadline |
|---|---|
| writing evaluate | 55 |
| speaking evaluate | 110 |
| interview start | 50 |
| text answer | 80 |
| voice answer | 110 |
| finish | 80 |

Scripts and evals run without a deadline.

**Per-user limits:**
- `AI_RATE_LIMIT_PER_MINUTE` defaults to 5 and `AI_RATE_LIMIT_PER_DAY` to 50, both as sliding windows of 60 s and 24 h. `0` turns a limit off.
- Over the limit the API answers 429 with `RATE_LIMITED` (minute) or `DAILY_LIMIT_REACHED` (day). The body also carries `limit`.
- When a request is charged:
  - Once, at its first `generate_content` call. Embedding calls are never charged.
  - Not for the gateway's own retries or for `call_json` re-asks.
  - Charged again if it fails on Gemini's side.
- Refunds:
  - The charge is given back when the request ends with `AI_BUSY`, `AI_QUOTA_EXHAUSTED` or `AI_NOT_CONFIGURED` and none of its calls succeeded.
  - Scripts and evals call with no user, so they are never limited.

**Error body:**
- The `error` object gains `retry_after_seconds` (an integer) whenever there is a wait.
- `CORSMiddleware` gets `expose_headers=["Retry-After"]`.
- `message` stays in English. The frontend picks the Vietnamese text from `code`.

**Logs:**
- One JSON line per record of the `app.*` loggers. Required fields: `ts` (ISO UTC), `level`, `logger`, `event`.
- `LOG_LEVEL` defaults to `INFO`.
- Each Gemini call logs an event `gemini_call` with these fields: `operation`, `model`, `attempt`, `duration_ms`, `outcome` (`ok`, `retry` or `failed`), `error_kind`, `http_status`, `retry_after_s`, `quota_id` and `user_id`.
- `operation` is one of `writing_eval`, `speaking_eval`, `interview_eval`, `interview_voice_eval`, `report`, `embed_query`, `embed_seed`.
- A blocked request logs an event `rate_limited` with `user_id`, `window` (`minute` or `day`) and `retry_after_s`.
- **Never logged:**
  - Prompts, essays, answers, transcripts, CV or JD text, model output, audio.
  - Gemini's own error `message`.
  - API keys. A filter replaces `AIza[0-9A-Za-z_-]{35}` with `[REDACTED]`, tracebacks included.

**Vietnamese text:**
- Only error messages are Vietnamese, and only on the AI screens: Writing Coach, Speaking Coach, Interview Setup, Interview Room and Interview Report. Every other label stays English.
- Countdown:
  - When the wait is ≤ 300 s, the message counts down every second.
  - The send or grade button is disabled during the wait and reads `Thử lại sau {n}s`, then turns back on by itself.
  - A longer wait only shows the message.

**Tests:**
- Backend tests use SQLite and a fake Gemini; nothing touches the network.
- Gemini errors are built as `genai_errors.ClientError` or `ServerError` from a real-looking `response_json`.
- Sleep, the clock and the random source are injected, so no test waits for real time.

**Commands:**
- Backend test command: `docker compose exec backend sh -c "pip install -q -r requirements-dev.txt && python -m pytest -q"`.
- Frontend test command: `docker compose exec frontend npm test -- --run`.
- Docker Desktop must be running first.

## Review Focus

1. **A 429 with no `details`, or with broken `details`** (missing `RetryInfo`, an unreadable `retryDelay` such as `"abc"`). Treat it as short-term with a 30 s wait, never crash and never retry forever. Pinned in Task 2 (`test_429_without_details_is_short_term_30s`, `test_429_with_bad_retry_delay`).
2. **Two tabs sending at the same moment for the same user.** Exactly `limit` requests get through and the rest get `RATE_LIMITED`; no counts are lost to a race. Pinned in Task 4 (`test_concurrent_charges_respect_limit`).
3. **The daily-quota memory crossing the reset.** After midnight Pacific time, calls reach Gemini again without a restart. Pinned in Task 2 (`test_quota_memory_expires_at_reset`).
4. **A retry falling due near the deadline.** No retry starts when it could not finish, so the user gets an answer before the frontend gives up. Pinned in Task 2 (`test_no_retry_when_deadline_too_close`).
5. **A second error, or leaving the page, during a countdown.** The countdown restarts with the new wait or stops; no interval is left running and no state is set on an unmounted component. Pinned in Task 5 (`restarts on a new start and clears on unmount`).

---

### Task 1: Structured JSON logging, and no user text in model-reply logs

**Files:**
- Create: `backend/app/core/logging_config.py`
- Modify:
  - `backend/app/core/config.py` (add `log_level: str = "INFO"`)
  - `backend/app/main.py` (call `configure_logging(get_settings().log_level)` before the app is created)
  - `backend/app/services/llm_json.py:50,54`
  - `backend/app/services/english_coach.py`, in `_parse`: the text of the not-verbatim error
  - `backend/app/services/speaking_coach.py`, in the quoting `check`
- Test:
  - Create `backend/tests/test_logging_config.py`.
  - Modify `backend/tests/test_llm_json.py`.

**Interfaces:**
- Produces:
  - `configure_logging(level: str) -> None`. It can be called more than once without adding a second handler.
  - `JsonFormatter(logging.Formatter)`.
  - `RedactSecretsFilter(logging.Filter)`.
  - `log_extra(**fields) -> dict`, a helper that returns `{"extra": fields}`. The event name is the log message, for example `logger.info("gemini_call", **log_extra(...))` or `extra={...}`.

- [ ] **Step 1: Write the failing tests** in `test_logging_config.py`:
  - `test_record_is_one_json_line`: log `logger.info("gemini_call", extra={"operation": "writing_eval", "attempt": 1})` through a `JsonFormatter`. The output parses as JSON and has `event == "gemini_call"`, `level == "INFO"`, `logger`, `operation == "writing_eval"` and `attempt == 1`. `ts` ends with `Z` or `+00:00`.
  - `test_api_key_redacted_in_message_and_traceback`: log `"key AIza" + "x"*35` both in the message and inside an exception logged with `logger.exception`. The output does not contain `"AIza" + "x"*35` and does contain `[REDACTED]`.
  - `test_configure_logging_is_idempotent`: call it twice; the `app` logger has exactly one handler.

  In `test_llm_json.py`, add `test_rejected_reply_log_has_no_user_text`:
  - A `check` raises `ValueError("sentence_corrections.0.original_sentence: not_verbatim")`, and a reply whose JSON contains the phrase `"my secret essay sentence"`.
  - Use `caplog`. No log record's `getMessage()` contains `"my secret essay sentence"`.

  Add a second case for a `ValidationError`, where the JSON holds a wrong-typed field whose value is `"my secret essay sentence"`. The log names the field path and the error type (`err["type"]`) and not the value.

- [ ] **Step 2: Run it and watch it fail.** Run `python -m pytest -q tests/test_logging_config.py tests/test_llm_json.py`. Expected: ImportError for `app.core.logging_config`, and the new `llm_json` test fails.

- [ ] **Step 3: Implement.**
  - `JsonFormatter`:
    - The extra fields are every key of `record.__dict__` that is not a standard `LogRecord` attribute.
    - `exc_info` is rendered into an `exc` field.
    - `RedactSecretsFilter` runs over the fully formatted string (in the handler, or inside `format`), so tracebacks are covered too.
  - `configure_logging`: attach one `StreamHandler(sys.stdout)` to the `app` logger, set its level, and set `propagate=False`.
  - `llm_json`:
    - The log line carries only `"; ".join(f"{loc}: {err['type']}")` for a `ValidationError`.
    - For a `check` `ValueError`, it carries only the text before the first `:` plus `": rejected"`.
    - The retry prompt still gets the full problem text, as before.
  - Writing and Speaking checks: keep the full text in the exception (it goes to the retry prompt). That is fine because `llm_json` no longer logs it.

- [ ] **Step 4: Run it and watch it pass.** Same command. Expected: all pass. Then run the whole backend suite: all pass.

- [ ] **Step 5: Commit** `git commit -m "Log as JSON lines and keep user text out of model-reply logs"`

### Task 2: The Gemini gateway

**Files:**
- Create:
  - `backend/app/core/ai_errors.py`
  - `backend/app/services/gemini_gateway.py`
- Test: create `backend/tests/test_gemini_gateway.py` and `backend/tests/gateway_helpers.py`.

**Interfaces:**
- Produces, in `app/core/ai_errors.py`:
  - Base class: `class AiError(Exception)` with attributes `status_code: int`, `code: str`, `message: str` (English), `retry_after: int | None` and `body_extra: dict`.
  - Subclasses:
    - `AiBusy(retry_after: int)`: 429, `AI_BUSY`.
    - `AiQuotaExhausted(retry_after: int)`: 429, `AI_QUOTA_EXHAUSTED`.
    - `AiUnavailable()`: 503, `AI_UNAVAILABLE`, `retry_after=None`.
    - `AiTimeout()`: 504, `AI_TIMEOUT`.
    - `AiNotConfigured()`: 503, `AI_NOT_CONFIGURED`.
    - `AiRejectedInput(http_status: int)`: 502, `AI_REQUEST_REJECTED`.
    - `UserRateLimited(retry_after: int, window: str, limit: int)`: 429. Its code is `RATE_LIMITED` when `window == "minute"` and `DAILY_LIMIT_REACHED` when `window == "day"`. `body_extra = {"limit": limit}`. Task 4 raises it.
- Produces, in `app/services/gemini_gateway.py`:
  - `GatewayConfig` (a frozen dataclass): `timeout_s=45.0`, `audio_timeout_s=100.0`, `max_retries=2`, `base_delay_s=1.0`, `max_delay_s=8.0`, `short_retry_max_s=10`, `min_remaining_s=10.0`.
  - `ai_request(*, user_id: int | None, budget_s: float | None, started_at: float | None = None)`, a context manager. It sets the contextvar and resets it on exit. `started_at` is a `time.monotonic()` value and defaults to now.
  - `remaining_seconds() -> float | None`: `None` when there is no deadline.
  - `QuotaMemory` with `exhausted_until(model: str, now: datetime) -> datetime | None`, `mark(model: str, until: datetime) -> None` and `clear() -> None`. A module singleton `QUOTA_MEMORY` exists.
  - `seconds_until_pacific_midnight(now: datetime) -> int`.
  - `GeminiGateway(client, config: GatewayConfig = GatewayConfig(), *, sleep=time.sleep, clock=time.monotonic, now=lambda: datetime.now(UTC), rand=random.random, quota_memory: QuotaMemory = QUOTA_MEMORY, limiter=None)` with two methods:
    - `.generate(*, operation: str, model: str, contents, config: types.GenerateContentConfig, has_audio: bool) -> types.GenerateContentResponse`
    - `.embed(*, operation: str, model: str, contents: list[str], config: types.EmbedContentConfig) -> types.EmbedContentResponse`
  - `limiter` is anything with `charge(user_id) -> object` and `refund(charge) -> None`. With `limiter=None` the gateway calls `get_rate_limiter()`, which Task 4 adds; until then it charges nothing. Task 2 defines the call points behind a `_charge_if_needed()` and a `_refund_if_needed()` that are no-ops while the limiter is `None`.

- [ ] **Step 1: Write `gateway_helpers.py`.**
  - `FakeModels`: has `generate_content(**kw)` and `embed_content(**kw)`. Both pop the next scripted item from a list; an `Exception` is raised, anything else is returned. It records every call's kwargs.
  - `FakeClient`, whose `.models` is a `FakeModels`.
  - `quota_error(retry_delay: str | None, quota_id: str | None) -> genai_errors.ClientError`: builds a 429 with `response_json = {"error": {"code": 429, "status": "RESOURCE_EXHAUSTED", "message": "quota", "details": [...]}}`. `details` holds a `QuotaFailure` (`violations: [{"quotaId": quota_id}]`) and a `RetryInfo` (`retryDelay`), each only when given.
  - `server_error(code=503)`, and `client_error(code, status, reason=None)`. `reason` lands in `details[0]["reason"]`, for example `API_KEY_INVALID`.

- [ ] **Step 2: Write the failing tests** in `test_gemini_gateway.py`.
  - **Setup:** every test builds `GeminiGateway(FakeClient([...]), sleep=sleeps.append, clock=fake_clock, now=lambda: FIXED_NOW, rand=lambda: 0.0, quota_memory=QuotaMemory())`.
    - `fake_clock` advances by the amount slept.
    - `FIXED_NOW = datetime(2026, 12, 4, 15, 0, tzinfo=UTC)`, which is 07:00 PST, so the next Pacific midnight is 17 h away: 61200 s.
  - **Successful calls:**
    - `test_success_first_try`: returns the response; one call; nothing slept.
    - `test_timeout_passed_to_sdk`: the request config carries an http timeout of 45000 ms for a text call and 100000 ms when `has_audio=True`. Check whichever field the implementation uses: `config.http_options.timeout`.
  - **Retries:**
    - `test_retries_5xx_then_succeeds`: `[server_error(503), server_error(500), ok]` returns ok, with sleeps `[1.0, 2.0]`.
    - `test_5xx_exhausted_raises_unavailable`: three 503s raise `AiUnavailable`; 3 calls are made.
    - `test_short_429_waits_retry_delay`: `[quota_error("4s", "GenerateRequestsPerMinutePerProjectPerModel-FreeTier"), ok]` returns ok, with sleeps `[4]`.
    - `test_long_429_not_retried`: `quota_error("37s", "...PerMinute...")` raises `AiBusy(retry_after=37)` after 1 call.
    - `test_429_without_details_is_short_term_30s`: a 429 with no `details` raises `AiBusy(retry_after=30)` after 1 call, since 30 > 10.
    - `test_429_with_bad_retry_delay`: `retryDelay="abc"` is treated the same as missing, so `AiBusy(30)`.
  - **Daily quota:**
    - `test_daily_quota_not_retried_and_remembered`: `quota_error("20s", "GenerateRequestsPerDayPerProjectPerModel-FreeTier")` raises `AiQuotaExhausted(retry_after=61200)`. A second `.generate` on the same model raises `AiQuotaExhausted` with **no** new client call.
    - `test_quota_memory_is_per_model`: after the text model is marked, `.embed` on the embedding model still calls the client.
    - `test_quota_memory_expires_at_reset`: after the mark, set `now` to `FIXED_NOW + 17h + 1s`. The client is called again.
  - **Timeouts and connection errors:**
    - `test_generate_read_timeout_not_retried`: `httpx.ReadTimeout("x")` raises `AiTimeout` after 1 call.
    - `test_embed_read_timeout_retried`: `[httpx.ReadTimeout("x"), ok]` on `.embed` returns ok.
    - `test_connect_error_retried`: `[httpx.ConnectError("x"), ok]` on `.generate` returns ok.
  - **Configuration and rejected requests:**
    - `test_bad_api_key_is_not_configured`: `client_error(400, "INVALID_ARGUMENT", reason="API_KEY_INVALID")` raises `AiNotConfigured`, including with `has_audio=True`. A `client_error(403, "PERMISSION_DENIED")` raises `AiNotConfigured` too.
    - `test_other_400_is_rejected_input`: `client_error(400, "INVALID_ARGUMENT")` raises `AiRejectedInput` with `http_status == 400`; there is no retry.
  - **Deadlines:**
    - `test_no_retry_when_deadline_too_close`: inside `ai_request(user_id=None, budget_s=10.5, started_at=fake_clock())`, `[server_error(503), ok]` raises `AiUnavailable` after 1 call, because 1 s of wait plus 10 s is more than 10.5 s left.
    - `test_deadline_already_spent_raises_timeout`: inside `ai_request(budget_s=5, ...)`, advance the clock by 6. `.generate` raises `AiTimeout` with no client call.
    - `test_timeout_capped_by_deadline`: with `budget_s=30`, the SDK timeout is ≤ 30000 ms, not 45000 ms.
  - **Logging:**
    - `test_logs_each_attempt_without_content`: use `caplog`, with `contents="SECRET ESSAY"`. There are two `gemini_call` records after one 503 and then ok, with `outcome` values `retry` and then `ok` and `attempt` values 1 and 2. No record contains `SECRET ESSAY`.
  - **Pacific midnight:**
    - `test_seconds_until_pacific_midnight`: `FIXED_NOW` gives 61200.
    - `datetime(2026, 7, 1, 6, 30, tzinfo=UTC)` is 23:30 PDT and gives 1800.

- [ ] **Step 3: Run it and watch it fail.** Run `python -m pytest -q tests/test_gemini_gateway.py`. Expected: ImportError.

- [ ] **Step 4: Implement `ai_errors.py` and `gemini_gateway.py`.**
  - **Timeout:** pass it per call as `config.http_options = types.HttpOptions(timeout=ms)`, using the base config's copy. If `GenerateContentConfig`/`EmbedContentConfig` in 2.33.0 have no `http_options`, build the client with an `HttpOptions` per timeout class instead, and record that in the ledger.
  - **Reading a 429:** `exc.details` is the response JSON. Read `["error"]["details"]`, take the entries with `@type` ending in `QuotaFailure` and `RetryInfo`, and guard every lookup.
  - **Errors to retry:**
    - Treat `httpx.ConnectError`, `httpx.ConnectTimeout` and `httpx.RemoteProtocolError` as connection errors.
    - Treat any other `httpx.TimeoutException` as a read timeout.
  - **Pacific time:** use `zoneinfo.ZoneInfo("America/Los_Angeles")`. If that raises `ZoneInfoNotFoundError` (no tzdata in the image), fall back to a fixed UTC-8 offset and log `tzdata_missing` once at `warning`.
  - **Source note:** add a comment that cites Gemini's rate-limit docs for the midnight Pacific reset.

- [ ] **Step 5: Run it and watch it pass.**
  - Same command; expected: all pass.
  - Then check tzdata in the container: run `docker compose exec backend python -c "from zoneinfo import ZoneInfo; ZoneInfo('America/Los_Angeles')"`. Expected: no error. If it errors, ledger it; the fallback covers it.

- [ ] **Step 6: Commit** `git commit -m "Add a Gemini gateway with timeouts, retries and error classes"`

### Task 3: Route every Gemini call through the gateway; error bodies, CORS, deadlines

**Files:**
- Modify the core:
  - `backend/app/core/errors.py`:
    - `error_response` gains `extra: dict | None = None`, merged into the `error` object.
    - Add a handler for `AiError`.
    - Delete the `genai_errors.ServerError` handler and `AI_RETRY_AFTER_SECONDS`.
  - `backend/app/core/config.py`: add `gemini_timeout_seconds: float = 45`, `gemini_audio_timeout_seconds: float = 100`.
  - `backend/app/main.py`: `CORSMiddleware(..., expose_headers=["Retry-After"])`.
- Modify the services:
  - `backend/app/services/english_coach.py`:
    - `GeminiLlm(gateway, model, *, operation, temperature=TEMPERATURE, schema=WritingEvaluation)` calls `gateway.generate(..., has_audio=audio is not None)`.
    - Delete `LlmRateLimitError` and `DEFAULT_RETRY_AFTER_SECONDS`, and the 429 branches in `EnglishCoach.evaluate`.
  - `backend/app/services/llm_json.py`: delete the `LlmRateLimitError` branch, so `AiError` propagates.
  - `backend/app/services/ai_interviewer.py`, `backend/app/services/speaking_coach.py`: `except AiRejectedInput` (`http_status == 400`) becomes `AppError(422, "AUDIO_UNREADABLE", ...)`, with the existing messages kept.
  - `backend/app/services/report_writer.py`, `backend/app/services/rag_service.py`: the builders use `build_gateway(settings)`.
  - `backend/app/services/question_seeder.py`:
    - `GeminiEmbedder(gateway, model, task_type=..., operation=...)`.
    - Delete `EmbeddingRateLimited`.
    - `embed_with_backoff` catches `AiBusy` (sleep `exc.retry_after`) and lets `AiQuotaExhausted` propagate.
- Modify the routes and scripts:
  - `backend/app/api/routes_english.py`, `backend/app/api/routes_interview.py`: wrap the AI work in `ai_request(...)` with the deadlines from Global Constraints.
  - `backend/evals/runner.py`, `backend/evals/interview_runner.py`, `scripts/seed_questions.py`: catch `AiBusy` (wait `retry_after` once) and `AiUnavailable` instead of `RATE_LIMITED` headers and `genai_errors.ServerError`.
- Docs and env:
  - `.env.example`: add `GEMINI_TIMEOUT_SECONDS=45`, `GEMINI_AUDIO_TIMEOUT_SECONDS=100`, `LOG_LEVEL=INFO`, each with a one-line English comment.
  - `README.md`: list the new error codes, the new variables, and how to read the JSON logs (`docker compose logs backend | grep gemini_call`).
- Tests: update every test that imports `LlmRateLimitError`, `EmbeddingRateLimited` or the old `GeminiLlm(client, ...)` signature. Add `backend/tests/test_ai_error_api.py`.

**Interfaces:**
- Consumes: Task 2 in full.
- Produces:
  - `build_gateway(settings: Settings) -> GeminiGateway`, in `gemini_gateway.py`. It raises `AppError(503, "AI_NOT_CONFIGURED", ...)` when there is no key, as the builders do today, and passes the two timeouts into `GatewayConfig`.
  - Route constants in their route modules: `WRITING_BUDGET_S = 55`, `SPEAKING_BUDGET_S = 110`, `START_BUDGET_S = 50`, `ANSWER_TEXT_BUDGET_S = 80`, `ANSWER_VOICE_BUDGET_S = 110`, `FINISH_BUDGET_S = 80`.
  - Where the context is opened:
    - Async routes record `started = time.monotonic()` first thing and pass it as `started_at`. The context is opened inside the threadpool function (`_submit_text`, `_submit_voice`, `_submit_speaking`), once the profile is known.
    - Sync routes (`evaluate_writing`, `start_interview`, `finish_interview`) open it in the route body, after `get_default_profile(db)`.
    - `finish_interview` therefore fetches the profile in the route and passes it to the service.

- [ ] **Step 1: Write the failing tests** in `test_ai_error_api.py`. Use the existing route-override pattern (`app.dependency_overrides[get_coach]`), with fakes whose `evaluate` raises.
  - `test_ai_busy_body_and_header`: `POST /api/v1/english/writing/evaluate` while the coach raises `AiBusy(37)`. Expect 429 with body `{"error": {"code": "AI_BUSY", "message": <str>, "retry_after_seconds": 37}}` and header `Retry-After: 37`. No `WritingSubmission` row.
  - `test_quota_exhausted_body`: same, with `AiQuotaExhausted(61200)`: `AI_QUOTA_EXHAUSTED`, 61200.
  - `test_unavailable_has_no_retry_after`: `AiUnavailable()` gives 503, no `Retry-After` header, and no `retry_after_seconds`.
  - `test_timeout_is_504`: `AiTimeout()` gives 504 `AI_TIMEOUT`.
  - `test_cors_exposes_retry_after`: an `OPTIONS` preflight is not enough. Send a `GET /health` with `Origin: http://localhost:5173`; the response header `access-control-expose-headers` contains `Retry-After`.
  - `test_interview_start_embedding_busy_is_429_not_500`: the RAG fake raises `AiBusy(12)`, so `POST /api/v1/interviews/start` returns 429 `AI_BUSY`.
  - `test_voice_rejected_input_is_audio_unreadable`: in `test_ai_interviewer.py`, the voice LLM raises `AiRejectedInput(400)`, so the call raises `AppError` with code `AUDIO_UNREADABLE`. Add the same test for `SpeakingCoach`.
  - `test_route_sets_deadline`: the writing coach fake reads `remaining_seconds()` during `evaluate`. The value is > 50 and ≤ 55.

- [ ] **Step 2: Run them and watch them fail.** Expected: ImportError, or a 500 where 429 is expected.

- [ ] **Step 3: Implement** as listed under Files. The `AiError` handler:
  - Returns `error_response(exc.status_code, exc.code, exc.message, extra={**exc.body_extra, **({"retry_after_seconds": exc.retry_after} if exc.retry_after else {})}, headers={"Retry-After": str(exc.retry_after)} if exc.retry_after else None)`.
  - Logs at `error` for `AiNotConfigured` and `AiRejectedInput`, and at `warning` for the rest. It uses `error_kind`, never `message`.

- [ ] **Step 4: Run the whole backend suite and watch it pass.** Expected: all pass, with no test importing the deleted names (`grep -rn "LlmRateLimitError\|EmbeddingRateLimited\|AI_RETRY_AFTER_SECONDS" backend scripts` prints nothing).

- [ ] **Step 5: Live check.**
  - Run `docker compose restart backend`.
  - Grade one short essay from the UI or with `curl`.
  - `docker compose logs backend | grep gemini_call` shows one JSON line with `outcome":"ok"`, and the essay text is not in the logs.
  - Do not spend more than 2 Gemini calls on this check: the free tier has about 20 a day.

- [ ] **Step 6: Commit** `git commit -m "Send every Gemini call through the gateway and return the new AI error codes"`

### Task 4: Per-user rate limits

**Files:**
- Create: `backend/app/services/ai_rate_limit.py`
- Modify:
  - `backend/app/core/config.py`: `ai_rate_limit_per_minute: int = Field(default=5, ge=0)` and `ai_rate_limit_per_day: int = Field(default=50, ge=0)`.
  - `backend/app/services/gemini_gateway.py`: wire `get_rate_limiter()` into `_charge_if_needed` and `_refund_if_needed`.
  - `.env.example` and `README.md`: document the two variables and the two codes.
- Test: create `backend/tests/test_ai_rate_limit.py`, and add cases to `backend/tests/test_gemini_gateway.py` and `backend/tests/test_writing_api.py`.

**Interfaces:**
- Consumes: from Task 2, `UserRateLimited`, the `ai_request` context and `GeminiGateway(limiter=...)`.
- Produces:
  - `AiRateLimiter(per_minute: int, per_day: int, *, clock=time.monotonic)`:
    - `.charge(user_id: int) -> Charge` raises `UserRateLimited`. It checks the minute window first, then the day window. It records in both windows only when both allow, and it is thread-safe with a `threading.Lock`.
    - `.refund(charge: Charge) -> None` removes exactly that timestamp from both windows.
  - `Charge`, a frozen dataclass: `user_id`, `at`.
  - `get_rate_limiter() -> AiRateLimiter`, a process singleton built from settings on first use.
  - `reset_rate_limiter() -> None`, for tests; the `conftest.py` autouse fixture calls it.

- [ ] **Step 1: Write the failing tests.**
  - In `test_ai_rate_limit.py`:
    - `test_sixth_call_in_a_minute_is_refused`: with `per_minute=5`, the 6th charge raises `UserRateLimited` with `window == "minute"`, `code == "RATE_LIMITED"`, `limit == 5`, and `retry_after == 60` minus the time since the first charge, rounded up.
    - `test_minute_window_slides`: after `clock += 60.01`, a charge succeeds again.
    - `test_day_limit`: with `per_day=3` and `per_minute=0`, the 4th charge raises with `window == "day"`, `code == "DAILY_LIMIT_REACHED"`.
    - `test_zero_disables`: with `per_minute=0` and `per_day=0`, 100 charges all succeed.
    - `test_refund_frees_slot`: with `per_minute=1`, charge, refund, then charge again succeeds.
    - `test_users_are_separate`: users 1 and 2 each get `per_minute` charges.
    - `test_concurrent_charges_respect_limit`: 20 threads call `charge(1)` with `per_minute=5`; exactly 5 succeed.
  - In `test_gemini_gateway.py`:
    - `test_charged_once_per_request`: inside `ai_request(user_id=1, budget_s=None)`, `[server_error(503), ok]` then another `.generate`. The limiter sees exactly 1 charge.
    - `test_refund_on_quota_exhausted`: a daily `quota_error` refunds the charge.
    - `test_no_refund_after_success`: the first call is ok, the second raises `AiBusy`; there is no refund.
    - `test_embed_never_charged`: `.embed` inside `ai_request(user_id=1)` charges nothing.
    - `test_no_user_no_charge`: `.generate` with no `ai_request` charges nothing.
  - In `test_writing_api.py`, using a fake coach built on a real `EnglishCoach(GeminiLlm(GeminiGateway(FakeClient(...), limiter=AiRateLimiter(1, 0)), ...))`:
    - `test_second_grade_in_a_minute_is_429`: the second POST gets 429 `RATE_LIMITED` with `retry_after_seconds` and `limit == 1`. Gemini was called once.
    - `test_invalid_essay_not_charged`: first a POST with an essay that is too short (422), then a valid POST gets 201.

- [ ] **Step 2: Run them and watch them fail.** Expected: ImportError, then the gateway charge tests fail.

- [ ] **Step 3: Implement.**
  - Log `rate_limited` (with `user_id`, `window`, `retry_after_s`) at `info` from `charge` when it refuses.
  - `retry_after` is `ceil(window_s - (now - oldest_in_window))`, at least 1.

- [ ] **Step 4: Run the whole backend suite and watch it pass.**

- [ ] **Step 5: Commit** `git commit -m "Limit AI grading per user per minute and per day"`

### Task 5: Vietnamese error messages and retry countdown

**Files:**
- Create:
  - `frontend/src/utils/aiErrors.js` and `frontend/src/utils/aiErrors.test.js`
  - `frontend/src/hooks/useRetryCountdown.js` and `frontend/src/hooks/useRetryCountdown.test.js`
- Modify:
  - `frontend/src/api/writing.js`: `describeError`.
  - `frontend/src/api/interview.js`: `describeInterviewError`.
  - `frontend/src/api/speaking.js`: `describeSpeakingError`.
  - The pages that show these errors: `pages/WritingCoach.jsx`, `pages/SpeakingCoach.jsx`, `pages/InterviewSetup.jsx`, `pages/InterviewRoom.jsx` (send and finish), `pages/InterviewReport.jsx`, plus their components that render the error and the button (`AnswerDock`, `VoiceDock`, `CompleteCard`, `EndSessionDialog`, and the Writing and Speaking submit buttons).
  - The existing tests that assert the English error strings.

**Interfaces:**
- Produces:
  - `describeAiError(error, { keptInput } = {}) -> { code: string, retryAfter: number | null, text: (secondsLeft?: number) => string }`:
    - `retryAfter` is read from `error.response.data.error.retry_after_seconds` first, then from `error.response.headers['retry-after']`.
    - `text()` with no argument uses `retryAfter`.
    - `keptInput` is a Vietnamese noun phrase, for example `'Bài viết của bạn'`. When it is given, the text ends with `` ` ${keptInput} vẫn được giữ nguyên.` `` for network, `AI_*` and rate-limit errors. It is not added for the 422 audio and input errors.
  - `describeError`, `describeInterviewError` and `describeSpeakingError` return what `describeAiError` returns.
    - Their `keptInput` values are `'Bài viết của bạn'`, `'Câu trả lời của bạn'` and `'Bản ghi của bạn'`.
    - They keep their screen-specific codes, mapped to Vietnamese.
  - `useRetryCountdown() -> { secondsLeft: number, start: (seconds: number | null) => void, clear: () => void }`:
    - It counts down only when `0 < seconds <= 300`; otherwise `secondsLeft` stays 0.
    - Each tick lasts 1000 ms.
    - It clears its interval on unmount and on a new `start`.

**Exact text** (`{n}` = seconds, `{h}` = `Math.ceil(seconds / 3600)`):

| code | text |
|---|---|
| `AI_BUSY` | `AI đang quá tải. Vui lòng thử lại sau {n} giây.` |
| `AI_QUOTA_EXHAUSTED` | `Đã hết lượt dùng AI miễn phí hôm nay. Lượt mới có sau khoảng {h} giờ nữa.` |
| `RATE_LIMITED` | `Bạn đang gửi hơi nhanh. Vui lòng thử lại sau {n} giây.` |
| `DAILY_LIMIT_REACHED` | `Bạn đã dùng hết {limit} lượt chấm bằng AI trong 24 giờ qua. Thử lại sau khoảng {h} giờ.` |
| `AI_UNAVAILABLE` | `Dịch vụ AI tạm thời không phản hồi. Vui lòng thử lại sau ít phút.` |
| `AI_TIMEOUT` | `AI phản hồi quá lâu. Vui lòng thử lại.` |
| `AI_INVALID_RESPONSE` | `AI trả về kết quả không đọc được. Vui lòng thử lại.` |
| `AI_NOT_CONFIGURED`, `AI_REQUEST_REJECTED` | `Máy chủ chưa cấu hình AI đúng cách. Hãy báo cho người quản trị.` |
| no response (network) | `Không kết nối được tới máy chủ. Kiểm tra mạng rồi thử lại.` |
| `error.code === 'ECONNABORTED'` (browser timeout) | `Máy chủ phản hồi quá lâu. Vui lòng thử lại.` |
| `NO_ANSWERS` | `Bạn chưa trả lời câu nào nên chưa có gì để chấm.` |
| `SESSION_NOT_FOUND` | `Không tìm thấy phiên phỏng vấn này. Hãy bắt đầu phiên mới.` |
| `AUDIO_TOO_LONG` | `Bản ghi quá dài. Hãy ghi một câu trả lời ngắn hơn.` |
| `AUDIO_TOO_SHORT` | `Bản ghi quá ngắn. Hãy nói lâu hơn rồi gửi lại.` |
| `AUDIO_UNREADABLE` | `Không đọc được bản ghi. Vui lòng ghi âm lại.` |
| `NO_SPEECH_DETECTED` | `Không nghe thấy giọng nói trong bản ghi. Vui lòng ghi âm lại.` |
| `AUDIO_PROBE_UNAVAILABLE` | `Máy chủ chưa kiểm tra được bản ghi lúc này. Vui lòng thử lại sau.` |
| `QUESTION_BANK_EMPTY` | `Chưa có câu hỏi phỏng vấn nào. Hãy nhờ người quản trị nạp ngân hàng câu hỏi.` |
| any other | `Đã có lỗi xảy ra. Vui lòng thử lại.` |

- Before writing the table into code, list the 4xx codes each describer handles today (`grep -n "code ===" frontend/src/api/*.js`).
- Every code found there that is missing from the table gets a Vietnamese line with the same meaning. Record each one in the ledger.

- [ ] **Step 1: Write the failing tests.**
  - In `aiErrors.test.js`, one case per table row. Build an axios-shaped error `{ response: { status, data: { error: { code, retry_after_seconds, limit } }, headers } }` and check `text()` exactly. Then add:
    - `reads retry_after from header when body lacks it`.
    - `keptInput appended for AI_BUSY, not for AUDIO_UNREADABLE`.
    - `text(5) shows the live seconds`: `AI_BUSY` with `retryAfter` 37 gives `text(5)` ending `sau 5 giây.`
  - In `useRetryCountdown.test.js`, with fake timers:
    - `counts down to 0`.
    - `ignores null and values over 300`.
    - `restarts on a new start and clears on unmount`: after unmount, `vi.getTimerCount() === 0`.
  - Page tests:
    - `WritingCoach`: a 429 `AI_BUSY` with `retry_after_seconds: 3` shows the Vietnamese text. The grade button is disabled and reads `Thử lại sau 3s`. After `advanceTimersByTime(3000)` it is enabled again with its normal label. The essay is still in the editor.
    - `InterviewRoom`: the same for Send answer, and the typed answer is still in the box.
    - `SpeakingCoach`: the same for the grade button, and the recording is still shown.
    - `InterviewRoom` voice: sending a recording fails with `AI_UNAVAILABLE`, and the recording is still shown with Send answer enabled.

- [ ] **Step 2: Run them and watch them fail.** Run `docker compose exec frontend npm test -- --run src/utils/aiErrors.test.js src/hooks/useRetryCountdown.test.js`. Expected: module not found.

- [ ] **Step 3: Implement.** Pages keep the described error object in state and render `err.text(secondsLeft || undefined)`. They call `countdown.start(err.retryAfter)` when they set the error, and `countdown.clear()` on a new submit.

- [ ] **Step 4: Run the whole frontend suite and watch it pass.** Expected: all pass, except `ModeSwitch.test.jsx > clicking English Coach navigates to the English page`, which already fails on `main`. Run `npx vite build`: it builds.

- [ ] **Step 5: Commit** `git commit -m "Show AI errors in Vietnamese with a retry countdown"`

### Task 6: Keep the typed interview answer across reloads

**Files:**
- Modify:
  - `frontend/src/components/interview/AnswerDock.jsx`: `text` and `code` move from `useState` to `useDraft`.
  - `frontend/src/pages/InterviewRoom.jsx`: pass `draftKey` to `AnswerDock`, and clear the drafts on finish.
- Test: modify `frontend/src/components/interview/AnswerDock.test.jsx` (create it if missing) and `frontend/src/pages/InterviewRoom.test.jsx`.

**Interfaces:**
- Consumes: `useDraft(key) -> [value, setValue, ...]`, which already exists in `hooks/useDraft.js`. Read its full return shape before use.
- Produces:
  - `AnswerDock` gets a new prop `draftKey: string`.
  - The keys are `` `${draftKey}:text` `` and `` `${draftKey}:code` ``.
  - `InterviewRoom` builds `draftKey = \`interview-answer:${sessionId}:${room.transcript.filter(m => m.from === 'ai').length}\``, which is unique for each question waiting for an answer, follow-ups included.

- [ ] **Step 1: Write the failing tests.**
  - `keeps typed answer after a failed send and a remount`: type an answer; `onSend` resolves `false`; unmount and remount with the same `draftKey`. The text is still there.
  - `clears the draft after an accepted send`: `onSend` resolves `true`, so both `localStorage` keys are gone.
  - In `InterviewRoom.test.jsx`, `finishing clears interview drafts`: after the finish succeeds, no `localStorage` key starts with `interview-answer:<sessionId>:`.

- [ ] **Step 2: Run them and watch them fail.**

- [ ] **Step 3: Implement.**

- [ ] **Step 4: Run the whole frontend suite and watch it pass** (with the same known `ModeSwitch` failure).

- [ ] **Step 5: Final live check.**
  - Run `docker compose up -d --build`.
  - In Chrome, set `AI_RATE_LIMIT_PER_MINUTE=1` in `.env` and restart the backend.
  - Grade one essay, then grade again right away: the Vietnamese `RATE_LIMITED` message counts down, the button is locked and then unlocks, and the essay is still there. That uses one Gemini call.
  - Put `AI_RATE_LIMIT_PER_MINUTE` back to its old value and restart.

- [ ] **Step 6: Commit** `git commit -m "Keep the typed interview answer as a draft until it is accepted"`
