from datetime import datetime

from pydantic import BaseModel


class SessionCounts(BaseModel):
    """Practice sessions: all time, in the last 7 days and in the 7 days before; delta = this_week - last_week."""

    total: int
    this_week: int
    last_week: int
    delta: int


class TechScore(BaseModel):
    """Mean overall score of completed tech interviews; delta against the mean as it stood a week ago."""

    average: float | None
    delta: float | None
    count: int


class EnglishBand(BaseModel):
    """Mean band of the last 5 Writing and Speaking submissions, to the nearest half band."""

    band: float | None
    percent: int | None  # band / 9 as a percentage, for the progress bar
    target: float | None  # from the profile's english_target, e.g. "IELTS 7.0"
    sample_size: int


class Streak(BaseModel):
    days: int  # 0 once a day has been missed
    week: list[bool]  # the last 7 days, oldest first, ending today


class Radar(BaseModel):
    labels: list[str]
    current: list[int | None]  # 0-100 per axis; None when the axis has no data yet
    target: int


class Weekly(BaseModel):
    weeks: list[str]  # Monday of each of the last 8 weeks, ISO date, current week last
    tech: list[float | None]  # mean interview score (0-100); None for a week without data
    english: list[float | None]  # mean Writing band scaled to 0-100


class RecentSession(BaseModel):
    kind: str  # INTERVIEW, WRITING, SPEAKING
    id: int
    title: str  # "Tech Interview", "IELTS Task 2", "Speaking", ...
    topic: str
    score: float
    scale: str  # POINTS (0-100) or BAND (0-9)
    created_at: datetime | None


class DashboardStats(BaseModel):
    sessions: SessionCounts
    tech_score: TechScore
    english_band: EnglishBand
    due_cards: int
    streak: Streak
    radar: Radar
    weekly: Weekly
    recent: list[RecentSession]
