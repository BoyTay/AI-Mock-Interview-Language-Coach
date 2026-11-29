# Flashcard sources and AI-suggested cards design (issue #32)

**Intent:** cards are already saved from the interview report (`TECH_CONCEPT`, using the AI's `extracted_mistake_card` when it proposed one), from Writing (`GRAMMAR_ERROR`, `VOCABULARY`) and from Speaking. Two parts of #32 are still missing: a card does not remember where it came from, so the Flashcards screen cannot show "IELTS Task 2 · Oct 18"; and the report does not show which questions the AI suggested as cards. This change adds both.

## Goals

- A card saved from a report, a Writing submission or a Speaking submission stores its source and a ready-to-show label.
- Every card in API responses carries `source_label` (`null` for older cards and cards saved without a source).
- In the interview report, a question whose evaluation proposed a card shows "AI suggests a card" with its front → back, next to the existing "Add to Mistake Flashcards" button.

## Non-goals

- Showing the label on the Flashcards screen (#33).
- Linking from a card back to its report or submission.
- Back-filling sources for existing cards.
- A separate "Suggested flashcards" block or "Add all" (option 2 in the conversation, not picked).

## Anti-goals

- A card saved from one user's view pointing at another profile's session or submission.
- Losing the label when the source is later deleted or expires.

## Approaches

- **A. Client sends a source reference; the server validates it, builds the label and stores both (picked).** Reads stay a single-table query and the label survives deletion of the source.
- B. Store only the reference and build the label on every read: joins three tables in every list, and the label disappears with the source.
- C. Client sends the label text: each screen formats its own label and the API stores whatever text it is given.

## Data

Migration `0007`: `mistake_cards` gains, all nullable, no foreign key (the reference points at one of three tables):

| Column | Type | Meaning |
| :-- | :-- | :-- |
| `source_kind` | `VARCHAR(20)` | `INTERVIEW`, `WRITING` or `SPEAKING` |
| `source_id` | `INT` | `interview_sessions.id`, `writing_submissions.id` or `speaking_submissions.id` |
| `source_question` | `INT` | question number in the report, `INTERVIEW` only |
| `source_label` | `VARCHAR(100)` | label built when the card is created |

## API

`POST /api/v1/flashcards` takes an optional `source`:

```json
{ "source_type": "TECH_CONCEPT", "front_content": "...", "back_content": "...",
  "source": { "kind": "INTERVIEW", "id": 12, "question": 3 } }
```

- `kind` is one of the three values; `id` a positive integer.
- `question` (1-50) is required for `INTERVIEW` and must be absent for the other two (422 otherwise).
- The source row must exist and belong to the default profile, else 422 `SOURCE_NOT_FOUND` "The session or submission for this card was not found." and nothing is saved.
- Saving a card that already exists returns it unchanged (200), keeping its first source.
- `FlashcardOut` gains `source_label: str | None`.

## Labels

Built from the source row's `created_at`, month as an English three-letter abbreviation from a fixed list (not the locale), day without a leading zero:

| Source | Label |
| :-- | :-- |
| Writing `IELTS_TASK2` | `IELTS Task 2 · Oct 18` |
| Writing `TECH_STANDUP` | `Tech Standup · Nov 2` |
| Writing, any other task type | task type with `_` as spaces, title case, then ` · <date>` |
| Speaking | `Speaking · Nov 20` |
| Interview | `Mock Interview · Nov 27 · Q3` (the date is Claude's call: "Q3" alone does not say which session) |

A source whose `created_at` is NULL drops the date part (`Speaking`, `Mock Interview · Q3`).

## Frontend

- `QuestionBreakdown` sends `source: {kind: "INTERVIEW", id: sessionId, question: q.number}`; when `q.mistake_card` is present it shows "AI suggests a card" with `front → back` above the button.
- Writing (`FeedbackTabs`) sends `{kind: "WRITING", id: grading.id}`; `WritingCoach` passes the id down.
- Speaking (`GradingPanel`) sends `{kind: "SPEAKING", id: result.id}`.
- The card builders in `utils/cards.js` and `utils/speaking.js` stay source-free; the component that saves adds `source`.

## Left to the builder

Module and helper names, the exact copy styling of the suggestion line within the existing design language, test layout.
