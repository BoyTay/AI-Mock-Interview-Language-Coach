"""Numbers for the Dashboard (GET /dashboard/stats): pure helpers here, queries below them."""

import re
from datetime import date, datetime, timedelta
from numbers import Real

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.sql import week_start
from app.models import (
    ActivityDay,
    InterviewSession,
    MistakeCard,
    SpeakingSubmission,
    UserProfile,
    WritingSubmission,
)
from app.schemas.dashboard import (
    DashboardStats,
    EnglishBand,
    Radar,
    RecentSession,
    SessionCounts,
    Streak,
    TechScore,
    Weekly,
)
from app.services.card_sources import _writing_name
from app.services.flashcard_queries import is_due
from app.services.rounding import round_half_up

RADAR_LABELS = ["Backend Architecture", "Database & SQL", "Problem Solving", "English Fluency", "Grammar/Vocab"]
RADAR_TARGET = 80
# Question category -> radar axis index (unknown categories are ignored).
CATEGORY_AXIS = {
    "JAVA": 0,
    "PYTHON": 0,
    "REACT": 0,
    "OOP": 0,
    "SYSTEM_DESIGN": 0,
    "SQL": 1,
    "BEHAVIORAL": 2,
}
FLUENCY_AXIS, GRAMMAR_AXIS = 3, 4
# English criterion -> radar axis, per submission kind; band scores (0-9) are scaled to 0-100.
ENGLISH_AXES = {
    "WRITING": {"lexical_resource": GRAMMAR_AXIS, "grammatical_range": GRAMMAR_AXIS},
    "SPEAKING": {"fluency": FLUENCY_AXIS, "vocabulary": GRAMMAR_AXIS, "grammar": GRAMMAR_AXIS},
}
BAND_MAX = 9


def _number(value) -> float | None:
    # bool is a Real too, and a hand-edited row could hold one.
    return float(value) if isinstance(value, Real) and not isinstance(value, bool) else None


def round_band(value: float) -> float:
    """Nearest half band, as IELTS reports it (6.25 -> 6.5)."""
    return round_half_up(value * 2) / 2


def band_percent(band: float) -> int:
    return int(round_half_up(band / BAND_MAX * 100))


def parse_target(text: str | None) -> float | None:
    match = re.search(r"\d+(?:\.\d+)?", text or "")
    return float(match.group()) if match else None


def clip_topic(text: str, limit: int = 80) -> str:
    return text if len(text) <= limit else text[: limit - 1] + "…"


def radar_values(reports: list[dict | None], english: list[tuple[str, dict | None]]) -> list[int | None]:
    """Mean 0-100 value per radar axis; malformed stored data is skipped, an axis without data is None."""
    axes: list[list[float]] = [[] for _ in RADAR_LABELS]
    for report in reports:
        questions = report.get("questions") if isinstance(report, dict) else None
        for q in questions if isinstance(questions, list) else []:
            if not isinstance(q, dict):
                continue
            category = q.get("category")
            axis = CATEGORY_AXIS.get(category) if isinstance(category, str) else None
            score = _number(q.get("score"))
            if axis is not None and score is not None:
                axes[axis].append(score)
            communication = _number(q.get("communication_score"))
            if communication is not None:
                axes[FLUENCY_AXIS].append(communication)
    for kind, band_scores in english:
        if not isinstance(band_scores, dict):
            continue
        for criterion, axis in ENGLISH_AXES.get(kind, {}).items():
            entry = band_scores.get(criterion)
            band = _number(entry.get("score")) if isinstance(entry, dict) else None
            if band is not None:
                axes[axis].append(band * 100 / BAND_MAX)
    return [int(round_half_up(sum(v) / len(v))) if v else None for v in axes]


def fill_weeks(rows: list[tuple[date, float]], first_monday: date, count: int = 8) -> list[float | None]:
    """Place (week Monday, average) rows into `count` weekly slots from first_monday; empty weeks are None."""
    slots: list[float | None] = [None] * count
    for week, average in rows:
        if isinstance(week, datetime):
            week = week.date()
        index = (week - first_monday).days // 7
        if 0 <= index < count and average is not None:
            slots[index] = round_half_up(float(average), 1)
    return slots


# --- queries ---

TECH_INTERVIEW = "TECH_INTERVIEW"
COMPLETED = "COMPLETED"
WEEKS = 8
RECENT_LIMIT = 6
BAND_SAMPLE = 5
RADAR_INTERVIEWS = 20
RADAR_ENGLISH = 10


def _start_of(day: date) -> datetime:
    return datetime(day.year, day.month, day.day)


def _scored_interviews(profile: UserProfile):
    """Where-clauses for a session that counts: a completed tech interview of this profile with a score."""
    return (
        InterviewSession.user_id == profile.id,
        InterviewSession.session_type == TECH_INTERVIEW,
        InterviewSession.status == COMPLETED,
        InterviewSession.overall_score.is_not(None),
    )


def _count(db: Session, model, where, since: datetime | None = None, before: datetime | None = None) -> int:
    clauses = list(where)
    if since is not None:
        clauses.append(model.created_at >= since)
    if before is not None:
        clauses.append(model.created_at < before)
    return db.scalar(select(func.count()).select_from(model).where(*clauses)) or 0


def _sources(profile: UserProfile) -> list[tuple]:
    return [
        (InterviewSession, _scored_interviews(profile)),
        (WritingSubmission, (WritingSubmission.user_id == profile.id,)),
        (SpeakingSubmission, (SpeakingSubmission.user_id == profile.id,)),
    ]


def _session_counts(db: Session, profile: UserProfile, today: date) -> SessionCounts:
    this_start = _start_of(today - timedelta(days=6))
    last_start = _start_of(today - timedelta(days=13))
    tomorrow = _start_of(today + timedelta(days=1))
    sources = _sources(profile)
    total = sum(_count(db, model, where) for model, where in sources)
    this_week = sum(_count(db, model, where, this_start, tomorrow) for model, where in sources)
    last_week = sum(_count(db, model, where, last_start, this_start) for model, where in sources)
    return SessionCounts(total=total, this_week=this_week, last_week=last_week, delta=this_week - last_week)


def _tech_score(db: Session, profile: UserProfile, today: date) -> TechScore:
    where = _scored_interviews(profile)
    average, count = db.execute(
        select(func.avg(InterviewSession.overall_score), func.count()).where(*where)
    ).one()
    before = db.scalar(
        select(func.avg(InterviewSession.overall_score)).where(
            *where, InterviewSession.created_at < _start_of(today - timedelta(days=6))
        )
    )
    if average is None:
        return TechScore(average=None, delta=None, count=0)
    delta = None if before is None else round_half_up(float(average) - float(before), 1)
    return TechScore(average=round_half_up(float(average), 1), delta=delta, count=count)


def _latest_english(db: Session, profile: UserProfile, limit: int) -> list[tuple[str, float, dict | None]]:
    """The newest Writing and Speaking submissions together: (kind, overall band, band_scores), newest first."""
    rows = []
    for kind, model in (("WRITING", WritingSubmission), ("SPEAKING", SpeakingSubmission)):
        found = db.execute(
            select(model.created_at, model.id, model.overall_band, model.band_scores)
            .where(model.user_id == profile.id)
            .order_by(model.created_at.desc(), model.id.desc())
            .limit(limit)
        ).all()
        rows += [(created or datetime.min, kind, band, scores) for created, _, band, scores in found]
    rows.sort(key=lambda r: r[0], reverse=True)
    return [(kind, band, scores) for _, kind, band, scores in rows[:limit]]


def _english_band(db: Session, profile: UserProfile) -> EnglishBand:
    target = parse_target(profile.english_target)
    bands = [float(band) for _, band, _ in _latest_english(db, profile, BAND_SAMPLE) if band is not None]
    if not bands:
        return EnglishBand(band=None, percent=None, target=target, sample_size=0)
    band = round_band(sum(bands) / len(bands))
    return EnglishBand(band=band, percent=band_percent(band), target=target, sample_size=len(bands))


def _due_cards(db: Session, profile: UserProfile, today: date) -> int:
    return _count(db, MistakeCard, (MistakeCard.user_id == profile.id, is_due(today)))


def _streak(db: Session, profile: UserProfile, today: date) -> Streak:
    first = today - timedelta(days=6)
    active = set(
        db.scalars(select(ActivityDay.day).where(ActivityDay.user_id == profile.id, ActivityDay.day >= first, ActivityDay.day <= today))
    )
    alive = profile.last_active_date in (today, today - timedelta(days=1))
    return Streak(
        days=(profile.streak_days or 0) if alive else 0,
        week=[first + timedelta(days=n) in active for n in range(7)],
    )


def _radar(db: Session, profile: UserProfile) -> Radar:
    reports = db.scalars(
        select(InterviewSession.feedback_summary)
        .where(*_scored_interviews(profile))
        .order_by(InterviewSession.created_at.desc(), InterviewSession.id.desc())
        .limit(RADAR_INTERVIEWS)
    ).all()
    english = [(kind, scores) for kind, _, scores in _latest_english(db, profile, RADAR_ENGLISH)]
    return Radar(labels=RADAR_LABELS, current=radar_values(list(reports), english), target=RADAR_TARGET)


def _weekly(db: Session, profile: UserProfile, today: date) -> Weekly:
    first_monday = today - timedelta(days=today.weekday() + 7 * (WEEKS - 1))
    since = _start_of(first_monday)

    def by_week(model, value, where):
        week = week_start(model.created_at)
        return db.execute(
            select(week, func.avg(value)).where(*where, model.created_at >= since).group_by(week)
        ).all()

    tech = by_week(InterviewSession, InterviewSession.overall_score, _scored_interviews(profile))
    writing = by_week(WritingSubmission, WritingSubmission.overall_band, (WritingSubmission.user_id == profile.id,))
    return Weekly(
        weeks=[(first_monday + timedelta(weeks=n)).isoformat() for n in range(WEEKS)],
        # AVG is NULL for a week whose values are all NULL (hand-edited rows); fill_weeks leaves it empty.
        tech=fill_weeks([(w, None if avg is None else float(avg)) for w, avg in tech], first_monday, WEEKS),
        english=fill_weeks(
            [(w, None if avg is None else float(avg) * 100 / BAND_MAX) for w, avg in writing], first_monday, WEEKS
        ),
    )


def _recent(db: Session, profile: UserProfile) -> list[RecentSession]:
    def newest(model, where):
        return db.scalars(
            select(model).where(*where).order_by(model.created_at.desc(), model.id.desc()).limit(RECENT_LIMIT)
        ).all()

    items = [
        RecentSession(
            kind="INTERVIEW", id=s.id, title="Tech Interview", topic=clip_topic(s.target_role or ""),
            score=float(s.overall_score), scale="POINTS", created_at=s.created_at,
        )
        for s in newest(InterviewSession, _scored_interviews(profile))
    ]
    items += [
        RecentSession(
            kind="WRITING", id=w.id, title=_writing_name(w.task_type), topic=clip_topic(w.prompt_topic or ""),
            score=float(w.overall_band), scale="BAND", created_at=w.created_at,
        )
        for w in newest(WritingSubmission, (WritingSubmission.user_id == profile.id, WritingSubmission.overall_band.is_not(None)))
    ]
    items += [
        RecentSession(
            kind="SPEAKING", id=s.id, title="Speaking", topic=clip_topic(s.prompt_text or ""),
            score=float(s.overall_band), scale="BAND", created_at=s.created_at,
        )
        for s in newest(SpeakingSubmission, (SpeakingSubmission.user_id == profile.id,))
    ]
    items.sort(key=lambda r: (r.created_at or datetime.min, r.id), reverse=True)
    return items[:RECENT_LIMIT]


def collect_stats(db: Session, profile: UserProfile, today: date) -> DashboardStats:
    return DashboardStats(
        sessions=_session_counts(db, profile, today),
        tech_score=_tech_score(db, profile, today),
        english_band=_english_band(db, profile),
        due_cards=_due_cards(db, profile, today),
        streak=_streak(db, profile, today),
        radar=_radar(db, profile),
        weekly=_weekly(db, profile, today),
        recent=_recent(db, profile),
    )
