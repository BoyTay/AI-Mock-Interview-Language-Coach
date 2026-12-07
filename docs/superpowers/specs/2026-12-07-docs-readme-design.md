# Documentation design (issue #40)

**Intent:** someone opening the repository on GitHub should understand in one screen what DevCoach AI does and what it looks like. Today `README.md` (218 lines) grew one issue at a time: its status line, "planned tech" and roadmap are out of date, run instructions are mixed with per-endpoint notes, and there are no screenshots, no environment table, no architecture diagram and no list of known limitations.

## Goals

1. `README.md` is a front page of about 150 lines: what the project is, screenshots, features, how it works, tech stack, quick start, known limitations and future work, and links to the detail pages.
2. Every detail now in the README moves to a page under `docs/`, corrected where it is out of date. Nothing is dropped.
3. A table of every variable in `.env.example`, and how to get a `GEMINI_API_KEY`.
4. An architecture diagram and the RAG data flow, as Mermaid so GitHub draws them and they stay editable.
5. Screenshots that can be taken again with one command when the screens change.

## Non-goals

- A wiki, GitHub Pages or an English translation. Text stays in Vietnamese, as the rest of the repo.
- Rewriting `KeHoach.md`, `e2e/README.md`, `docs/evals/*` or the specs and plans. They are linked, not merged.
- Code changes, beyond the screenshot script.

## Anti-goals

- **Claims the code does not back.** Every feature, limit, default and command in the docs is checked against the code or `.env.example`.
- **Personal data in images.** Screenshots use the E2E stack with the fake Gemini and invented data.
- **Losing a detail in the move.** Each current README section has a stated new home (table below).

## Structure

### `README.md`

1. Title, CI badge, one paragraph: an AI coach for software engineering students, for technical interviews (text or voice, with follow-up questions, scored against reference answers) and English (IELTS Writing Task 2, Tech Daily Standup writing and speaking), with mistakes turned into SM-2 flashcards.
2. Screenshots: a 2-column table of 6 images, each with a one-line caption: Dashboard, interview room, interview report, Writing feedback, Speaking feedback, Flashcards. The Profile screen is linked rather than shown.
3. Features, grouped by area (Tech Interview, English Coach, Flashcards, Dashboard and Profile), one line each.
4. How it works: the architecture diagram and the RAG flow (below), plus one paragraph on how answers are scored (the v1.0 formula from `KeHoach.md` section 8).
5. Tech stack, one line per layer.
6. Quick start: copy `.env.example`, set `POSTGRES_PASSWORD` and `GEMINI_API_KEY`, `docker compose up -d --build`, run migrations, seed questions, open http://localhost:5173. Link to `docs/setup.md` for the rest.
7. Known limitations and future work (below).
8. Documentation index: links to the `docs/` pages, `e2e/README.md`, `docs/evals/`, `KeHoach.md`, `design/`.

### Diagrams

- **Architecture** (`flowchart`): browser (React, Vite) → FastAPI backend → PostgreSQL with pgvector; backend → Gemini (chat, audio, embeddings) through `gemini_gateway`; backend → `audio_uploads` volume; the `cleanup` service → `audio_uploads` and the database; the `backup` service → `./backups`.
- **RAG flow** (`flowchart`, matching `rag_service.py` and `question_seeder.py`):
  - Seeding: questions in `scripts/data` → `gemini-embedding-001` (768 dimensions) → `question_bank.embedding` (HNSW index, cosine).
  - Starting an interview: role + JD (first 2,000 characters) + CV (first 1,500) → query embedding; role + JD → keywords; score = cosine similarity + 0.3 × keyword rank (`ts_rank_cd`); optional difficulty filter; top 30 → at most 3 per category → the questions for the session (6 by default) → the AI interviewer asks them and adds up to 2 follow-ups each.

### `docs/` pages

| Page | Content | Comes from |
|---|---|---|
| `docs/setup.md` | Requirements, first run, environment variable table, getting a Gemini key (Google AI Studio → Get API key; the free tier's daily limits), migrations, seeding questions, ports, restarting after config changes, running tests | README "Chạy dự án" (run, migrate, seed, test lines), `.env.example` |
| `docs/operations.md` | Backup and restore (moved as is), recording storage and cleanup, AI error handling and limits, logs | README "Sao lưu và khôi phục CSDL", "Lỗi khi gọi AI", the cleanup lines of "Chạy dự án" |
| `docs/testing.md` | Unit tests, end-to-end (moved, with the CV step corrected to "on the Profile screen"), CI, the AI scoring evals | README "Kiểm thử end-to-end", the eval lines of "Chạy dự án" |
| `docs/api.md` | Endpoints by area with their limits and error codes: profile, interview (text and voice), writing, speaking, flashcards, dashboard | the per-endpoint lines of "Chạy dự án" and the Speaking paragraph, checked against the routers |

The design-system and v1.0-decision sections stay in the README only as one line each with a link, since `design/` and `KeHoach.md` hold the detail.

### Screenshots

- `e2e/tools/screenshots.js`: a Playwright script run against the E2E stack (`bash e2e/stack.sh up`, then `node tools/screenshots.js` from `e2e/`). It seeds data through the API helpers already in `e2e/tests/helpers.js` (a finished interview, a writing submission, a speaking submission, a due card, the fixture CV), opens each screen at 1440 × 900, and writes PNGs to `docs/images/`.
- Images are named by screen (`dashboard.png`, `interview-room.png`, `interview-report.png`, `writing-review.png`, `speaking-review.png`, `flashcards.png`, `profile.png`).
- `docs/testing.md` says how to run it.

### Known limitations (each checked before it is written)

- One built-in user and no sign-in.
- The question bank has 80 questions (Java, Python, SQL, OOP, React, System Design, Behavioral), written for Java and Python backend intern roles; other roles get the nearest matches.
- The job description is entered per session, not stored in the profile.
- Gemini's free tier allows few requests a day, so a long practice day can hit the quota.
- AI scoring is checked against a small set of self-estimated reference answers (`docs/evals/`), not examiners; Speaking pronunciation marks have not been measured on real voices.
- Safari's `audio/mp4` recordings have not been tested with real devices.
- The rate-limit counters are in memory and reset when the backend restarts.
- Recordings are not backed up.
- End-to-end tests run in Chromium only.

### Future work

Taken from what the code and plan already point to: more roles (Frontend, System Design, from `KeHoach.md` 8.1), sign-in and several users, measuring Speaking scoring on real recordings, storing JDs in the profile, and the v1.0 release package (#41).
