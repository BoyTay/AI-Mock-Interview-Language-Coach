import hashlib
import re
import time
from dataclasses import dataclass

from google.genai import types
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.ai_errors import AiBusy
from app.models.question_bank import EMBEDDING_DIM, QuestionBank


def content_hash(question_text: str) -> str:
    """Idempotency key for a question: SHA-256 of its whitespace-normalised text."""
    normalised = re.sub(r"\s+", " ", question_text).strip()
    return hashlib.sha256(normalised.encode("utf-8")).hexdigest()


def embed_with_backoff(embed, texts, *, max_retries=5, base_delay=2.0, sleep=time.sleep):
    """Call `embed(texts)`, waiting and retrying while the API is busy (per-minute limit).

    Waits the server's own `retry_after`, else `base_delay * 2**attempt` seconds. A used-up daily quota
    (AiQuotaExhausted) is not waited out: it ends the run, and the batches already committed stay.
    """
    for attempt in range(max_retries + 1):
        try:
            return embed(texts)
        except AiBusy as exc:
            if attempt == max_retries:
                raise
            sleep(exc.retry_after or base_delay * 2**attempt)


@dataclass
class SeedResult:
    inserted: int
    skipped: int


def seed(
    session: Session,
    questions: list[dict],
    embed,
    *,
    batch_size: int = 50,
    max_retries: int = 5,
    base_delay: float = 2.0,
    sleep=time.sleep,
) -> SeedResult:
    """Insert the questions that are not in question_bank yet, embedding only those.

    Rows are matched by content_hash, so running this again adds nothing. Each batch is
    committed on its own: a failure part-way keeps the finished batches.
    """
    by_hash = {content_hash(q["question_text"]): q for q in questions}
    existing = set(session.scalars(select(QuestionBank.content_hash).where(QuestionBank.content_hash.in_(by_hash))))
    pending = [(h, q) for h, q in by_hash.items() if h not in existing]

    for start in range(0, len(pending), batch_size):
        batch = pending[start : start + batch_size]
        vectors = embed_with_backoff(
            embed,
            [q["question_text"] for _, q in batch],
            max_retries=max_retries,
            base_delay=base_delay,
            sleep=sleep,
        )
        if len(vectors) != len(batch) or any(len(v) != EMBEDDING_DIM for v in vectors):
            raise ValueError(f"expected {len(batch)} embeddings of {EMBEDDING_DIM} dimensions")
        session.add_all(
            QuestionBank(
                category=q["category"],
                difficulty=q["difficulty"],
                question_text=q["question_text"],
                reference_answer=q["reference_answer"],
                embedding=vector,
                content_hash=h,
            )
            for (h, q), vector in zip(batch, vectors)
        )
        session.commit()

    return SeedResult(inserted=len(pending), skipped=len(by_hash) - len(pending))


def category_counts(session: Session) -> dict[str, int]:
    rows = session.execute(
        select(QuestionBank.category, func.count()).group_by(QuestionBank.category).order_by(QuestionBank.category)
    )
    return dict(rows.all())


class GeminiEmbedder:
    """Embeds texts sized to the question_bank.embedding column, through the Gemini gateway.

    Stored questions are RETRIEVAL_DOCUMENTs (operation embed_seed); a search text is a RETRIEVAL_QUERY (embed_query).
    """

    def __init__(self, gateway, model: str, task_type: str = "RETRIEVAL_DOCUMENT", operation: str = "embed_seed"):
        self.gateway = gateway
        self.model = model
        self.task_type = task_type
        self.operation = operation

    def __call__(self, texts: list[str]) -> list[list[float]]:
        config = types.EmbedContentConfig(task_type=self.task_type, output_dimensionality=EMBEDDING_DIM)
        response = self.gateway.embed(operation=self.operation, model=self.model, contents=texts, config=config)
        return [list(e.values) for e in response.embeddings]
