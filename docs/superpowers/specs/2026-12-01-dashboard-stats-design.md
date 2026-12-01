# Dashboard stats API design (issue #34)

**Intent:** the Dashboard (`frontend/src/pages/Dashboard.jsx`, design `design/Main.dc.html`) and the sidebar streak widget still show sample data from `frontend/src/mocks/dashboard.js` and constants in `Sidebar.jsx`. Issue #34 adds one backend endpoint, `GET /api/v1/dashboard/stats`, that returns everything those screens need, computed from the user's real practice. Issue #35 wires the frontend to it. Single user (`get_default_profile`), as everywhere else in the app.

## Goals

1. **Four metric cards:**
   - Total practice sessions, with the change against last week ("+6 sessions").
   - Average technical score, with the change against last week ("+4.2 pts").
   - Estimated English band, with the target from the profile.
   - Cards due today.
2. **Streak:** current streak length, and which of the last 7 days had practice (the 7 bars in the sidebar widget).
3. **Radar:** 5 skills on the design's axes, out of 100, with a target line.
4. **Weekly progression:** average technical score and average Writing score, per week, for the last 8 weeks. Computed in SQL with `AVG`, `COUNT` and `GROUP BY date_trunc('week')` on Postgres.
5. **Recent sessions:** the 6 most recent completed sessions, mixing interviews, Writing and Speaking.
6. **Indexes** so these queries stay fast as data grows.

## Non-goals

- Frontend changes (#35). The response carries raw numbers; the frontend formats text such as "+6 sessions vs last week".
- Per-user time zones. Days and weeks use the server's local date, like the rest of the app (`date.today()`).
- Caching, or storing precomputed stats.
- Editing the target band or the radar target.

## Anti-goals

- **Numbers that disagree with other screens.** The due-card count must match `GET /flashcards/due` `total_due`. The technical average must use the same sessions the interview report compares against: completed `TECH_INTERVIEW` sessions with a score.
- **A streak that looks alive after it has broken.** `streak_days` in the DB keeps its old value until the next activity, so a user idle for 5 days must not see "14 Day Streak".
- **A dashboard that errors or shows fake zeros for a new user.** No data gives `null` (or 0 for counts), never a 500.
- **Test coverage that silently skips the real SQL.** The default `pytest` run must exercise the endpoint.

## Approaches (decided with the user)

**Radar axes: A, chosen.** Keep the design's 5 axes and map the data onto them (table below). Rejected: B, rename the axes to fit the question categories (more literal, but it changes the design's labels).

**Where the aggregation runs: 3, chosen (hybrid).**
- Counts, averages and weekly grouping are SQL aggregates. A small SQLAlchemy construct, `week_start(column)`, compiles to `date_trunc('week', column)` on Postgres and to an equivalent `date()` expression on SQLite, so the default SQLite test run covers the logic.
- One Postgres-only test, skipped unless `TEST_DATABASE_URL` is set, checks the real `date_trunc` SQL. It follows the pattern of `tests/test_rag_service_postgres.py`.
- The radar is computed in Python from the per-question scores stored in each report's JSON. It reads only the most recent sessions.

Rejected:
- 1, Postgres-only SQL everywhere: the default test run would skip every test of this endpoint.
- 2, fetch rows and compute everything in Python: it does not do the issue's `GROUP BY date_trunc('week')`, and it pulls every row as data grows.

## Design

### Definitions

"Today" is `date.today()`. "This week" (for the comparisons) is the rolling window `today − 6 … today`, and "last week" is `today − 13 … today − 7`. *Claude's call:* a rolling window avoids a Monday where "this week" holds a single day and every comparison drops sharply. Calendar weeks are used only for the weekly chart, where the issue asks for `date_trunc('week')`.

"A session" is one of:
- an `interview_sessions` row with `session_type = 'TECH_INTERVIEW'`, `status = 'COMPLETED'` and a non-null `overall_score`;
- a `writing_submissions` row;
- a `speaking_submissions` row.

Interviews that are in progress or abandoned are not counted. The date of a session is its `created_at`.

### Response

`GET /api/v1/dashboard/stats` returns 200:

```json
{
  "sessions": {"total": 48, "this_week": 9, "last_week": 3, "delta": 6},
  "tech_score": {"average": 76.0, "delta": 4.2, "count": 31},
  "english_band": {"band": 6.5, "percent": 72, "target": 7.0, "sample_size": 5},
  "due_cards": 23,
  "streak": {"days": 14, "week": [true, true, true, true, true, true, false]},
  "radar": {
    "labels": ["Backend Architecture", "Database & SQL", "Problem Solving", "English Fluency", "Grammar/Vocab"],
    "current": [72, 85, 68, 74, null],
    "target": 80
  },
  "weekly": {
    "weeks": ["2026-10-12", "2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"],
    "tech": [58.0, 62.0, null, 64.0, 70.0, 74.0, 76.0, 81.0],
    "english": [52.0, 55.0, 58.0, null, 62.0, 67.0, 70.0, 72.0]
  },
  "recent": [
    {"kind": "INTERVIEW", "id": 41, "title": "Tech Interview", "topic": "Java Backend Developer", "score": 84.0, "scale": "POINTS", "created_at": "2026-11-30T09:12:00"},
    {"kind": "WRITING", "id": 7, "title": "IELTS Task 2", "topic": "Technology and education", "score": 6.5, "scale": "BAND", "created_at": "2026-11-29T10:52:02"}
  ]
}
```

**`sessions`:**
- `total`: all sessions.
- `this_week` and `last_week`: counts in the two rolling windows.
- `delta`: `this_week − last_week`.

**`tech_score`:**
- `average`: the mean `overall_score` of all completed tech interviews, rounded to 1 decimal (half up). `null` when there are none.
- `count`: how many interviews it is computed from.
- `delta`: `average` minus the average of the sessions created before the start of "this week" (what the card would have shown a week ago). `null` if either side has no sessions.

**`english_band`:**
- `band`: the mean `overall_band` of the 5 most recent English submissions (Writing and Speaking together), rounded to the nearest 0.5, as IELTS reports bands. `null` when there are none. *Claude's call:* the last 5 rather than all time, so the band follows the user's current level.
- `sample_size`: how many submissions it used (0–5).
- `percent`: `round(band / 9 × 100)` (the design shows band 6.5 as 72), or `null`.
- `target`: the first number in `user_profiles.english_target` (`"IELTS 7.0"` gives 7.0), or `null` if there is none.

**`due_cards`:** the same count as `total_due` of `GET /flashcards/due`. It reuses `_is_due` from `routes_flashcards.py`, moved to a shared helper.

**`streak`:**
- `days`: `streak_days` when `last_active_date` is today or yesterday, otherwise 0.
- `week`: 7 booleans, oldest first, ending with today. Each is true when that day has a row in `activity_days` (below).

**`radar`:**
- Each value is an integer from 0 to 100, or `null` when the axis has no data.
- `target` is the constant 80, from the design.
- The data comes from:
  - the 20 most recent completed tech interviews, through the `questions[]` of their stored report (`feedback_summary`). Each question has `category`, `score` (0–100) and `communication_score` (0–100).
  - the 10 most recent English submissions, through `band_scores[criterion].score` (0–9), converted with `× 100 / 9`.

| Axis | Values averaged |
|---|---|
| Backend Architecture | question `score` for categories `JAVA`, `PYTHON`, `REACT`, `OOP`, `SYSTEM_DESIGN` |
| Database & SQL | question `score` for `SQL` |
| Problem Solving | question `score` for `BEHAVIORAL` |
| English Fluency | every interview question's `communication_score`, plus Speaking `fluency` |
| Grammar/Vocab | Writing `lexical_resource` and `grammatical_range`, plus Speaking `vocabulary` and `grammar` |

- Each value counts once, and the axis is the plain mean, rounded half up.
- Unknown categories are ignored.
- A report or score that is missing or malformed (a hand-edited row) is skipped, not raised.

**`weekly`:**
- 8 calendar weeks. Weeks start on Monday, as with Postgres `date_trunc('week')`. The current week is last.
- `weeks` holds the Monday of each week as an ISO date.
- `tech[i]`: `AVG(overall_score)` of that week's completed tech interviews, 1 decimal.
- `english[i]`: `AVG(overall_band) × 100 / 9` of that week's Writing submissions, 1 decimal. The issue and the chart legend say "English Writing", so Speaking is left out.
- A week with no data is `null`, not 0.
- Each series is one SQL query: `SELECT week_start(created_at), AVG(...), COUNT(*) ... WHERE created_at >= :first_monday GROUP BY 1`. The 8 slots are then filled in Python.

**`recent`:**
- Up to 6 sessions, newest first, ordered by `created_at` and then `id`. Each source is queried with `ORDER BY created_at DESC LIMIT 6`, and the results are merged in Python.
- `kind`: `INTERVIEW`, `WRITING` or `SPEAKING`.
- `title`:
  - Interview: `Tech Interview`.
  - Writing: `IELTS Task 2` or `Tech Standup` (the existing `WRITING_LABELS`, with the same fallback as `card_sources._writing_name`).
  - Speaking: `Speaking`.
- `topic`:
  - Interview: `target_role`.
  - Writing: `prompt_topic`.
  - Speaking: `prompt_text`.
  - Topics are cut to 80 characters, ending with `…`.
- `score` and `scale`:
  - Interview: `overall_score` with scale `POINTS`.
  - Writing and Speaking: `overall_band` with scale `BAND`.
- `created_at`.

### Activity days and the streak

- **New table `activity_days`:** `user_id` (FK to `user_profiles`, `ON DELETE CASCADE`), `day DATE`, primary key `(user_id, day)`.
- **`touch_streak(db, profile, today)`** gains the `db` session (the four callers pass theirs) and also records today in `activity_days`. *Claude's call:* the row is looked up with `db.get(ActivityDay, (profile.id, today))` and added only if missing, which works on SQLite and Postgres alike; a second activity on the same day changes nothing. The insert goes into the same transaction as the caller's commit.
- **Interviews count toward the streak.** `finish_interview` now calls `touch_streak` when a session becomes `COMPLETED`; today, only Writing, Speaking and flashcard reviews do. *Claude's call:* the streak measures practice, and a finished mock interview is practice. A repeated finish of an already-finished session does not touch the streak.
- **Backfill (migration):** insert the distinct dates of existing completed tech interviews, Writing submissions and Speaking submissions, plus each profile's `last_active_date`. Past flashcard reviews were never logged, so they cannot be backfilled. The 7 bars may therefore miss earlier review-only days until a week of new data has built up.
- **Streak after the backfill: C, decided with the user.**
  - For each profile with a `last_active_date`, the migration counts the run of consecutive days in `activity_days` that ends on `last_active_date`.
  - It then sets `streak_days = max(streak_days, that run)`.
  - A streak can only grow (from days of interview practice that never counted), never shrink. Shrinking could happen because review-only days are missing from the backfill.
  - Rejected:
    - A, leave `streak_days` alone: the number and the bars can disagree until the user's next break.
    - B, recompute it outright: it cuts real streaks that included review-only days.
  - The run-length calculation is a plain Python function in the migration (loop back from `last_active_date` while the previous day is present). It is unit-tested on its own.

### Indexes

Migration `0008` adds:
- `activity_days`, plus its backfill;
- `ix_interview_sessions_user_created` on `(user_id, created_at)`;
- `ix_writing_submissions_user_created` on `(user_id, created_at)`;
- `ix_speaking_submissions_user_created` on `(user_id, created_at)`.

Like `0005` and `0007`, the migration uses `IF NOT EXISTS`, so it also runs on a database built from `init_db.sql`. `scripts/init_db.sql` is updated to match. The existing single-column `user_id` indexes stay; *Claude's call:* dropping them is a separate clean-up.

### Code layout

- `app/api/routes_dashboard.py`: `GET /dashboard/stats`, registered in `app/api/router.py`.
- `app/schemas/dashboard.py`: the response models.
- `app/services/dashboard_stats.py`: the query functions and the pure radar and rounding helpers. Each part is a function, so it can be tested on its own.
- `app/core/sql.py` (name is the builder's call): the `week_start` construct, with its two dialect compilers.
- `app/models/activity_day.py`, `alembic/versions/0008_dashboard_stats.py`, and changes to `app/services/streak.py` and `app/services/interview_service.py`.
- Tests:
  - `tests/test_dashboard_stats.py`: the endpoint on SQLite, with rows built directly. The conftest gains `ActivityDay` table creation.
  - `tests/test_dashboard_postgres.py`: the weekly SQL on real Postgres, skipped without `TEST_DATABASE_URL`.

### Errors

- The endpoint takes no parameters and has no error responses of its own.
- Bad stored data (a NULL `created_at`, a malformed report) is skipped. It must not cause a 500.
- Rows with a NULL `created_at` are counted in `total` but in no week and no window.

## Left to the builder

- The names of the internal helpers and of the SQL helper module.
- How the Python rounding helper is shared: `_round_half_up` already exists in `interview_report.py`.
- The exact SQLite expression for `week_start`. It must return the Monday of the date's week, and agree with Postgres for every weekday.
