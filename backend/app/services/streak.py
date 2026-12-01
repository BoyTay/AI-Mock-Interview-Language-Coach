from datetime import date, timedelta

from sqlalchemy.orm import Session

from app.models import ActivityDay, UserProfile


def touch_streak(db: Session, profile: UserProfile, today: date) -> None:
    """Count today as active: the streak grows after a consecutive day and restarts after a gap.

    Also records today in activity_days (once). Nothing is committed: the caller's commit saves it.
    """
    if db.get(ActivityDay, (profile.id, today)) is None:
        db.add(ActivityDay(user_id=profile.id, day=today))
        db.flush()  # so a second touch in the same transaction finds the row instead of inserting it twice
    last = profile.last_active_date
    if last == today:
        return
    profile.streak_days = (profile.streak_days or 0) + 1 if last == today - timedelta(days=1) else 1
    profile.last_active_date = today
