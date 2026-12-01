import importlib.util
from datetime import date, timedelta
from pathlib import Path

MIGRATION = Path(__file__).resolve().parents[1] / "alembic" / "versions" / "0008_dashboard_stats.py"


def load():
    spec = importlib.util.spec_from_file_location("migration_0008", MIGRATION)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


D0 = date(2026, 11, 30)


def back(n: int) -> date:
    return D0 - timedelta(days=n)


def test_streak_run_counts_back_from_the_last_day():
    assert load().streak_run({D0, back(1), back(2), back(4)}, D0) == 3


def test_streak_run_is_zero_when_last_day_missing():
    assert load().streak_run({back(1), back(2)}, D0) == 0


def test_streak_run_single_day():
    assert load().streak_run({D0}, D0) == 1


def test_migration_links_to_0007():
    module = load()
    assert (module.revision, module.down_revision) == ("0008", "0007")


def test_repair_keeps_the_stored_streak_when_nothing_came_after():
    assert load().repaired_streak({D0, back(1)}, D0, 9) == (D0, 9)


def test_repair_grows_a_short_stored_streak_to_the_backfilled_run():
    assert load().repaired_streak({D0, back(1), back(2)}, D0, 1) == (D0, 3)


def test_repair_extends_the_streak_with_later_interview_days():
    # Last Writing/review on D0-2 with a 5-day streak; interviews finished on D0-1 and D0.
    assert load().repaired_streak({back(2), back(1), D0}, back(2), 5) == (D0, 7)


def test_repair_restarts_after_a_gap_before_later_interview_days():
    # Last Writing/review on D0-5; interviews only on D0-1 and D0: the old streak was broken.
    assert load().repaired_streak({back(5), back(1), D0}, back(5), 4) == (D0, 2)
