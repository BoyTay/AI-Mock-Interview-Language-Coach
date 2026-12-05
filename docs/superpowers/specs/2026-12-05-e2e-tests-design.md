# End-to-end tests for the main flows (issue #38)

## Intent

Issue #38 is the last check before the v1.0 release (#41). It asks for proof that the main user flows work end to end. Unit tests check each part on its own. These tests check that the parts work together: browser, frontend, API, database, audio checks and the AI calls. They run on every push, so a broken flow is caught before it reaches `main`.

The two flows come from the issue:

1. **Interview:**
   - upload a CV
   - start a session
   - answer by text and by voice
   - read the report
   - add a flashcard from the report
   - review that flashcard
   - see the activity on the Dashboard
2. **Writing:**
   - submit an essay
   - see the mistakes
   - save one as a flashcard

The issue also asks for:
- the flows in Playwright with Gemini mocked;
- one manual run with real Gemini, with the results written down;
- the tests running in GitHub Actions.

## Decisions taken with the user

- **Voice answers get connected in the interview room as part of this issue.** Today the backend accepts them (`POST /interviews/{id}/answer` with a multipart field `audio`, PR #69). But the room's Voice tab only records: `AnswerDock` gets no `onSendAudio`, so "Send answer" stays locked. The browser flow must cover a voice answer, so the room has to be able to send one.
- **The CV is uploaded through the API, not the browser.**
  - The Profile page (`frontend/src/pages/Profile.jsx`) shows only its title. No screen calls `POST /profile/upload-cv` yet, although the endpoint exists (issue #6) and there is a mockup in `design/Profile.dc.html`.
  - `interview.spec` therefore uploads `cv.pdf` with Playwright's `request` context as its first step. It checks the response has extracted text. The rest of the flow runs in the browser.
  - Building the Profile screen is a separate issue. It is not part of #38.
- **Gemini is replaced by a fake Gemini server (approach A).** It is a small HTTP service that answers the same URLs as Google's Gemini API. In the test stack, the backend gets a new setting, `GEMINI_BASE_URL`, that points it at the fake. Everything else runs for real: the google-genai SDK, the gateway with its timeouts and retries, Postgres, ffprobe and the browser.

## Approaches considered

| Approach | Trade-off | Outcome |
|---|---|---|
| **A. Fake Gemini HTTP server** + `GEMINI_BASE_URL` | Covers the most real code, and app code changes by one setting. More setup, and the canned replies must be kept in line with the response schemas. | **Chosen.** |
| B. A fake mode inside the backend (`GEMINI_FAKE=1`) | Quickest. But test-only code ships in the app, and the SDK's HTTP layer is never exercised. | Rejected. |
| C. Mock the API in the browser (Playwright `page.route`) | Skips the backend and the database, so it is not end-to-end. | Rejected. |

## Goals

1. **Voice answers in the interview room.**
   - The Voice tab sends the recording.
   - The room shows the answer, with Gemini's transcript as its text and a player for the recording.
   - It then moves to the next question, just like a text answer.
   - If sending fails, the recording stays, the Vietnamese error from #37 is shown, and the countdown works the same as for text answers.
2. **A test stack, `docker-compose.e2e.yml`.** It is a standalone compose file with its own project name, container names, ports and database volume. So it can run next to the dev stack, and it never touches `devcoach_db` or `./backups`.
3. **A fake Gemini service.** It gives deterministic answers for every operation the app uses: embeddings, Writing grading, interview text and voice grading, and the interview report. It can also simulate one failure on demand (see Fault injection).
4. **Playwright specs** for the two flows, plus one error-path spec. Chromium uses its fake microphone.
5. **A GitHub Actions workflow** that runs, on every push and PR:
   - the backend tests (pytest)
   - the frontend tests (vitest)
   - the Playwright specs on the test stack
6. **One manual run with real Gemini** of the same specs, only after the user says ok in chat. The results are written to `docs/e2e/`.

## Non-goals

- **No Speaking Coach spec.** It is not in the issue, and it needs at least a 60-second recording.
- No visual-regression or screenshot comparison.
- No browsers other than Chromium.
- No load or performance tests.
- No Profile screen (see the decisions above).
- No real Gemini calls in CI, and no Gemini key stored in GitHub.

## Anti-goals (would make this a failure even if it works)

- **Tests that fail at random.** E2E tests that fail one run in five teach everyone to ignore CI. Waits are on visible states, never on fixed sleeps. The fake is deterministic, and the per-user AI rate limit is turned off in the test stack.
- Any test step that writes to the dev database, or that needs the user's real `.env`.
- Test-only branches in the app code, beyond the one `GEMINI_BASE_URL` setting.

## Constraints

- **Repo layout:** FastAPI backend (Python 3.12), React/Vite frontend, Postgres 16 with pgvector, all in Docker Compose. Fixed `container_name`s and host ports 5173/8000 are used by the dev stack.
- The frontend's API address comes from `VITE_API_BASE_URL`; the default is `http://localhost:8000/api/v1`.
- **Gemini calls go through `backend/app/services/gemini_gateway.py`** (`build_gateway(settings)` creates the `genai.Client`). The SDK's `HttpOptions.base_url` lets the client point at another host. The test stack sets a dummy `GEMINI_API_KEY`, because `build_gateway` refuses to run without a key.
- **Interview answer checks:**
  - A voice answer may be at most 3:00 (`routes_interview.py:85`, `:151`).
  - An interview voice answer has no minimum length. The 30 s minimum applies only where `min_seconds` is passed, which is Speaking (`audio_upload.py:54`).
  - Audio is measured with ffprobe in the backend image.
  - A voice answer whose transcript is empty gets 422 `NO_SPEECH_DETECTED` (`interview_service.py:217-219`). So the fake microphone must play real speech, not a tone.
- **Flashcards:** a new card is due the day it is created. `next_review_date` defaults to `CURRENT_DATE` (`models/mistake_card.py:22`), and the due query is `<= date.today()` (`routes_flashcards.py:60`).
- **Interview setup** offers only 4, 6, 8 or 10 questions (`utils/interview.js:2`). The backend accepts 1–10. Finishing needs at least one answer, and End Session scores only the answered questions (`interview_service.py:295-297`).
- **Follow-ups don't depend on scores.** The policy uses the evaluation's `should_ask_followup`, `is_on_topic` and `next_ai_question` (`interview_policy.py:38-44`). An off-topic answer always gets a "Let's get back to the question…" follow-up.
- **Writing corrections are checked against the essay** (`english_coach.py:105-110`). An `original_sentence` that is not in the essay word for word makes the coach ask again. That shows up as extra calls, not as a visible error.
- **Migrations are a manual step.** The dev stack runs `alembic upgrade head` by hand (README), and the backend image only starts uvicorn. The default profile is created by migration 0002, so the test stack must run Alembic explicitly; `init_db.sql` alone is not enough.
- **Seeding:** `scripts/seed_questions.py` loads all 80 questions. `--file` takes a smaller file.
- **The real-Gemini run must fit the free tier** (about 20 calls a day). The interview spec answers two questions (1 text, 1 voice), then ends the session (see Playwright below).

## Design

### 1. Voice answers in the room (frontend)

- **API call:** `submitVoiceAnswer(sessionId, blob, mimeType)` in `frontend/src/api/interview.js`.
  - It posts a multipart form to `/interviews/{id}/answer`, with the field `audio` and a filename whose extension matches the MIME type.
  - Its timeout is above the backend's 110 s voice budget. Use 120 s, the same as Speaking.
- **InterviewRoom** passes `onSendAudio` to `AnswerDock`. The flow is the same as `onSend`: sending state, error state with `describeInterviewError`, the countdown via `retryIn`, saving the session, and the interviewer showing "thinking".
- **On success,** the transcript gets a user message with:
  - `text`: the `voice.transcript` from the response;
  - `audioMessageId`: the `voice.message_id` from the response.

  `Transcript` shows that message's text plus the existing `AudioPlayer` (`sessionId`, `messageId`). `applyAnswer` gets an optional voice argument, so text answers are unchanged.
- **On failure,** `VoiceDock` keeps the recording and Send answer is enabled again, unless the countdown is running. `VoiceDock` takes `retryIn` like `AnswerDock` does, with the label `Thử lại sau {n}s`.
- **Existing test to update:** "the room opens on the text answer box and its Voice tab cannot send until audio upload exists" now describes the old behaviour and must be rewritten.
- **Unit tests (vitest):** a successful voice send, a failed one that keeps the recording, and the countdown on the Voice tab's Send.

### 2. `GEMINI_BASE_URL` (backend)

- A new optional setting `gemini_base_url: str | None = None`. When it is set, `build_gateway` creates `genai.Client(api_key=..., http_options=types.HttpOptions(base_url=...))`. This is the only app change for testing.
- The seeding script (`scripts/seed_questions.py`) already uses `build_gateway`, so it gets the same behaviour.
- Documented in `.env.example` with a comment: "leave empty; only the end-to-end test stack sets it".
- **A unit test:** the client gets the base URL when the setting is present, and keeps the SDK default when it is absent.

### 3. The fake Gemini service (`e2e/fake_gemini/`)

- **A small Python HTTP app.** Run it with the backend image (it already has FastAPI and uvicorn), or with the standard library. It is a service in `docker-compose.e2e.yml`, reachable only on the compose network.
- **It answers the URLs the SDK calls:**
  - `POST /{version}/models/{model}:generateContent`
  - the embedding endpoint(s) `embed_content` uses (`:batchEmbedContents` and/or `:embedContent`; the builder confirms against google-genai 2.33).
- **How it picks a reply:** from the request's `generationConfig.responseSchema`, using the property names that tell the schemas apart:
  - Writing evaluation
  - interview text evaluation
  - interview voice evaluation (has a `transcript` field)
  - report

  An unknown schema gets a 400, so a new schema fails loudly instead of quietly.
- **The replies must pass the app's own checks** (see `english_coach`, `ai_interviewer`, `report_writer`), for example:
  - **Writing:** a band in 0.5 steps, and one `sentence_correction` whose `original_sentence` is the first sentence of the essay, copied exactly from the user prompt. The spec types a fixed essay, so the correction is predictable.
  - **Interview evaluations:** `should_ask_followup: false`, `is_on_topic: true` and an empty `next_ai_question`, so the policy moves on to the next main question. High scores alone would not do it.
  - **Voice evaluation:** a fixed transcript, for example "An index lets the database find rows without scanning the whole table." The spec checks this text appears in the room.
  - **Report:** valid tags and text.
- **Embeddings:** deterministic 768-dimension vectors, derived from a hash of the text, so RAG works and question retrieval is stable.
- **Fault injection:** if the user prompt contains the marker `E2E_FAIL_BUSY`, the fake answers with 429 `RESOURCE_EXHAUSTED` and a `RetryInfo` of `3s`.
  - The 429 must carry no `QuotaFailure` whose `quotaId` contains "PerDay". Otherwise the gateway treats it as the daily quota running out and remembers it until Pacific midnight.
  - The gateway tries three times (`max_retries=2`), about 6–7 s in all. Then the user sees the Vietnamese `AI_BUSY` message with a 3 s countdown. The spec's timeouts allow for that.
- **No real network:** the service never calls Google.
- **Its own small tests** (pytest, run in CI): each schema gets a reply that parses as that schema, and the marker gets a 429.

### 4. The test stack (`docker-compose.e2e.yml`)

- **Project name** `devcoach-e2e`, with its own `container_name`s.
- **Services:** `db` (fresh volume), `backend`, `frontend`, `fake-gemini`. There is no `backup` or `cleanup` service.
- **Ports on the host:**
  - frontend: `5174`
  - backend: `8001`
  - db: not exposed
- **Backend environment** (set in the compose file, never read from `.env`):
  - `DATABASE_URL` pointing at the e2e db
  - `GEMINI_API_KEY=e2e-dummy-key`
  - `GEMINI_BASE_URL=http://fake-gemini:<port>`
  - `AI_RATE_LIMIT_PER_MINUTE=0` and `AI_RATE_LIMIT_PER_DAY=0`
  - `LOG_LEVEL=INFO`
  - CORS allowing `http://localhost:5174`
- **Frontend** builds with `VITE_API_BASE_URL=http://localhost:8001/api/v1`.
- **Setup:**
  - run `alembic upgrade head` explicitly, because the image does not run it;
  - seed the question bank with `scripts/seed_questions.py` (embeddings come from the fake). The full bank or a smaller file via `--file` both work, as long as a 4-question session can start.
- **One command brings it up and seeds it.** For example `npm run e2e:up` in `e2e/`, or a short script. The README documents it.

### 5. Playwright (`e2e/`)

- **Files:**
  - `e2e/package.json` with `@playwright/test`
  - `playwright.config.ts|js` with `baseURL` `http://localhost:5174` and Chromium only
  - `e2e/fixtures/`:
    - `cv.pdf`: a one-page made-up CV with text.
    - `answer.wav`: about 5–8 seconds of real English speech, produced with text-to-speech and committed, for example a short sentence about database indexes. A tone would get `NO_SPEECH_DETECTED` in real mode.
- **Chromium flags:** `--use-fake-ui-for-media-stream`, `--use-fake-device-for-media-stream`, `--use-file-for-fake-audio-capture=<fixtures/answer.wav>`.
- **Specs:**
  1. **`interview.spec`:**
     - Through the API: upload `cv.pdf` to `/profile/upload-cv`. The response has extracted text.
     - Interview setup → 4 questions → start.
     - Answer question 1 by text.
     - Answer question 2 by voice: record for a few seconds, stop, send. The voice transcript appears in the room.
     - End Session → "End and see report". The report shows the two answered questions and a player for the voice answer.
     - "Add to Mistake Flashcards" on one question.
     - Flashcards page → the card is there → review it (pick a rating).
     - Dashboard → sessions, interviews and flashcard counts reflect the run.
  2. **`writing.spec`:**
     - Writing → Tech Daily Standup → type the fixed essay → Evaluate.
     - The band shows, and the correction for its first sentence shows.
     - Save it to flashcards → the Flashcards page lists it.
  3. **`ai-errors.spec`:**
     - Writing with the `E2E_FAIL_BUSY` marker in the essay.
     - The Vietnamese `AI_BUSY` text shows, the button reads `Thử lại sau …s` and is disabled.
     - It re-enables, and the essay is still in the editor.
- **Isolation:** each spec starts from a state it creates. Specs run one at a time (`workers: 1`), because the app has a single default profile.
- **Assertions** use roles and labels, the same as the vitest tests.
- **Real-Gemini mode:** content-specific checks (the fixed transcript, the first-sentence correction, the busy marker) live behind a flag (`E2E_REAL_GEMINI=1`). With the flag on:
  - `interview.spec` and `writing.spec` check only structure: a band shows, the report has at least one scored question, at least one correction exists or the test notes there were none;
  - after the voice answer, `interview.spec` ends the session whatever comes next. A recorded answer will likely be judged off topic and get a follow-up;
  - `ai-errors.spec` is skipped.
- **On failure** Playwright keeps a trace, a screenshot and a video. CI uploads them as an artifact.

### 6. GitHub Actions (`.github/workflows/ci.yml`)

- **Triggers:** `push` to any branch, and `pull_request` to `main`.
- **Jobs, run in parallel:**
  1. **backend:** Python 3.12, `pip install -r backend/requirements-dev.txt`, `pytest` in `backend/`. The tests use SQLite, so no services are needed. Also runs the fake-gemini tests.
  2. **frontend:** Node (the version from the frontend's Dockerfile), `npm ci`, `npx vitest run`, `npx vite build`.
  3. **e2e:**
     - bring the test stack up with `docker compose -f docker-compose.e2e.yml up -d --build`;
     - wait for health, then seed;
     - install Playwright with Chromium and run the specs;
     - upload the Playwright report and the `docker compose logs` on failure;
     - tear the stack down.
- **No secrets are needed.** The workflow must never reference a Gemini key.
- **The README** gets a CI badge or a line saying where the CI results show up.

### 7. The manual real-Gemini run

- **Done only after the user says ok in chat.** It needs the user's real key and spends free-tier calls; expect about 8–12.
- **How:** run the dev stack (real Gemini, normal DB), then run the specs against it with `E2E_REAL_GEMINI=1`, base URL `http://localhost:5173`, and `ai-errors.spec` skipped.
- **It writes into the dev DB:** the profile's CV is replaced by the made-up `cv.pdf`, and one session, one writing submission and two flashcards are added. The user is told this before the run, including that their own CV text is overwritten. A backup is taken first.
- **Written to `docs/e2e/2026-12-xx-real-gemini-run.md`:**
  - date and commit;
  - which specs passed;
  - the number of Gemini calls, from `gemini_call` log lines;
  - each step's time;
  - anything that differed from the mocked run, for example follow-up questions;
  - screenshots or notes of surprising output.
- **No secrets and no personal CV content** go in that file.

## Left to the builder

- Fake Gemini internals: the framework, the port, and exact reply texts (within the rules above).
- Exact selectors, and how the specs wait for each state.
- Whether the e2e stack's frontend runs Vite dev or a built `vite preview`. Pick whichever is stable in CI; say why in the plan.
- How seeding is triggered (a one-shot compose service, or a script step).
- The fixture CV's content (made up, no real person), and which TTS tool produces `answer.wav`.
- Node and Playwright versions. Pin them.

## Success looks like

- On a fresh clone, one documented command runs all three specs green locally, with the dev stack still running.
- A PR to `main` shows a green CI with backend, frontend and e2e jobs. A deliberately broken flow (for example, the room not sending audio) turns e2e red.
- A voice answer can be sent in the interview room by a real user.
- `docs/e2e/…-real-gemini-run.md` records one real run.
