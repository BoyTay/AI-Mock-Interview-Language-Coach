# Dashboard Stats API Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `GET /api/v1/dashboard/stats` returns the Dashboard's metrics, streak, radar, 8-week progression and recent sessions from real data (issue #34).

**Architecture:**
- An `activity_days` table records each day the user practised; `touch_streak` writes to it, and finishing an interview now calls it.
- A `week_start()` SQL construct compiles to `date_trunc('week', …)` on Postgres and to a `date()` expression on SQLite, so the weekly `GROUP BY` runs in SQL and is still tested in the default run.
- `app/services/dashboard_stats.py` holds pure helpers (rounding, radar, week filling) and the queries. A thin route returns its result.

**Tech Stack:** FastAPI, SQLAlchemy 2, Alembic, Pydantic 2, Postgres 16 (SQLite in tests), pytest.

**Spec:** `docs/superpowers/specs/2026-12-01-dashboard-stats-design.md`

## Global Constraints

- **Test command** (run from `backend/`):

  ```
  /c/Users/Admin/AppData/Local/Temp/claude/599bdacca99f21d2/b1342cca-cd27-4285-9af5-b3c06fada571/scratchpad/venv/Scripts/python.exe -m pytest -q -p no:cacheprovider
  ```

  This is called `PYTEST` below. Baseline on this branch: 595 passed, 10 skipped.
- **"Today"** is the server's local date. The route passes `date.today()`; the service functions take `today: date` so tests can fix it.
- **A session** is one of:
  - an `interview_sessions` row with `session_type = 'TECH_INTERVIEW'`, `status = 'COMPLETED'` and `overall_score IS NOT NULL`;
  - any `writing_submissions` row;
  - any `speaking_submissions` row.

  Always filtered by `user_id = profile.id`. A row with NULL `created_at` counts in `total`, but in no window or week.
- **Windows:** "this week" is `[today − 6, today]` and "last week" is `[today − 13, today − 7]`, compared on `created_at`'s date. "Before this week" is `created_at < today − 6`, as a date at 00:00.
- **Weeks** start on Monday. There are 8 of them, the current one last; `weeks[i]` is that Monday's ISO date string.
- **Rounding:**
  - Averages are rounded to 1 decimal, half up.
  - Radar values are integers, half up.
  - The English band is rounded to the nearest 0.5, half up (6.25 becomes 6.5; 6.24 becomes 6.0).
  - `percent = round_half_up(band / 9 × 100)` (band 6.5 gives 72).
- **Radar:**
  - Labels, in order: `["Backend Architecture", "Database & SQL", "Problem Solving", "English Fluency", "Grammar/Vocab"]`.
  - `target` is 80.
  - Backend Architecture uses categories `JAVA, PYTHON, REACT, OOP, SYSTEM_DESIGN`; Database & SQL uses `SQL`; Problem Solving uses `BEHAVIORAL`.
  - English Fluency uses every question's `communication_score`, plus Speaking `fluency`.
  - Grammar/Vocab uses Writing `lexical_resource` and `grammatical_range`, plus Speaking `vocabulary` and `grammar`.
  - Band scores are converted with `× 100 / 9`.
  - It reads the 20 most recent completed tech interviews and the 10 most recent English submissions.
- **English band:** the 5 most recent Writing and Speaking submissions combined. `target` is the first number in `english_target` (regex `\d+(?:\.\d+)?`).
- **Recent sessions:**
  - Up to 6.
  - `title`:
    - Interview: `Tech Interview`.
    - Writing: `card_sources._writing_name(task_type)`.
    - Speaking: `Speaking`.
  - `topic`: `target_role`, `prompt_topic` or `prompt_text`, cut to 80 characters (79 characters plus `…` when longer).
  - `scale`: `POINTS` for interviews, `BAND` for Writing and Speaking.
- **Migration** `0008`, `down_revision = "0007"`. It uses `IF NOT EXISTS` throughout, like 0007, and `scripts/init_db.sql` is updated to match.

## Review Focus

1. **A brand-new profile with no sessions, cards or activity** must get 200 with zeros and nulls, never a 500. Test: `test_empty_profile_gets_zeros_and_nulls` (Task 5).
2. **A streak whose `last_active_date` is 2 or more days ago** must show `days: 0`, not the stored number. Test: `test_broken_streak_shows_zero` (Task 5).
3. **Other profiles' rows, in-progress interviews and `ENGLISH_SPEAKING`-type interview sessions** must not appear in any metric or in recent. Test: `test_only_this_profiles_completed_tech_interviews_count` (Task 5).
4. **Hand-edited or malformed reports** (`feedback_summary` is None, has no `questions`, or a question lacks `score`, or has a non-numeric one) are skipped, not raised. Test: `test_radar_skips_malformed_reports` (Task 4).
5. **Week boundaries:** a Sunday 23:59 session and a Monday 00:00 session fall in different weeks, the same way in SQLite and Postgres. Tests: `test_week_start_returns_monday_for_every_weekday` (Task 3, both dialects) and `test_weekly_groups_by_monday_weeks` (Task 5).

---

### Task 1: Activity days and the streak hook

**Files:**
- Create: `backend/app/models/activity_day.py` (export it from `app/models/__init__.py`)
- Modify: `backend/app/services/streak.py`
- Modify: the callers of `touch_streak`:
  - `app/api/routes_english.py` (2 calls)
  - `app/api/routes_flashcards.py` (1 call)
- Modify: `backend/app/services/interview_service.py` (`finish_interview`)
- Modify: `backend/tests/conftest.py`: create `ActivityDay.__table__` in `db_session`
- Test: `backend/tests/test_streak.py` (new), `backend/tests/test_interview_report_api.py`

**Interfaces:**
- Produces:
  - `class ActivityDay(Base)`: `__tablename__ = "activity_days"`. Columns: `user_id: int`, an FK to `user_profiles.id` with `ondelete="CASCADE"` and part of the primary key; `day: date`, a `Date` and part of the primary key.
  - `touch_streak(db: Session, profile: UserProfile, today: date) -> None`. The streak rules are unchanged. It also adds `ActivityDay(user_id=profile.id, day=today)` when `db.get(ActivityDay, (profile.id, today))` is None. It does not commit.

- [ ] **Step 1: Write the failing tests.**
  - In `test_streak.py`:
    - `test_touch_records_the_day_once`: call `touch_streak` twice for the same `today`. Exactly one `ActivityDay` row exists, and `streak_days == 1`.
    - `test_touch_on_consecutive_days_records_both_and_extends`: two touches on consecutive days give 2 rows and `streak_days == 2`.
  - In `test_interview_report_api.py`:
    - `test_finishing_an_interview_counts_as_activity`: after `finish`, the profile has `last_active_date == date.today()` and `streak_days == 1`, and an `ActivityDay` row exists for today.
    - `test_finishing_twice_does_not_touch_the_streak_again`: set `streak_days = 7` and `last_active_date = today − 3` after the first finish, then call finish again (it returns the stored report). The streak values are unchanged.
- [ ] **Step 2: Run the tests and confirm they fail.** Run `PYTEST tests/test_streak.py tests/test_interview_report_api.py`. Expected: FAIL, because `ActivityDay` cannot be imported.
- [ ] **Step 3: Implement.**
  - Write the model.
  - Give `touch_streak` its new signature.
  - Update the 3 existing calls to pass `db`.
  - In `finish_interview`, call `touch_streak(db, profile, date.today())` right before the `db.commit()` that sets `COMPLETED`. Do not call it on the early return for an already-finished session.
  - Add `ActivityDay.__table__.create(engine)` in conftest.
- [ ] **Step 4: Run the full suite.** Run `PYTEST`. Expected: 599 passed, 10 skipped.
- [ ] **Step 5: Commit** with the message "Record practice days and count finished interviews toward the streak".

### Task 2: Migration 0008

**Files:**
- Create: `backend/alembic/versions/0008_dashboard_stats.py`
- Modify: `scripts/init_db.sql`
- Test: `backend/tests/test_migration_0008.py` (new; load the file with `importlib.util.spec_from_file_location`)

**Interfaces:**
- Produces, in the migration module: `streak_run(days: set[date], last: date) -> int`. It returns the number of consecutive days ending on `last` that are all in `days`; 0 if `last` is not in `days`.

The upgrade, in order (Postgres SQL; each statement is guarded with `IF NOT EXISTS` or `ON CONFLICT DO NOTHING`):
1. `CREATE TABLE IF NOT EXISTS activity_days (user_id INT NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE, day DATE NOT NULL, PRIMARY KEY (user_id, day))`.
2. Create these 3 indexes with `IF NOT EXISTS`:
   - `ix_interview_sessions_user_created ON interview_sessions (user_id, created_at)`;
   - `ix_writing_submissions_user_created ON writing_submissions (user_id, created_at)`;
   - `ix_speaking_submissions_user_created ON speaking_submissions (user_id, created_at)`.
3. Backfill `INSERT INTO activity_days (user_id, day) SELECT DISTINCT user_id, CAST(created_at AS DATE) … ON CONFLICT DO NOTHING`, from:
   - completed `TECH_INTERVIEW` sessions with a score;
   - `writing_submissions`;
   - `speaking_submissions`;
   - `user_profiles.last_active_date`.

   Skip NULL `user_id`, `created_at` and `last_active_date`.
4. Streak repair. For each `user_profiles` row with a `last_active_date`:
   - read its days from `activity_days`;
   - compute `run = streak_run(days, last_active_date)`;
   - run `UPDATE user_profiles SET streak_days = GREATEST(COALESCE(streak_days, 0), :run) WHERE id = :id`.

   Use `op.get_bind()`.

Downgrade: drop the 3 indexes and the table, all with `IF EXISTS`. The streak values are not reverted.

- [ ] **Step 1: Write the failing tests** in `test_migration_0008.py`:
  - `test_streak_run_counts_back_from_the_last_day`: `{d0, d0−1, d0−2, d0−4}` ending at `d0` gives 3.
  - `test_streak_run_is_zero_when_last_day_missing`: gives 0.
  - `test_streak_run_single_day`: gives 1.
  - `test_migration_links_to_0007`: `module.revision == "0008"` and `module.down_revision == "0007"`.
- [ ] **Step 2: Run the tests and confirm they fail.** Run `PYTEST tests/test_migration_0008.py`. Expected: FAIL (the file does not exist).
- [ ] **Step 3: Write the migration.** Then add the same table and indexes to `scripts/init_db.sql`, after the `speaking_submissions` block, matching that file's style.
- [ ] **Step 4: Run the tests and check the SQL.** Run `PYTEST tests/test_migration_0008.py`. Expected: PASS. Also check that the offline SQL renders: from `backend/`, run `alembic upgrade 0007:0008 --sql` with the venv's alembic and `DATABASE_URL=postgresql+psycopg://u:p@localhost/x`.
  - Expected: the DDL and backfill statements are printed with no error.
  - The streak repair step must skip itself in offline mode (`if context.is_offline_mode(): return` before reading rows).
- [ ] **Step 5: Commit** with the message "Add activity days, backfill them and dashboard indexes (migration 0008)".

### Task 3: `week_start` SQL construct

**Files:**
- Create: `backend/app/core/sql.py`
- Test: `backend/tests/test_sql_week_start.py` (SQLite), and `backend/tests/test_dashboard_postgres.py` (Postgres, skipped without `TEST_DATABASE_URL`; follow the pattern of `test_rag_service_postgres.py`)

**Interfaces:**
- Produces: `class week_start(FunctionElement)`, with `type = Date()` and `inherit_cache = True`. `week_start(column_or_expr)` returns the Monday of that timestamp's week, as a `date`.
  - Postgres compiler: `CAST(date_trunc('week', <expr>) AS DATE)`.
  - SQLite compiler: `date(<expr>, 'weekday 0', '-6 days')`.

- [ ] **Step 1: Write the failing tests.**
  - `test_week_start_returns_monday_for_every_weekday`: run it once per day from Mon 2026-11-23 00:00 to Sun 2026-11-29 23:59:59, using `select(week_start(literal(dt, DateTime)))` on an in-memory SQLite engine. Each returns `date(2026, 11, 23)`. Also, Mon 2026-11-30 00:00 returns `date(2026, 11, 30)`.
  - In the Postgres file, the same test against `TEST_DATABASE_URL`.
- [ ] **Step 2: Run the tests and confirm they fail.** Run `PYTEST tests/test_sql_week_start.py`. Expected: FAIL (import error).
- [ ] **Step 3: Implement the construct** with `sqlalchemy.ext.compiler.compiles`, for `"postgresql"` and `"sqlite"`.
- [ ] **Step 4: Run the tests and confirm they pass.** Run `PYTEST tests/test_sql_week_start.py tests/test_dashboard_postgres.py`. Expected: the SQLite test passes; the Postgres test is skipped, unless `TEST_DATABASE_URL` is set.
- [ ] **Step 5: Commit** with the message "Add a week_start SQL construct for Postgres and SQLite".

### Task 4: Pure dashboard helpers

**Files:**
- Create: `backend/app/services/rounding.py`. Move `_round_half_up` out of `interview_report.py` as `round_half_up(value: float, digits: int = 0) -> float`, and have `interview_report` import it.
- Create: `backend/app/services/dashboard_stats.py` (helpers only in this task)
- Test: `backend/tests/test_dashboard_stats.py` (new; the helper tests go at the top)

**Interfaces:**
- Produces, in `dashboard_stats.py`:
  - `RADAR_LABELS: list[str]`, `RADAR_TARGET = 80`.
  - `round_band(value: float) -> float`: nearest 0.5, half up.
  - `band_percent(band: float) -> int`.
  - `parse_target(text: str | None) -> float | None`.
  - `clip_topic(text: str, limit: int = 80) -> str`.
  - `radar_values(reports: list[dict | None], english: list[tuple[str, dict]]) -> list[int | None]`.
    - `reports` are interview `feedback_summary` values.
    - `english` is a list of `(kind, band_scores)`, where kind is `"WRITING"` or `"SPEAKING"`.
  - `fill_weeks(rows: list[tuple[date, float]], first_monday: date, count: int = 8) -> list[float | None]`. Each average is rounded to 1 decimal.

- [ ] **Step 1: Write the failing tests.**
  - `test_round_band_steps`: `6.24→6.0`, `6.25→6.5`, `6.74→6.5`, `6.75→7.0`.
  - `test_band_percent`: `6.5→72`, `9.0→100`, `0→0`.
  - `test_parse_target`: `"IELTS 7.0"→7.0`, `"band 6.5 by June"→6.5`, `None→None`, `"no number"→None`.
  - `test_clip_topic`: 80 characters are unchanged; 81 characters become 79 plus `…`.
  - `test_radar_maps_categories_and_english`:
    - One report with the questions JAVA 70 (comm 80), SQL 90 (comm 60), BEHAVIORAL 50 (comm 70), and UNKNOWN 10 (comm 100).
    - Writing `{lexical_resource: 6.0, grammatical_range: 7.0, task_response: 9.0, coherence_cohesion: 9.0}`.
    - Speaking `{fluency: 7.2, vocabulary: 6.3, grammar: 5.4, pronunciation: 9.0}`, each as `{"score": x}`.
    - Expected:
      - Backend 70;
      - Database 90;
      - Problem Solving 50;
      - English Fluency `round_half_up(mean([80, 60, 70, 100, 80]))` = 78;
      - Grammar/Vocab `round_half_up(mean([66.67, 77.78, 70, 60]))` = 69.
    - Write the expected values as computed literals in the test.
  - `test_radar_axis_without_data_is_none`: no reports and no English give `[None] * 5`.
  - `test_radar_skips_malformed_reports`: this input gives the same result as the valid report alone:
    - `None`;
    - `{}`;
    - `{"questions": [{"category": "SQL"}]}`;
    - `{"questions": [{"category": "SQL", "score": "x", "communication_score": None}]}`;
    - one valid report.
  - `test_fill_weeks_places_rows_and_leaves_gaps_none`: with `first_monday = 2026-10-12`, the rows `[(2026-10-12, 58.04), (2026-11-30, 81.06)]` give `[58.0, None, None, None, None, None, None, 81.1]`. A row outside the 8 weeks is ignored.
- [ ] **Step 2: Run the tests and confirm they fail.** Run `PYTEST tests/test_dashboard_stats.py`. Expected: FAIL (import error).
- [ ] **Step 3: Implement the helpers** and the rounding move.
- [ ] **Step 4: Run the full suite.** Run `PYTEST`. Expected: everything passes, including `test_interview_report.py`, which is unchanged after the move.
- [ ] **Step 5: Commit** with the message "Add dashboard rounding, radar and week helpers".

### Task 5: Queries, schema and endpoint

**Files:**
- Create: `backend/app/schemas/dashboard.py`, `backend/app/api/routes_dashboard.py`
- Modify:
  - `backend/app/services/dashboard_stats.py`: add the queries and `collect_stats`.
  - `backend/app/api/router.py`: register the route.
  - `backend/app/api/routes_flashcards.py`: move `_is_due` to `app/services/flashcard_queries.py` as `is_due(today: date)`, and import it back.
- Test: `backend/tests/test_dashboard_stats.py` (endpoint tests below the helper tests)

**Interfaces:**
- Consumes: `ActivityDay` (Task 1), `week_start` (Task 3), the helpers (Task 4), and `card_sources._writing_name`.
- Produces:
  - **Schemas:**
    - `SessionCounts(total: int, this_week: int, last_week: int, delta: int)`.
    - `TechScore(average: float | None, delta: float | None, count: int)`.
    - `EnglishBand(band: float | None, percent: int | None, target: float | None, sample_size: int)`.
    - `Streak(days: int, week: list[bool])`.
    - `Radar(labels: list[str], current: list[int | None], target: int)`.
    - `Weekly(weeks: list[str], tech: list[float | None], english: list[float | None])`.
    - `RecentSession(kind: str, id: int, title: str, topic: str, score: float, scale: str, created_at: datetime | None)`.
    - `DashboardStats(sessions: SessionCounts, tech_score: TechScore, english_band: EnglishBand, due_cards: int, streak: Streak, radar: Radar, weekly: Weekly, recent: list[RecentSession])`.
  - `collect_stats(db: Session, profile: UserProfile, today: date) -> DashboardStats`.
  - The route: `GET /dashboard/stats` with `response_model=DashboardStats`. It calls `collect_stats(db, get_default_profile(db), date.today())`.

How it is computed:
- **`weekly`:** two queries of the form `select(week_start(created_at), func.avg(...)).where(..., created_at >= first_monday).group_by(1)`, where `first_monday = today − today.weekday() − 49 days`.
  - Writing averages are multiplied by `100 / 9` in Python before `fill_weeks`.
- **Counts and averages:** SQL `func.count` and `func.avg`.
- **`tech_score.delta`:** `average − AVG(overall_score WHERE created_at < start of this week)`, rounded to 1 decimal. It is `None` if either side is `None`.
- **`recent`:** each source is queried with `ORDER BY created_at DESC, id DESC LIMIT 6`. The results are merged, sorted by `(created_at or datetime.min, id)` in descending order, and the first 6 are kept.

Tests: use `client` and `db_session`, and add the rows directly. Build a `feedback_summary` as `{"questions": [{"category": ..., "score": ..., "communication_score": ...}]}`. Fix `today` by calling `collect_stats` directly where a date matters, and use the endpoint for the shape.

- [ ] **Step 1: Write the failing tests.**
  - `test_empty_profile_gets_zeros_and_nulls`: `GET /api/v1/dashboard/stats` returns 200 with:
    - `sessions == {total: 0, this_week: 0, last_week: 0, delta: 0}`;
    - `tech_score == {average: None, delta: None, count: 0}`;
    - `english_band.band is None`, `english_band.target == 7.0` (conftest's "IELTS 7.0");
    - `due_cards == 0`;
    - `streak == {days: 0, week: [False] * 7}`;
    - `radar.current == [None] * 5`, `radar.target == 80`;
    - 8 weeks, with all-None series;
    - `recent == []`.
  - `test_session_counts_use_rolling_weeks`: `today = date(2026, 12, 1)`.
    - Rows: 2 interviews at `today` and `today − 6`; 1 writing at `today − 7`; 1 speaking at `today − 13`; 1 writing at `today − 14`; 1 writing with NULL `created_at`.
    - Expected: `total == 6`, `this_week == 2`, `last_week == 2`, `delta == 0`.
  - `test_tech_average_and_delta`: scores 60 and 70 created more than 7 days ago, and 90 created today. Expected: `average == 73.3`, `delta == 73.3 − 65.0 == 8.3`, `count == 3`.
  - `test_english_band_uses_last_five`: 6 submissions mixing Writing and Speaking. The oldest is band 9.0 and is excluded; the newest 5 are 6.0, 6.5, 6.5, 7.0, 6.0 (mean 6.4). Expected: `band == 6.5`, `percent == 72`, `sample_size == 5`.
  - `test_due_cards_match_the_flashcards_screen`: 2 due cards, 1 due tomorrow, and 1 belonging to another profile. Expected: `due_cards == 2`, which equals `GET /flashcards/due` `total_due`.
  - `test_streak_week_and_days`: `ActivityDay` rows for today, `today − 1` and `today − 3`; `streak_days = 2`; `last_active_date = today`. Expected: `week == [F, F, F, T, F, T, T]` and `days == 2`.
  - `test_broken_streak_shows_zero`: `streak_days = 14`, `last_active_date = today − 2`. Expected: `days == 0`.
  - `test_radar_reads_recent_reports_and_english`: 21 completed interviews. The oldest has SQL 0; the newest 20 have SQL 100. Expected: Database & SQL is 100.
  - `test_weekly_groups_by_monday_weeks`: `today = date(2026, 12, 1)`, a Tuesday.
    - Rows: an interview of 60 at Sun 2026-11-29 23:59 and one of 80 at Mon 2026-11-30 00:00; a Writing of band 6.3 on 2026-11-30, and one of band 9.0 on 2026-10-01 (outside the window).
    - Expected: `weeks[-1] == "2026-11-30"`, `weeks[0] == "2026-10-12"`, `tech[-2] == 60.0`, `tech[-1] == 80.0`, `english[-1] == 70.0`, and every other value None.
  - `test_recent_merges_three_sources_newest_first`: 3 interviews, 3 Writing and 2 Speaking submissions, with distinct times. Expected:
    - 6 items, newest first, with the right `kind`, `title`, `scale` and `score`;
    - a Writing title of `IELTS Task 2`, and the Speaking title `Speaking`;
    - an 85-character `target_role` clipped to 80 characters ending with `…`.
  - `test_only_this_profiles_completed_tech_interviews_count`: in-progress, `ENGLISH_SPEAKING`-type, and score-less completed interviews, plus a second profile's completed interview, writing and speaking rows. None of them appear in `sessions`, `tech_score`, `radar`, `weekly` or `recent`.
- [ ] **Step 2: Run the tests and confirm they fail.** Run `PYTEST tests/test_dashboard_stats.py`. Expected: the new tests FAIL (404, or an import error).
- [ ] **Step 3: Implement** the schemas, `collect_stats`, the route and the `is_due` move.
- [ ] **Step 4: Run the full suite.** Run `PYTEST`. Expected: everything passes; 10 skipped, plus the Postgres test from Task 3.
- [ ] **Step 5: Commit** with the message "Serve dashboard stats from real practice data".

### Task 6: Check against Postgres in Docker

- [ ] **Step 1: Start the stack and migrate.** From the repo root, run `docker compose up -d --build`, then `docker compose exec backend alembic upgrade head`. Expected: `alembic current` reports `0008 (head)`.
- [ ] **Step 2: Check the backfill.**
  - `select * from activity_days order by day` lists the days of the existing interviews and submissions, plus each profile's `last_active_date`.
  - `streak_days` did not decrease.
- [ ] **Step 3: Call the endpoint.** Run `curl -s localhost:8000/api/v1/dashboard/stats`. Expected: 200, and the numbers match hand-run SQL counts and averages for the existing data.
- [ ] **Step 4: Run the Postgres tests.** Set `TEST_DATABASE_URL` to the Docker DB (the host port is in `docker-compose.yml`), then run `PYTEST tests/test_dashboard_postgres.py`. Expected: PASS.
- [ ] **Step 5: Check the downgrade.** Run `alembic downgrade 0007`, then `alembic upgrade head` again. Both succeed.
