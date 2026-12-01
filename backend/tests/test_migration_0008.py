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
