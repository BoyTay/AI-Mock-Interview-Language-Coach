"""Where a flashcard was saved from, and the label shown for it ("IELTS Task 2 · Oct 18")."""

from datetime import datetime
from enum import Enum

SEPARATOR = " · "
# A fixed list, not strftime("%b"): the month must be English whatever the server locale is.
MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")
WRITING_LABELS = {"IELTS_TASK2": "IELTS Task 2", "TECH_STANDUP": "Tech Standup"}


class SourceKind(str, Enum):
    INTERVIEW = "INTERVIEW"
    WRITING = "WRITING"
    SPEAKING = "SPEAKING"


def _writing_name(task_type: str | None) -> str:
    if task_type in WRITING_LABELS:
        return WRITING_LABELS[task_type]
    return (task_type or "Writing").replace("_", " ").title()


def build_label(
    kind: SourceKind, created_at: datetime | None, *, task_type: str | None = None, question: int | None = None
) -> str:
    if kind is SourceKind.WRITING:
        parts = [_writing_name(task_type)]
    elif kind is SourceKind.SPEAKING:
        parts = ["Speaking"]
    else:
        parts = ["Mock Interview"]
    if created_at is not None:  # NULL only on hand-edited rows: keep the rest of the label
        parts.append(f"{MONTHS[created_at.month - 1]} {created_at.day}")
    if kind is SourceKind.INTERVIEW and question is not None:
        parts.append(f"Q{question}")
    return SEPARATOR.join(parts)
