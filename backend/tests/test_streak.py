from datetime import date, timedelta

from sqlalchemy import select

from app.models import ActivityDay, UserProfile
from app.services.streak import touch_streak

DAY = date(2026, 11, 30)


def profile(db_session) -> UserProfile:
    return db_session.scalars(select(UserProfile)).one()


def days(db_session) -> list[date]:
    return list(db_session.scalars(select(ActivityDay.day).order_by(ActivityDay.day)))


def test_touch_records_the_day_once(db_session):
    p = profile(db_session)
    touch_streak(db_session, p, DAY)
    touch_streak(db_session, p, DAY)
    db_session.commit()

    assert days(db_session) == [DAY]
    assert p.streak_days == 1


def test_touch_on_consecutive_days_records_both_and_extends(db_session):
    p = profile(db_session)
    touch_streak(db_session, p, DAY - timedelta(days=1))
    db_session.commit()
    touch_streak(db_session, p, DAY)
    db_session.commit()

    assert days(db_session) == [DAY - timedelta(days=1), DAY]
    assert p.streak_days == 2
