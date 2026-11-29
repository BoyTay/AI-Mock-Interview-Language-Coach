# Flashcard Sources Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cards remember where they were saved from and carry a label like "IELTS Task 2 · Oct 18"; the interview report marks the questions the AI suggested as cards (issue #32).

**Architecture:** A pure label builder plus a source resolver in `app/services/card_sources.py`; `POST /flashcards` takes an optional `source`, validates it against the default profile's rows and stores the reference and label in four new nullable columns. The frontend components that save cards add `source`; the report shows the AI suggestion.

**Tech Stack:** FastAPI, SQLAlchemy 2, Alembic, Pydantic 2, pytest; React 18, Vitest, Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-29-card-sources-design.md`

## Global Constraints

- New columns on `mistake_cards`, all nullable: `source_kind VARCHAR(20)`, `source_id INT`, `source_question INT`, `source_label VARCHAR(100)`. No foreign key.
- `kind` values exactly `INTERVIEW`, `WRITING`, `SPEAKING`.
- Error: 422 `SOURCE_NOT_FOUND` "The session or submission for this card was not found."
- Separator is ` · ` (space, U+00B7, space). Months `Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec` from a fixed tuple, day without leading zero.
- Labels: `IELTS Task 2 · Oct 18`, `Tech Standup · Nov 2`, other writing task types `_` → space then title case, `Speaking · Nov 20`, `Mock Interview · Nov 27 · Q3`. NULL `created_at` drops the date part.
- Suggestion copy in the report: `AI suggests a card`.
- Backend tests (from `backend/`): `/c/Users/Admin/AppData/Local/Temp/claude/599bdacca99f21d2/114b0c47-ed52-41f3-9e46-79ca6b1b8ec2/scratchpad/venv/Scripts/python.exe -m pytest`. Baseline on main: 571 passed, 10 skipped.
- Frontend tests (from `frontend/`): `npm test`. Record the baseline at Task 3 start; `ModeSwitch.test.jsx` "clicking English Coach navigates" was already failing on main for environment reasons.
- Docker is not running: the migration is checked with Alembic offline mode (`alembic upgrade 0006:0007 --sql`), not against Postgres.

## Review Focus

1. **Another profile's session or submission as `source`:** 422, nothing saved. Test `test_source_of_another_profile_is_rejected` (Task 2).
2. **`question` missing for INTERVIEW, or sent for WRITING/SPEAKING:** 422, nothing saved. Test `test_source_question_rules` (Task 2).
3. **Saving the same card again from a different source** keeps the first source and label. Test `test_duplicate_keeps_the_first_source` (Task 2).
4. **Source rows with NULL `created_at`** (hand-edited) still give a label, just without the date. Test `test_label_without_a_date` (Task 1).
5. **The Writing and Speaking saves after this change still send the same card fields** plus `source`, and an old card without a source still lists with `source_label: null`. Tests `test_card_without_source_has_null_label` (Task 2) and the updated frontend save tests (Task 3).

---

### Task 1: Label builder

**Files:**
- Create: `backend/app/services/card_sources.py`
- Test: `backend/tests/test_card_sources.py`

**Interfaces:**
- Produces:
  - `class SourceKind(str, Enum): INTERVIEW = "INTERVIEW"; WRITING = "WRITING"; SPEAKING = "SPEAKING"`
  - `build_label(kind: SourceKind, created_at: datetime | None, *, task_type: str | None = None, question: int | None = None) -> str`

- [ ] **Step 1: Write the failing tests**

```python
@pytest.mark.parametrize("kind,kwargs,expected", [
    (SourceKind.WRITING, {"task_type": "IELTS_TASK2"}, "IELTS Task 2 · Oct 18"),
    (SourceKind.WRITING, {"task_type": "TECH_STANDUP"}, "Tech Standup · Oct 18"),
    (SourceKind.WRITING, {"task_type": "TECH_DOCUMENTATION"}, "Tech Documentation · Oct 18"),
    (SourceKind.SPEAKING, {}, "Speaking · Oct 18"),
    (SourceKind.INTERVIEW, {"question": 3}, "Mock Interview · Oct 18 · Q3"),
])
def test_labels(kind, kwargs, expected):   # created_at = datetime(2026, 10, 18, 23, 59)

def test_day_has_no_leading_zero():        # datetime(2026, 11, 2) -> "Speaking · Nov 2"
def test_every_month_is_english():          # day 1 of each month -> "Jan 1" ... "Dec 1", independent of locale
def test_label_without_a_date():            # created_at None -> "Speaking", "Mock Interview · Q3", "IELTS Task 2"
```

- [ ] **Step 2: Run** `pytest tests/test_card_sources.py -q`. Expected: FAIL (`ModuleNotFoundError`).
- [ ] **Step 3: Implement** the Produces list. Known writing labels in a dict `{"IELTS_TASK2": "IELTS Task 2", "TECH_STANDUP": "Tech Standup"}`, fallback `task_type.replace("_", " ").title()`.
- [ ] **Step 4: Run** `pytest tests/test_card_sources.py -q`. Expected: all PASS.
- [ ] **Step 5: Commit** `git commit -m "Build flashcard source labels"`.

### Task 2: Store the source when a card is created

**Files:**
- Create: `backend/alembic/versions/0007_mistake_card_sources.py`
- Modify: `scripts/init_db.sql` (same four columns in `CREATE TABLE mistake_cards`)
- Modify: `backend/app/models/mistake_card.py`, `backend/app/schemas/flashcards.py`, `backend/app/services/card_sources.py`, `backend/app/api/routes_flashcards.py`
- Test: `backend/tests/test_flashcards_api.py`

**Interfaces:**
- Consumes: `SourceKind`, `build_label` (Task 1); `to_card_out`, `add_card`, `other_profile`, `default_profile` test helpers (existing).
- Produces:
  - `MistakeCard.source_kind: str | None`, `source_id: int | None`, `source_question: int | None`, `source_label: str | None`.
  - `class CardSourceIn(BaseModel): kind: SourceKind; id: int = Field(ge=1); question: int | None = Field(None, ge=1, le=50)` with a `model_validator(mode="after")`: `question` required for `INTERVIEW`, must be `None` otherwise.
  - `FlashcardCreate.source: CardSourceIn | None = None`; `FlashcardOut.source_label: str | None`.
  - `resolve_source_label(db: Session, profile_id: int, source: CardSourceIn) -> str` in `card_sources.py`: loads `InterviewSession` / `WritingSubmission` / `SpeakingSubmission` by id, raises `AppError(422, "SOURCE_NOT_FOUND", ...)` if missing or `user_id != profile_id`, returns `build_label(...)`.
  - Migration `0007` (`down_revision = "0006"`): `ADD COLUMN IF NOT EXISTS` for each column; downgrade `DROP COLUMN IF EXISTS`.

- [ ] **Step 1: Write the failing tests.** Fixtures insert a `WritingSubmission` (`task_type="IELTS_TASK2"`), a `SpeakingSubmission` and an `InterviewSession` for the default profile with `created_at=datetime(2026, 10, 18, 9, 0)`; fill required columns with minimal values.

```python
def test_card_from_writing_gets_its_label(...)     # source {"kind": "WRITING", "id": w.id}
    # 201, source_label "IELTS Task 2 · Oct 18"; row source_kind "WRITING", source_id w.id, source_question None
def test_card_from_speaking_gets_its_label(...)    # "Speaking · Oct 18"
def test_card_from_interview_gets_its_label(...)   # {"kind": "INTERVIEW", "id": s.id, "question": 3} -> "Mock Interview · Oct 18 · Q3", source_question 3
@pytest.mark.parametrize("kind", ["WRITING", "SPEAKING", "INTERVIEW"])
def test_unknown_source_is_rejected(...)           # id 9999 (+question 1 for INTERVIEW) -> 422 SOURCE_NOT_FOUND, card_count 0
def test_source_of_another_profile_is_rejected(...)  # writing row of other_profile -> 422 SOURCE_NOT_FOUND, card_count 0
@pytest.mark.parametrize("source", [
    {"kind": "INTERVIEW", "id": 1}, {"kind": "WRITING", "id": 1, "question": 2},
    {"kind": "SPEAKING", "id": 1, "question": 1}, {"kind": "INTERVIEW", "id": 1, "question": 0},
    {"kind": "INTERVIEW", "id": 1, "question": 51}, {"kind": "QUIZ", "id": 1}, {"kind": "WRITING", "id": 0},
])
def test_source_question_rules(...)                # 422 VALIDATION_ERROR, card_count 0
def test_duplicate_keeps_the_first_source(...)     # same card from writing then speaking -> 200, same id, label still writing's
def test_card_without_source_has_null_label(...)   # POST without source -> source_label None; GET list and /due show None too
```

- [ ] **Step 2: Run** `pytest tests/test_flashcards_api.py -q`. Expected: new tests FAIL; existing PASS.
- [ ] **Step 3: Implement** the Produces list; `create_flashcard` resolves the label before the duplicate check so an invalid source is refused even for an existing card. Pass `source_label` through `to_card_out`.
- [ ] **Step 4: Run** `pytest -q` (full backend). Expected: 571 + new passed, 10 skipped.
- [ ] **Step 5: Check the migration offline.** From `backend/`: `DATABASE_URL=postgresql+psycopg://u:p@localhost/db <venv python> -m alembic upgrade 0006:0007 --sql`. Expected: four `ALTER TABLE mistake_cards ADD COLUMN IF NOT EXISTS ...` lines and the version bump to `0007`. If `env.py` cannot run offline, ledger it and rely on the model/test tables.
- [ ] **Step 6: Commit** `git commit -m "Remember where each flashcard was saved from"`.

### Task 3: Frontend sends sources and shows AI suggestions

**Files:**
- Modify: `frontend/src/components/interview/QuestionBreakdown.jsx`, `frontend/src/components/writing/FeedbackTabs.jsx`, `frontend/src/pages/WritingCoach.jsx`, `frontend/src/components/speaking/GradingPanel.jsx`
- Test: `frontend/src/pages/InterviewReport.test.jsx`, `frontend/src/components/writing/saveToFlashcards.test.jsx`, `frontend/src/components/speaking/GradingPanel.test.jsx`

**Interfaces:**
- Consumes: the `source` request shape from Task 2.
- Produces: `FeedbackTabs` gains prop `submissionId` (number); `WritingCoach` passes `grading.id`. Each save calls `createFlashcard({ ...card, source })`; when the id is missing (`submissionId == null`) the card is sent without `source`.

- [ ] **Step 1: Record the frontend baseline** with `npm test` (from `frontend/`).
- [ ] **Step 2: Update and add the failing tests**
  - `InterviewReport.test.jsx`: both existing save assertions expect `source: { kind: 'INTERVIEW', id: 7, question: <that question's number> }`. New `test('a question with an AI card says the AI suggests it and shows front and back')`: the open question's panel contains `AI suggests a card`, `Cost of an index?` and `Slower writes.`. New `test('a question without an AI card shows no suggestion')`.
  - `saveToFlashcards.test.jsx`: render with `submissionId={42}`; the existing `toHaveBeenCalledWith` blocks gain `source: { kind: 'WRITING', id: 42 }`. New test: rendered without `submissionId` the payload has no `source` key.
  - `GradingPanel.test.jsx`: line 179 expects `{ ...pronunciationCard(RESULT.marks[1]), source: { kind: 'SPEAKING', id: 's1' } }`.
- [ ] **Step 3: Run** `npm test`. Expected: the changed and new tests FAIL, the rest match the baseline.
- [ ] **Step 4: Implement.** Suggestion line in `QuestionBreakdown` sits above the save row, only when `q.mistake_card` exists, using existing tokens (indigo text, `Caption`-sized label), with front and back separated by `→`.
- [ ] **Step 5: Run** `npm test` and `npm run build`. Expected: tests back to baseline plus the new ones passing; build succeeds.
- [ ] **Step 6: Commit** `git commit -m "Send the card source from reports and coaches; show AI-suggested cards"`.
