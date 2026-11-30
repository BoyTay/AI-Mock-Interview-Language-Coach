# Flashcards Review Screen Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The Flashcards screen reviews the user's real due cards through the API, with SM-2 intervals from the server, Again cards re-queued in the session, keyboard shortcuts, and completion and "nothing due" screens (issue #33).

**Architecture:** `useReviewSession` loads `GET /flashcards/due` itself and runs a queue of `{ card, repeat }` entries. A first rating waits for `PATCH /flashcards/{id}/review` before moving on; a repeated card's rating is never sent. Pure helpers (`utils/flashcardView.js`) map `source_type` to captions and format intervals. `useReviewShortcuts` binds Space and 1–4. The page picks one of five screens from the hook's `status`.

**Tech Stack:** React 18, React Router 6, axios, Tailwind, Vitest, Testing Library.

**Spec:** `docs/superpowers/specs/2026-11-30-flashcards-review-design.md`

## Global Constraints

- Frontend only. No backend, API or SM-2 changes.
- Batch size: `GET /flashcards/due?limit=20`. Response `{ cards: Card[], total_due: number }`. `Card` has `id, source_type, front_content, back_content, explanation|null, source_label|null, next_intervals: {again, hard, good, easy}` (days).
- Grades: `again 0, hard 1, good 3, easy 5`. Button order on screen and keys: 1 Again, 2 Hard, 3 Good, 4 Easy.
- Copy (exact):
  - Progress: `Card ${x} of ${N} due today`; when complete: `${N} of ${N} reviewed`.
  - Repeated-card marker: `Review again`.
  - Rating prompts:
    - Before flip: `Flip the card to rate your recall`.
    - After flip: `How well did you remember it?`.
    - On a repeated card after flip: `Practice round: already scheduled for tomorrow`.
  - Shortcut hint: `Space to flip · 1–4 to rate`.
  - Loading: `Loading your cards…`.
  - Load error: the error message, with a `Retry` button.
  - Empty state: heading `No cards due today`, text `Cards you save from interview reports and Writing or Speaking feedback show up here when they're due.`, and a link `Back to Dashboard` (to `/`).
  - Complete:
    - Heading `Session complete`, then `You reviewed all ${N} cards due today.` (`1 card` when N is 1).
    - If any card was rated Again on its first rating: `${K} cards you rated Again are due again tomorrow.` (`1 card you rated Again is due again tomorrow.` when K is 1).
    - If cards remain due: a button `Review next batch (${M} due)`. Otherwise: the link `Back to Dashboard`.
- Source-type table:

  | `source_type` | Tag | Tone | Front caption | Back caption |
  |---|---|---|---|---|
  | `GRAMMAR_ERROR` | Grammar Mistake | `r` | Find and fix the mistake | Correction |
  | `VOCABULARY` | Vocabulary Upgrade | `s` | Upgrade the phrase | Upgrade |
  | `TECH_CONCEPT` | Tech Concept | `i` | Technical question | Answer |
  | anything else | Flashcard | `i` | Question | Answer |

- Interval format, in days `d`:
  - `d < 30`: `${d}d`.
  - `d < 365`: `${Math.round(d / 30)}mo`.
  - Otherwise: years with one decimal and no trailing `.0` (`1.5y`, `2y`).
- Frontend tests: from `frontend/`, run `npm test`. Baseline on this branch: 465 passed, 1 failed. The failure is `ModeSwitch.test.jsx` "clicking English Coach navigates…", which was already failing on main for environment reasons. Every task must leave 1 failed: that one.

## Review Focus

1. **A double click or a held key while a rating is being sent** must send exactly one `PATCH`. Test: `a second rate while sending is ignored` (Task 2).
2. **Space pressed while focus is on the card button or a rating button** must not flip the card twice. Typing in an input must not trigger shortcuts. Tests: `space on a focused button is left to the browser` and `keys typed in an input are ignored` (Task 4).
3. **A card rated Again on every pass** keeps coming back until it is cleared. The counter does not move, and K counts the card once. Test: `again on a repeated card re-queues it without sending or recounting` (Task 2).
4. **A rating that fails, then a different rating** sends the new `q`, and the card is still in the queue only once. Test: `after a failed rating a different rating is sent and the card leaves once` (Task 2).
5. **`Review next batch` and `Retry`** reload `/due` and reset x, K and the queue. Test: `reload starts a fresh session` (Task 2).

---

### Task 1: API calls and view helpers

**Files:**
- Modify: `frontend/src/api/flashcards.js`
- Test: `frontend/src/api/flashcards.test.js`
- Create: `frontend/src/utils/flashcardView.js`
- Test: `frontend/src/utils/flashcardView.test.js`

**Interfaces:**
- Produces:
  - `fetchDueFlashcards(limit = 20): Promise<{cards, total_due}>`: `api.get('/flashcards/due', { params: { limit } })`.
  - `reviewFlashcard(id: number, q: number): Promise<Card>`: `api.patch(\`/flashcards/${id}/review\`, { q })`.
  - `describeFlashcardError(error): string`:
    - No `error.response`: `Can't connect to the server. Check your connection and try again.`
    - Otherwise: `error.response.data?.error?.message`, or `Something went wrong. Please try again.` if there is none.
  - `GRADES = { again: 0, hard: 1, good: 3, easy: 5 }`.
  - `RATING_ORDER = ['again', 'hard', 'good', 'easy']`.
  - `cardView(sourceType): { tag, tone, frontCap, backCap }`, from the source-type table.
  - `formatInterval(days: number): string`.
  - `textSize(text: string): 'lg' | 'md' | 'sm'`: `lg` up to 120 characters, `md` up to 300, `sm` above that.

- [ ] **Step 1: Write the failing tests.**
  - In `flashcards.test.js`, using the existing `vi.spyOn(api, ...)` style:
    - `fetchDueFlashcards gets the due batch with the limit`: asserts `get` was called with `('/flashcards/due', { params: { limit: 20 } })` and the data is returned.
    - `reviewFlashcard patches the grade`: asserts `patch` was called with `('/flashcards/7/review', { q: 3 })`.
    - `describeFlashcardError covers network, server message and fallback`: three cases.
  - In `flashcardView.test.js`:
    - `formatInterval`: `1→'1d'`, `29→'29d'`, `30→'1mo'`, `45→'2mo'`, `364→'12mo'`, `365→'1y'`, `548→'1.5y'`, `730→'2y'`.
    - `cardView`: each of the three known types returns the exact table row. `'SOMETHING'` and `undefined` return the Flashcard row.
    - `textSize`: 120 characters is `lg`, 121 is `md`, 300 is `md`, 301 is `sm`.
- [ ] **Step 2: Run the tests and confirm they fail.** Run `npx vitest run src/api/flashcards.test.js src/utils/flashcardView.test.js`. Expected: FAIL (the exports do not exist yet).
- [ ] **Step 3: Implement the exports above.**
- [ ] **Step 4: Run the tests and confirm they pass.** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit** with the message "Add due-card and review API calls and flashcard view helpers".

### Task 2: Review session hook

**Files:**
- Rewrite: `frontend/src/hooks/useReviewSession.js`
- Rewrite: `frontend/src/hooks/useReviewSession.test.js` (mock `@/api/flashcards` with `vi.mock`, keeping `describeFlashcardError` real through `importOriginal`)

**Interfaces:**
- Consumes: `fetchDueFlashcards`, `reviewFlashcard`, `describeFlashcardError`, `GRADES` (Task 1).
- Produces: `useReviewSession({ limit = 20 } = {})`, which loads on mount and returns:
  - `status`: one of `'loading' | 'error' | 'empty' | 'reviewing' | 'complete'`.
  - `loadError`: a string or null.
  - `reload()`: fetches `/due` again and resets all state.
  - `card`: the Card at the front of the queue, or null.
  - `repeat`: a boolean, true when the front entry is a card coming back after Again.
  - `flipped`, `flip()`.
  - `rate(name)`: `name` is one of `RATING_ORDER`. It is ignored when the card is not flipped, while a rating is being sent, or when status is not `'reviewing'`.
  - `sending`: a boolean.
  - `rateError`: a string or null.
  - `position`: x = cleared + 1, capped at total.
  - `total`: N, the batch size.
  - `cleared`.
  - `progressPct`: `Math.round(cleared / total * 100)`.
  - `againCount`: K, the number of cards rated Again on their first rating.
  - `remainingDue`: `max(0, total_due − total)`, counted at load time.
  - `step`: a counter that goes up each time the queue moves. The page uses it for focus.

Rules (from the spec):
- **Successful first rating** (`repeat: false`, the request succeeds): drop the front entry. If the rating was `again`, push the same card to the back with `repeat: true` and add 1 to `againCount`. Otherwise add 1 to `cleared`.
- **409 with `error.code === 'CARD_NOT_DUE'`:** handled the same as a success.
- **404:** drop the entry and add 1 to `cleared`.
- **Any other error:** set `rateError`, keep the entry and `flipped`, and set `sending` back to false.
- **Rating a repeated card:** nothing is sent. `again` moves it to the back again (`againCount` does not change). Any other rating drops it and adds 1 to `cleared`.
- **After every move:** `flipped = false`, `rateError = null`, and `step` goes up by 1.
- **Status:** `'empty'` when the loaded batch has no cards. `'complete'` when the queue becomes empty after cards were loaded.

- [ ] **Step 1: Write the failing tests** (use `renderHook`, `act`, `waitFor`). Mock `fetchDueFlashcards` to resolve with 3 cards (ids 1, 2, 3) and `total_due: 25`.
  - `loads the batch and starts at card 1 of 3`: status `'reviewing'`, `position` 1, `total` 3, `remainingDue` 22, `card.id` 1.
  - `an empty batch is the empty state`: `{cards: [], total_due: 0}` gives `'empty'`.
  - `a load failure is the error state and reload recovers`: the first call rejects with no response, so status is `'error'` and `loadError` is the connect message. `reload()` then succeeds and status is `'reviewing'`.
  - `rating before flipping does nothing`: `reviewFlashcard` is not called.
  - `a good rating sends q 3 and moves to the next card`: called with `(1, 3)`. Then `position` 2, `card.id` 2, `flipped` false, `cleared` 1.
  - `again sends q 0 and re-queues the card as a repeat`: after rating all three cards (`again`, `good`, `good`), `card.id` is 1, `repeat` is true, `position` is 3, `againCount` is 1.
  - `again on a repeated card re-queues it without sending or recounting`: on the repeat of card 1, rate `again` twice in a row (flipping each time). `reviewFlashcard` was called only 3 times in total, `againCount` stays 1, and `card.id` stays 1 with `repeat` true. Then a `good` rating makes status `'complete'` with `cleared` 3.
  - `a second rate while sending is ignored`: `reviewFlashcard` returns a promise that is not resolved yet. Call `rate('good')` twice: there is one call, and `sending` is true. Resolve it: `position` is 2.
  - `CARD_NOT_DUE counts as saved`: the call rejects with `{response: {status: 409, data: {error: {code: 'CARD_NOT_DUE'}}}}`, and the session moves to card 2.
  - `a deleted card is skipped`: the call rejects with status 404. `cleared` is 1 and the session moves to card 2.
  - `after a failed rating a different rating is sent and the card leaves once`: the first call rejects with status 500 and a message. Then `rateError` equals that message, `card.id` is still 1, `flipped` is still true, and `sending` is false. Next, `rate('hard')` succeeds: the second call is `(1, 1)` and `rateError` is null. Rating the last two cards gives `'complete'` with `cleared` 3 and no repeat of card 1.
  - `reload starts a fresh session`: finish a session that has one Again, then call `reload()`. `position` is 1, `againCount` is 0, `cleared` is 0, and `fetchDueFlashcards` was called twice.
- [ ] **Step 2: Run the tests and confirm they fail.** Run `npx vitest run src/hooks/useReviewSession.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement the hook** with the rules above. The queue lives in a single state object, so that a move updates the queue and the counters together. Guard against a second `rate` with a ref, not only state, so two calls in the same tick send once.
- [ ] **Step 4: Run the tests and confirm they pass.** Run the same command. Expected: PASS. Running the whole suite will fail in `flashcards.test.jsx` until Task 4; that is expected.
- [ ] **Step 5: Commit** with the message "Run the flashcard review session on the due-cards API".

### Task 3: Card, rating and end-of-session components

**Files:**
- Modify: `frontend/src/components/flashcards/FlipCard.jsx`
- Modify: `frontend/src/components/flashcards/RatingButtons.jsx`
- Modify: `frontend/src/components/flashcards/SessionComplete.jsx`
- Create: `frontend/src/components/flashcards/NoCardsDue.jsx`
- Test: `frontend/src/components/flashcards/components.test.jsx` (new; render each component alone, inside `MemoryRouter` where there is a link)

**Interfaces:**
- Consumes: `cardView`, `formatInterval`, `textSize`, `RATING_ORDER` (Task 1).
- Produces:
  - `FlipCard` (forwardRef) with props `{ card: Card, flipped, onFlip }`.
    - Front face: caption `cardView(card.source_type).frontCap`, then `card.source_label` (the span is not rendered when the label is null), then `front_content`.
    - Back face: `backCap`, then the tag text, then `back_content` with `whitespace-pre-line`, then `explanation` (not rendered when null).
    - The text block is `min-h-0 overflow-y-auto`. Its font follows `textSize`: front `lg/md/sm` → `text-2xl / text-xl / text-base`; back → `text-[21px] / text-lg / text-base`.
  - `RatingButtons` with props `{ disabled, intervals: {again, hard, good, easy} | null, repeat, sending, error, onRate(name) }`.
    - The four buttons are in `RATING_ORDER`, with names `Again`, `Hard`, `Good` and `Easy`.
    - Hint: `formatInterval(intervals[name])`, or no hint at all when `repeat` is true.
    - The buttons are disabled when `disabled || sending`.
    - The prompt follows the copy rules.
    - `error` is rendered with `role="alert"` under the buttons.
    - Then the shortcut hint.
  - `SessionComplete` (forwardRef to the heading) with props `{ total, againCount, remainingDue, onNextBatch }`. It uses the copy rules and the plural rules.
  - `NoCardsDue` (forwardRef to the heading), with no props. It uses the copy rules.

- [ ] **Step 1: Write the failing tests.**
  - `FlipCard shows the captions and label for the source type`: a `GRAMMAR_ERROR` card with `source_label: 'IELTS Task 2 · Oct 18'` shows both captions, the label and the tag.
  - `FlipCard leaves out a missing label and explanation`: when both are null, no empty label span is rendered and no explanation text appears.
  - `FlipCard keeps line breaks on the back`: `back_content: 'C1: superb\nC2: sublime'` sits in an element with class `whitespace-pre-line`.
  - `RatingButtons shows the server intervals`: `{again: 1, hard: 1, good: 6, easy: 45}` gives the accessible names `Again 1d`, `Hard 1d`, `Good 6d` and `Easy 2mo`.
  - `RatingButtons on a repeat shows no intervals and the practice prompt`.
  - `RatingButtons locks while sending and shows the error`: when `sending` is true, all four are disabled. An `error` string appears in `getByRole('alert')`.
  - `RatingButtons calls onRate with the button name`: clicking Hard calls the handler with `'hard'`.
  - `SessionComplete with Again cards and more due`: `total 3, againCount 2, remainingDue 22` shows `You reviewed all 3 cards due today.`, `2 cards you rated Again are due again tomorrow.` and the button `Review next batch (22 due)`. Clicking the button calls `onNextBatch`.
  - `SessionComplete singular and nothing left`: `total 1, againCount 1, remainingDue 0` shows `You reviewed all 1 card due today.` (the spec's sentence with `card` in the singular), `1 card you rated Again is due again tomorrow.` and the link `Back to Dashboard` to `/`.
  - `SessionComplete without Again`: when `againCount` is 0, no Again sentence appears.
  - `NoCardsDue shows the copy and the dashboard link`.
- [ ] **Step 2: Run the tests and confirm they fail.** Run `npx vitest run src/components/flashcards/components.test.jsx`. Expected: FAIL.
- [ ] **Step 3: Implement the four components.** Keep the current classes and look; change only what the props above need. Remove the fixed `RATINGS` hints. `NoCardsDue` reuses the `Card` layout of `SessionComplete`, with a lucide `Inbox` icon in place of the check mark.
- [ ] **Step 4: Run the tests and confirm they pass.** Run the same command. Expected: PASS.
- [ ] **Step 5: Commit** with the message "Show real card content, server intervals and end-of-session states".

### Task 4: Keyboard shortcuts and the page

**Files:**
- Create: `frontend/src/hooks/useReviewShortcuts.js`
- Modify: `frontend/src/pages/Flashcards.jsx`
- Rewrite: `frontend/src/components/flashcards/flashcards.test.jsx` (page tests, mocking `@/api/flashcards`, rendered in `MemoryRouter`)
- Delete: `frontend/src/mocks/flashcards.js` (check with `grep -r "mocks/flashcards" src` that nothing imports it)

**Interfaces:**
- Consumes: `useReviewSession` (Task 2); the components (Task 3).
- Produces: `useReviewShortcuts({ enabled, onFlip, onRate })`.
  - It adds a `keydown` listener on `window` while `enabled` is true.
  - It ignores the event when `e.repeat`, `e.ctrlKey`, `e.altKey` or `e.metaKey` is set, or when `e.target` is an `INPUT`, `TEXTAREA` or `SELECT`, or is `isContentEditable`.
  - Space (`e.key === ' '`): if the target is a `BUTTON`, do nothing (the browser's click already flips). Otherwise call `preventDefault()` and `onFlip()`.
  - Keys `'1'`–`'4'`: call `onRate(RATING_ORDER[k - 1])`. The hook does not check whether the card is flipped; `rate` already ignores the call.

The page, by status:
- `'loading'`: a `Loader2` spinner (with `animate-spin`) and the loading copy.
- `'error'`: `loadError` and a `Retry` button that calls `reload`.
- `'empty'`: `NoCardsDue`.
- `'reviewing'` and `'complete'`: the existing header (the progress label from the copy rules, a `Badge` with `cardView(card.source_type)` tag and tone while reviewing, and a `Review again` badge when `repeat` is true), the progress bar (`aria-valuemax={total}`, `aria-valuenow={cleared}`), then either `FlipCard` and `RatingButtons`, or `SessionComplete` with `onNextBatch={reload}`.

Focus: when `step` changes, move focus to the card (while reviewing) or to the completion heading (when complete), as the page does today with `n`.

Shortcuts are active only while status is `'reviewing'`.

- [ ] **Step 1: Write the failing page tests.** Mock `fetchDueFlashcards` to return 2 cards: id 1 `TECH_CONCEPT` with front `Why is counter++ not thread-safe?`, and id 2 `GRAMMAR_ERROR`. Use `total_due: 2`.
  - `shows loading then card 1 of 2 with rating locked`: `Loading your cards…` appears first. Then the page shows `Card 1 of 2 due today`, the tag `Tech Concept`, and all four rating buttons disabled.
  - `rating with the mouse sends the grade and moves on`: flip, then click `Good`. `reviewFlashcard` is called with `(1, 3)`, the page shows `Card 2 of 2 due today`, and the card has focus.
  - `space flips and number keys rate`: on `document.body`, `user.keyboard(' ')` sets `aria-pressed="true"`, then `user.keyboard('1')` calls `reviewFlashcard(1, 0)`. Card 1 comes back after card 2 with the badge `Review again` and the practice prompt.
  - `space on a focused button is left to the browser`: focus the card button and press Space once. `aria-pressed` is `"true"`, not flipped back to `"false"`.
  - `keys typed in an input are ignored`: append an `<input>` to `document.body`, focus it, and type ` 1`. The card is not flipped and there is no review call.
  - `finishing shows Session complete with focus on the heading`: rate both cards Good. The page shows `2 of 2 reviewed`, the heading has focus, and there is a `Back to Dashboard` link.
  - `no due cards shows the empty state`.
  - `a load error shows Retry and Retry reloads`.
- [ ] **Step 2: Run the tests and confirm they fail.** Run `npx vitest run src/components/flashcards/flashcards.test.jsx`. Expected: FAIL.
- [ ] **Step 3: Implement `useReviewShortcuts` and the page; delete the mock file.**
- [ ] **Step 4: Run the full suite.** Run `npm test`. Expected: everything passes except the one known `ModeSwitch` failure. Also run `npm run build`. Expected: the build succeeds.
- [ ] **Step 5: Commit** with the message "Wire the Flashcards page to the review session with keyboard shortcuts".

### Task 5: Check it in the real app

- [ ] **Step 1: Start the app.** Run `docker compose up -d --build` from the repo root. Expected: the services are healthy; the DB is already at migration `0007`.
- [ ] **Step 2: Check the screen in Chrome** at `http://localhost:5173/flashcards` (check the port in `docker-compose.yml`).
  - The due cards load.
  - The source label shows on the card.
  - The button intervals match `GET /api/v1/flashcards/due`.
  - Space and 1–4 work.
  - A card rated Again comes back with `Review again`, and its practice rating sends no request.
  - The completion screen appears at the end.
  - Reloading the page shows `No cards due today`.
- [ ] **Step 3: Check the stored schedule.** Query the DB to confirm `next_review_date` and `interval_days` match the button that was pressed for each card.
