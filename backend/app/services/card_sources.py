"""Where a flashcard was saved from, and the label shown for it ("IELTS Task 2 · Oct 18")."""

from datetime import datetime
from enum import Enum
from typing import TYPE_CHECKING

from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.models import InterviewSession, SpeakingSubmission, WritingSubmission

if TYPE_CHECKING:
    from app.schemas.flashcards import CardSourceIn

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


_SOURCE_TABLES = {
    SourceKind.INTERVIEW: InterviewSession,
    SourceKind.WRITING: WritingSubmission,
    SourceKind.SPEAKING: SpeakingSubmission,
}


def resolve_source_label(db: Session, profile_id: int, source: "CardSourceIn") -> str:
    """Check the source belongs to this profile and build its label; 422 SOURCE_NOT_FOUND otherwise."""
    row = db.get(_SOURCE_TABLES[source.kind], source.id)
    if row is None or row.user_id != profile_id:
        raise AppError(422, "SOURCE_NOT_FOUND", "The session or submission for this card was not found.")
    task_type = row.task_type if source.kind is SourceKind.WRITING else None
    return build_label(source.kind, row.created_at, task_type=task_type, question=source.question)
