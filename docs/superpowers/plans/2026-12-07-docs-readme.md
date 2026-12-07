# Documentation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn `README.md` into a short front page with screenshots and diagrams, and move every detail into four pages under `docs/`.

**Architecture:** Markdown only, plus one Playwright script that seeds invented data on the E2E stack and writes screenshots to `docs/images/`. Diagrams are Mermaid blocks that GitHub renders.

**Tech Stack:** Markdown, Mermaid, Playwright (Node, from `e2e/`).

**Spec:** `docs/superpowers/specs/2026-12-07-docs-readme-design.md`

## Global Constraints

- Vietnamese prose, as the rest of the repo; code, commands, env names and UI labels stay as they are.
- Every fact (default, limit, command, error code, file path) is checked against the code or `.env.example` before it is written. When the old README and the code disagree, the code wins and the change is noted in the commit message.
- No section of the old README is dropped: each lands where the spec's `docs/` table says.
- Relative links only, from the file's own folder.
- Old README for reference while moving: `git show main:README.md`.

## Review Focus

- **A reader following the quick start on a fresh clone:** every command works in order, including migrations and seeding before the first interview. Task 6 runs the commands against a fresh `.env` copy.
- **Git Bash on Windows:** the `MSYS_NO_PATHCONV=1` note stays with every `docker compose exec ... /scripts/...` command that needs it (backup, restore, seed). Checked in Task 3 and Task 2.
- **Broken links after the move:** anchors and paths in the README and `docs/` all resolve. Task 7 runs a link check.
- **Mermaid that GitHub refuses to draw** (a stray parenthesis or quote breaks it). Task 6 renders both diagrams with mermaid-cli.
- **A screenshot showing stale or empty data** (a loading skeleton, an empty Dashboard). Task 1 waits for each screen's content and Task 1's last step looks at every image.

---

### Task 1: Screenshot script and images

**Files:**
- Create: `e2e/tools/screenshots.js`, `docs/images/{dashboard,interview-room,interview-report,writing-review,speaking-review,flashcards,profile}.png`

**Interfaces:**
- Consumes: from `e2e/tests/helpers.js`: `seedFinishedInterview(request)`, `seedWritingSubmission(request)`, `seedSpeakingSubmission(request)`, `seedDueCard(request)`, `CV_PDF`, `API`.
- Produces: the seven PNGs, 1440 × 900 viewport, `fullPage: false` except `interview-report` and `dashboard` (full page).

Behaviour: run with `node tools/screenshots.js` from `e2e/` against the stack at `http://localhost:5174` (override with `E2E_BASE_URL`). It uses `chromium` and `request.newContext()` from `@playwright/test`. Order: upload `CV_PDF` on `/profile` and wait for "Extracted CV text, scrollable" → `profile.png`; seed one writing, one speaking, one finished interview and one due card; open `/english/writing/{id}` → `writing-review.png`; `/english/speaking/{id}` → `speaking-review.png`; `/interview/{id}/report` → `interview-report.png`; start a live room through `/interview` (role "Java Backend Developer", 4 questions), send one typed answer and wait for the reply → `interview-room.png`; `/flashcards` → `flashcards.png`; `/` last, after all the seeding → `dashboard.png`. Before each shot: wait for `networkidle` and for no `[aria-busy="true"]`. It reuses Chromium's fake-media flags only if the room needs them (it does not; answers are typed).

- [ ] **Step 1:** `bash e2e/stack.sh up`.
- [ ] **Step 2:** Write the script; run `cd e2e && node tools/screenshots.js`. Expected: seven files in `docs/images/`, each under 400 KB.
- [ ] **Step 3:** Open each PNG and check: real content, no skeleton, no error banner, no personal data.
- [ ] **Step 4:** `bash e2e/stack.sh down`; commit `Add a script that takes the README screenshots`.

### Task 2: `docs/setup.md`

**Files:** Create `docs/setup.md`.

Content (spec, `docs/setup.md` row):
- Requirements: Docker Desktop (Compose v2), Git; a Gemini API key for AI features.
- First run: the quick-start commands in full, with the ports (frontend 5173, backend 8000 with `/docs` and `/health`, Postgres `DB_HOST_PORT`).
- Environment variables: one table row per variable in `.env.example` (all 18), columns *Biến*, *Mặc định*, *Ý nghĩa*; defaults copied from `.env.example`, meanings from its comments and `backend/app/core/config.py`.
- Getting a key: Google AI Studio (https://aistudio.google.com/apikey) → *Create API key* → paste into `GEMINI_API_KEY`; free tier daily limits, and that `docker compose restart backend` is needed after changing it.
- Migrations and seeding (with the Git Bash note), restarting the frontend after Vite/Tailwind changes, running backend and frontend tests.

- [ ] **Step 1:** List the variables: `grep -E '^[A-Z_]+=' .env.example | cut -d= -f1` → 18 names; each appears once in the table.
- [ ] **Step 2:** Write the page.
- [ ] **Step 3:** Check every command against `docker-compose.yml` service names and script paths (`scripts/seed_questions.py` is mounted at `/scripts`).
- [ ] **Step 4:** Commit `Add the setup guide with the environment variable table`.

### Task 3: `docs/operations.md`

**Files:** Create `docs/operations.md`.

Content: the old README's "Sao lưu và khôi phục CSDL" (with its "Khôi phục" and "Kiểm thử" subsections) and "Lỗi khi gọi AI" moved as they are, plus a "Bản ghi âm" section from the old "Chạy dự án" lines on storage, `AUDIO_RETENTION_DAYS`, the `cleanup` service, `--dry-run` and `--force`, and a "Log" section.

- [ ] **Step 1:** Move the text; fix only what the code contradicts (check defaults against `.env.example` and the deadlines table against `backend/app/api/*.py` `*_BUDGET_S` constants).
- [ ] **Step 2:** Commit `Move operations notes out of the README`.

### Task 4: `docs/testing.md`

**Files:** Create `docs/testing.md`.

Content: unit tests (backend, frontend, the fake Gemini's own tests from `e2e/README.md`), the old "Kiểm thử end-to-end" section with the interview step now "tải CV trên màn Profile", CI, the evals (`run_writing_eval`, `run_interview_eval`, `run_rag_eval`, links to `docs/evals/`), and "Chụp lại ảnh màn hình" with Task 1's command.

- [ ] **Step 1:** Write the page; check the spec count (`ls e2e/tests/*.spec.js` → 5) and the commands in `e2e/package.json`.
- [ ] **Step 2:** Commit `Move the testing notes out of the README`.

### Task 5: `docs/api.md`

**Files:** Create `docs/api.md`.

Content: one section per router (`routes_profile.py`, `routes_interview.py`, `routes_english.py`, `routes_flashcards.py`, `routes_dashboard.py`), each endpoint as `METHOD /api/v1/path`, a line on what it does, its limits and error codes. Source the text from the old README's endpoint notes, checked against the router code; the error body shape and the AI error codes link to `operations.md`. A note that `/docs` (Swagger) is the full reference.

- [ ] **Step 1:** List the routes: `grep -nE '@router\.(get|post|put|delete|patch)' backend/app/api/routes_*.py` and the router prefixes; every one appears in the page.
- [ ] **Step 2:** Write the page.
- [ ] **Step 3:** Commit `Add an API overview page`.

### Task 6: The new README

**Files:** Modify `README.md` (rewrite).

Content: the spec's eight README sections in order. Screenshots as a 2-column HTML table (`<table>` with `<img src="docs/images/…" width="100%">` and a caption cell). Diagrams exactly as the spec's "Diagrams" section. Scoring paragraph: one question = `0.7 × technical_accuracy_score + 0.3 × communication_clarity_score`, session = mean (from `KeHoach.md` 8.2). Limitations and future work as the spec lists them.

- [ ] **Step 1:** Write the README; `wc -l README.md` → between 120 and 180.
- [ ] **Step 2:** Validate the Mermaid: copy each block to the scratchpad and run `npx -y @mermaid-js/mermaid-cli -i <block>.mmd -o <block>.svg`; both render without error. Look at the SVGs.
- [ ] **Step 3:** Fresh-clone check of the quick start: in a scratch clone with `cp .env.example .env`, read each command against `docker-compose.yml`; then run the migration and seed commands on the dev stack.
- [ ] **Step 4:** Commit `Rewrite the README as a front page`.

### Task 7: Nothing lost, nothing broken

- [ ] **Step 1:** For each `##`/`###` heading of `git show main:README.md`, name the file and heading that now holds it; any without a home is added.
- [ ] **Step 2:** Link check: a short script lists every relative link and image in `README.md` and `docs/*.md` (not `docs/superpowers/`) and checks each path exists and each `#anchor` matches a heading. Expected: no misses.
- [ ] **Step 3:** Commit any fixes `Fix links in the docs`.
