from datetime import date

from sqlalchemy import Date, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class ActivityDay(Base):
    """A day the user practised (interview, Writing, Speaking or a flashcard review); feeds the streak bars."""

    __tablename__ = "activity_days"

    user_id: Mapped[int] = mapped_column(ForeignKey("user_profiles.id", ondelete="CASCADE"), primary_key=True)
    day: Mapped[date] = mapped_column(Date, primary_key=True)
