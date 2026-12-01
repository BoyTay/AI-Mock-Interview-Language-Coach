from datetime import date, datetime, timedelta

from sqlalchemy import DateTime, create_engine, literal, select

from app.core.sql import week_start

MONDAY = datetime(2026, 11, 23)
# Every weekday of one week, at the very start and the very end of the day.
WEEK = [MONDAY + timedelta(days=d) for d in range(7)] + [
    MONDAY + timedelta(days=d, hours=23, minutes=59, seconds=59) for d in range(7)
]


def week_starts(engine, moments):
    with engine.connect() as conn:
        return [conn.execute(select(week_start(literal(m, DateTime)))).scalar_one() for m in moments]


def test_week_start_returns_monday_for_every_weekday():
    engine = create_engine("sqlite://")
    assert week_starts(engine, WEEK) == [date(2026, 11, 23)] * len(WEEK)
    assert week_starts(engine, [datetime(2026, 11, 30)]) == [date(2026, 11, 30)]
