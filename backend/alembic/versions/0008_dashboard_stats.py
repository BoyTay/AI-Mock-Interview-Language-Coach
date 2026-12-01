"""dashboard_stats

activity_days records each day the user practised, so the dashboard can show which of the last 7 days
were active. It is backfilled from finished tech interviews, Writing and Speaking submissions and each
profile's last_active_date (past flashcard reviews were never logged). last_active_date and streak_days are
then brought in line with those days; a streak still running is never shortened. Finished interviews did not
count toward the streak before this change (see repaired_streak).

Also adds (user_id, created_at) indexes for the dashboard queries. IF NOT EXISTS / ON CONFLICT keep this
safe on a database built from an init_db.sql that already has them.
"""
from datetime import date, timedelta

import sqlalchemy as sa
from alembic import context, op

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None

INDEXES = (
    ("ix_interview_sessions_user_created", "interview_sessions"),
    ("ix_writing_submissions_user_created", "writing_submissions"),
    ("ix_speaking_submissions_user_created", "speaking_submissions"),
)

BACKFILL = (
    """SELECT DISTINCT user_id, CAST(created_at AS DATE) FROM interview_sessions
       WHERE session_type = 'TECH_INTERVIEW' AND status = 'COMPLETED' AND overall_score IS NOT NULL
         AND user_id IS NOT NULL AND created_at IS NOT NULL""",
    "SELECT DISTINCT user_id, CAST(created_at AS DATE) FROM writing_submissions"
    " WHERE user_id IS NOT NULL AND created_at IS NOT NULL",
    "SELECT DISTINCT user_id, CAST(created_at AS DATE) FROM speaking_submissions"
    " WHERE user_id IS NOT NULL AND created_at IS NOT NULL",
    "SELECT id, last_active_date FROM user_profiles WHERE last_active_date IS NOT NULL",
)


def streak_run(days: set[date], last: date) -> int:
    """How many consecutive days in `days` end on `last` (0 when `last` itself is missing)."""
    run, day = 0, last
    while day in days:
        run += 1
        day -= timedelta(days=1)
    return run


def repaired_streak(days: set[date], last_active: date, stored: int) -> tuple[date, int]:
    """(last_active_date, streak_days) once backfilled interview days are counted; a running streak never shrinks.

    Interview days after last_active (they never touched the streak) move the last active day forward. If
    they join on without a gap, they extend the stored streak, which may include review-only days that are
    not in `days`; after a gap the stored streak was already broken, so the backfilled run is all that counts.
    """
    last = max(days | {last_active})
    run = streak_run(days, last)
    if last == last_active:
        return last, max(stored, run)
    reaches_back = last - timedelta(days=run - 1) <= last_active
    return last, max(run, stored + (last - last_active).days) if reaches_back else run


def upgrade() -> None:
    op.execute(
        """CREATE TABLE IF NOT EXISTS activity_days (
               user_id INT NOT NULL REFERENCES user_profiles(id) ON DELETE CASCADE,
               day DATE NOT NULL,
               PRIMARY KEY (user_id, day)
           )"""
    )
    for name, table in INDEXES:
        op.execute(f"CREATE INDEX IF NOT EXISTS {name} ON {table} (user_id, created_at)")
    for query in BACKFILL:
        op.execute(f"INSERT INTO activity_days (user_id, day) {query} ON CONFLICT DO NOTHING")

    if context.is_offline_mode():
        return  # the streak repair reads rows, which an offline SQL script cannot do
    bind = op.get_bind()
    profiles = bind.execute(sa.text("SELECT id, last_active_date, streak_days FROM user_profiles WHERE last_active_date IS NOT NULL"))
    for profile_id, last_active, stored in profiles.all():
        days = set(bind.execute(sa.text("SELECT day FROM activity_days WHERE user_id = :id"), {"id": profile_id}).scalars())
        last, streak = repaired_streak(days, last_active, stored or 0)
        bind.execute(
            sa.text("UPDATE user_profiles SET last_active_date = :last, streak_days = :streak WHERE id = :id"),
            {"last": last, "streak": streak, "id": profile_id},
        )


def downgrade() -> None:
    for name, _ in reversed(INDEXES):
        op.execute(f"DROP INDEX IF EXISTS {name}")
    op.execute("DROP TABLE IF EXISTS activity_days")
