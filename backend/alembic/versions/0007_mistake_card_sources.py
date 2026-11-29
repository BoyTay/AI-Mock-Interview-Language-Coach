"""mistake_card_sources

Where a flashcard was saved from: the kind and id of the interview session, writing submission or
speaking submission (no foreign key, since it points at one of three tables), the question number
for an interview, and the label built when the card was created ("IELTS Task 2 · Oct 18").
IF NOT EXISTS keeps this safe on a database whose init_db.sql already has the columns.
"""
from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None

COLUMNS = (
    ("source_kind", "VARCHAR(20)"),
    ("source_id", "INT"),
    ("source_question", "INT"),
    ("source_label", "VARCHAR(100)"),
)


def upgrade() -> None:
    for name, sql_type in COLUMNS:
        op.execute(f"ALTER TABLE mistake_cards ADD COLUMN IF NOT EXISTS {name} {sql_type}")


def downgrade() -> None:
    for name, _ in reversed(COLUMNS):
        op.execute(f"ALTER TABLE mistake_cards DROP COLUMN IF EXISTS {name}")
