# Flashcards review screen on the real API (issue #33)

**Intent:** the Flashcards screen (`frontend/src/pages/Flashcards.jsx`) still runs on mock data: 15 fixed cards, starting at card 4, and rating buttons with fixed hints (`<10m / 1d / 3d / 7d`). The API from #31 and #32 is ready. This change makes the screen review the user's real due cards, send each rating to the server so SM-2 schedules it, show the real interval on each button, and add keyboard shortcuts, a completion screen and a "nothing due" screen. Reference: `design/Flashcards.dc.html`.

## Goals

1. Load the due cards from `GET /flashcards/due` (default limit 20). Show "Card x of N due today", where N is the number of cards in this batch.
2. Each rating button shows the interval the server computed for this card (`next_intervals`), not a fixed value.
3. The first rating of a card sends `PATCH /flashcards/{id}/review` with `q` (Again 0, Hard 1, Good 3, Easy 5). A card rated Again goes to the end of the queue for this session.
4. Shortcuts: Space flips the card, keys 1 to 4 rate it.
5. A completion screen, and a screen for when no cards are due.

## Non-goals

- Editing, deleting or browsing all cards (the API has this, but it is not part of #33).
- Dashboard stats and the streak display (#34).
- Changing the API or the SM-2 rules.

## Anti-goals

- Losing a rating without telling the user (a failed request that the screen treats as saved).
- Sending a second rating for the same card on the same day. The server only counts the first one and answers 409 to the rest.
- Copy that is no longer true: "Cards you rated Again will return in under 10 minutes" (under SM-2, Again means tomorrow).

## Approaches (decided with the user)

**Counter when an Again card comes back: A, chosen.** N stays the number of due cards in the batch. Progress only moves when a card is cleared (rated Hard, Good or Easy). A card shown again carries a small "Review again" marker. Rejected: B, add 1 to N on every Again (the bar always moves, but the total keeps jumping).

**Sending a rating: 1, chosen.** Wait for the server, then move to the next card. While the request is in flight, all four buttons are locked. If it fails, the card stays on screen with an error message, and the user can rate again. Rejected: 2, move on at once and send in the background (it feels faster, but a failed send needs a retry queue and an "unsaved" notice, which is a lot of state for a rare case on a local app).

**Data loading:** the same `useEffect` and `useState` pattern the other pages use (for example `InterviewReport.jsx`). No new library.

## Design

### Session queue (`useReviewSession`, rewritten)

- State: the batch of cards from the server, a queue of entries `{ card, repeat: boolean }`, how many cards were cleared, the id of the card being sent, and an error message.
- **First rating of a card** (`repeat: false`): `PATCH /review`. On 200, the entry leaves the front of the queue. If the rating was Again, the entry goes back at the end with `repeat: true`. Otherwise it counts as cleared.
- **Rating a repeated card** (`repeat: true`): nothing is sent. Again puts it at the end of the queue again; Hard, Good or Easy clears it.
- **409 `CARD_NOT_DUE`** on a first rating (already rated in another tab, or a double click): treat it as saved and move on as if the request had succeeded.
- **404** (card deleted meanwhile): drop the card and count it as cleared.
- **Any other failure:** keep the card flipped, show the message under the buttons, and unlock the buttons.
- "Card x of N": x = cleared + 1, N = batch size. The progress bar is cleared / N. A repeated card shows the same x, since nothing was cleared.

### Rating buttons

- The hint is the server's `next_intervals[again|hard|good|easy]` in days, formatted as `Nd` below 30 days, `Nmo` (rounded to months of 30 days) below 365, and `Ny` after that (one decimal place, `1.5y`; `2y` with no `.0`).
- **On a repeated card:** the card was already scheduled for tomorrow by its first rating, so the buttons show no interval. The prompt reads "Practice round: already scheduled for tomorrow".
- Below the buttons, a small hint: "Space to flip · 1–4 to rate".

### Shortcuts

- A `keydown` listener on the window, active while a card is on screen.
- Space flips the card (with `preventDefault`, so the page does not scroll). Keys 1, 2, 3 and 4 rate Again, Hard, Good and Easy, but only once the card is flipped and no request is in flight.
- The listener ignores the key when Ctrl, Alt or Meta is held, when it is auto-repeat, or when focus is in an input, textarea, select or editable element.
- Space is also ignored while focus is on a button, because the browser already turns Space into a click there. Otherwise the card would flip twice. Keys 1 to 4 still work while focus is on a button.

### Card faces

The label and the text on each face depend on `source_type`:

| `source_type` | Tag (tone) | Front caption | Back caption |
|---|---|---|---|
| `GRAMMAR_ERROR` | Grammar Mistake (r) | Find and fix the mistake | Correction |
| `VOCABULARY` | Vocabulary Upgrade (s) | Upgrade the phrase | Upgrade |
| `TECH_CONCEPT` | Tech Concept (i) | Technical question | Answer |
| anything else | Flashcard (i) | Question | Answer |

- The top-right corner of the front face shows `source_label`. It is left empty when `source_label` is null.
- The back face shows `back_content` with line breaks kept (vocabulary cards have one C1 line and one C2 line), then `explanation` if there is one.
- **Long text** (a side can be up to 1000 characters): the text gets smaller as it gets longer, and the text area scrolls inside the card, so the card keeps its 360 px height and the flip still works. *Claude's call:* the exact length thresholds are left to the builder.

### Screen states

- **Loading:** a spinner and "Loading your cards…".
- **Load error:** the message, with a Retry button.
- **Nothing due** (the batch is empty): a heading "No cards due today", the line "Cards you save from interview reports and Writing or Speaking feedback show up here when they're due.", and a "Back to Dashboard" link. *Claude's call:* the design has no such screen, so it reuses the look of the completion card.
- **Complete:** "Session complete" and "You reviewed all N cards due today." If any card was rated Again on its first rating, add the line "K cards you rated Again are due again tomorrow." (with the singular for one card).
  - If more cards were due than the batch held (`total_due` minus N, as counted at load time, is above 0): a button "Review next batch (M due)" that reloads `/due`.
  - Otherwise: a "Back to Dashboard" link.
  - "Restart session" goes away, because once the batch is done there is nothing due left to restart.
- Focus handling stays as it is today: after a rating, focus moves to the card; at the end, it moves to the completion heading.

### Files

- `api/flashcards.js`: add `fetchDueFlashcards(limit)` and `reviewFlashcard(id, q)`.
- New `utils/flashcardView.js` (name is the builder's call): the source-type table and the interval formatter.
- Rewrite `hooks/useReviewSession.js`. Update `pages/Flashcards.jsx`, `RatingButtons.jsx`, `FlipCard.jsx` and `SessionComplete.jsx`. Add a small component for the "nothing due" screen.
- Delete `mocks/flashcards.js` once nothing imports it.
- Tests: rewrite `flashcards.test.jsx` and `useReviewSession.test.js` with the API mocked, covering the queue, the error branches, the shortcuts and the screen states. Add API tests to `api/flashcards.test.js`.

## Left to the builder

The thresholds for shrinking long text, the name of the new utils file, the copy of error messages (following `describeInterviewError`'s tone), and how the hook is split internally.
