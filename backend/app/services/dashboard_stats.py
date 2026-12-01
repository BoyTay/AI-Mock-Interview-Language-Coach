"""Numbers for the Dashboard (GET /dashboard/stats): pure helpers here, queries below them."""

import re
from datetime import date, datetime, timedelta
from numbers import Real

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
            axis = CATEGORY_AXIS.get(q.get("category"))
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
