# Accessibility, small screens and screen states: implementation plan (issue #39)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make every screen work by keyboard and screen reader, meet WCAG 2.1 AA, never scroll sideways at 360 px, show loading/error/empty states, and respect reduced motion. Each of these is checked automatically in the e2e suite.

**Architecture:**
- Two new Playwright specs drive the existing e2e stack (from #38):
  - `a11y.spec.js`: axe-core, a no-sideways-scroll check, a field-border contrast check, and a reduced-motion check, on every route at 360/768/1440 px, plus held loading/error states;
  - `keyboard.spec.js`: keyboard-only flows.
- They are written first and fail. The fixes then land in small, unit-tested frontend changes:
  - global CSS (focus ring, reduced-motion backstop, skip link);
  - a dialog focus hook;
  - a tablist keys hook;
  - a viewport-band hook driving the sidebar;
  - contrast and border fixes;
  - state gaps.

**Tech stack:** React 18 + Tailwind (Vite), Vitest + Testing Library, Playwright + `@axe-core/playwright`, the FastAPI fake Gemini.

**Spec:** `docs/superpowers/specs/2026-12-06-a11y-responsive-states-design.md`

## Global constraints

- **Standard:** WCAG 2.1 AA. axe tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`.
- **Contrast:**
  - text needs 4.5:1, or 3:1 when large (≥ 24 px, or ≥ 18.66 px bold);
  - focus indicators and field/control borders need 3:1;
  - disabled controls and `aria-hidden` decoration are exempt.
- **Widths:** 360, 768 and 1440 px.
  - **Bands:** < 768 px is a top row; 768–1023 px is the collapsed 76 px sidebar; ≥ 1024 px is unchanged.
  - **The rule:** `document.documentElement.scrollWidth <= window.innerWidth` at every width.
- **Focus ring:** `:focus-visible` outline, 2 px solid indigo-400 (`#818cf8`), offset 2 px.
- **Field and control borders:** slate-700 → **slate-500**. This covers inputs, textareas, the code box, selects, `role="radio"` choices, and toggle-group buttons whose border is their only edge. Card and divider borders stay as they are.
- **Copy:** English, except AI errors (Vietnamese, from #37). New copy:
  - `Skip to main content`
  - `Couldn't load your saved profile. You can still type a role and start.`
- **No new runtime dependency in `frontend/`.** The only new dev dependency is `@axe-core/playwright` in `e2e/`.
- **e2e:** stack ports 5174/8001, fake Gemini, `workers: 1`, no fixed sleeps. Hold states with `page.route` instead of sleeping. The full suite must stay green three runs in a row.
- **axe exclusions:** only with a reason in a code comment **and** a line under "Accepted exceptions" in the spec.
- **No visible restyle** beyond the contrast, border and focus changes.
- **Commits** end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review focus

1. **Focus lost when a dialog closes on its own**, for example `PreparingDialog` when the session starts and the page navigates, or `EndSessionDialog` after a successful finish. Restoring focus must not throw when the opener has left the DOM. Pinned in Task 3 (`restores nothing when the opener is gone`).
2. **Tab while a dialog is busy.** In `EndSessionDialog` with `busy`, Tab must stay inside the dialog even though its buttons are disabled; focus moves to the dialog container. Pinned in Task 3 (`keeps focus inside when every button is disabled`).
3. **Resizing across a band edge.** When the window moves from 1440 to 800 px and back, the user's own collapse choice is kept for the wide band. Pinned in Task 5 (`keeps the user's collapse choice when returning to wide`).
4. **Arrow keys on the last tab wrap to the first**, and Home/End jump to the ends. Pinned in Task 4 (`wraps and supports Home/End`).
5. **A slow profile that finally fails after the user has typed a role.** The notice appears and the typed role is kept. Pinned in Task 6 (`a late profile failure keeps the typed role`).

---

### Task 1: Speaking reply in the fake Gemini

**Files:**
- Modify: `e2e/fake_gemini/server.py`
- Test: `e2e/fake_gemini/test_server.py`

**Interfaces:**
- **Produces:** a schema containing `marks` gets a Speaking reply:
  - `transcript` = `FIXED_TRANSCRIPT`
  - `summary` = `"Fake speaking summary for end-to-end tests."`
  - `criteria`: `fluency`, `pronunciation`, `vocabulary` and `grammar`, each `{score: 6.5, feedback: "Fake feedback for end-to-end tests."}`
  - `marks: []`
  - `grammar_corrections: []`
  - `vocabulary_upgrades: [{used: "find", better: "locate", explanation: "A more precise verb."}]`

  The rule `"marks" in keys` is checked before the interview rules.

- [ ] **Step 1: Write the failing test** `test_speaking_reply_passes_the_coach`:
  - `SpeakingCoach(GeminiLlm(gateway, "m", operation="speaking_eval", schema=SpeakingEvaluation)).evaluate(Audio(b"x", "audio/webm"), "Describe a bug you fixed.")`
  - `.evaluation.transcript == FIXED_TRANSCRIPT`
  - `.overall_band == 6.5`
  - `[u.used for u in .evaluation.vocabulary_upgrades] == ["find"]`
- [ ] **Step 2: Run it and watch it fail.** Use the one-off container command from `e2e/README.md`. Expected: `AppError` from the 400 "unknown schema".
- [ ] **Step 3: Implement** `_speaking()` and the dispatch rule.
- [ ] **Step 4: Run all the fake's tests.** Expected: 8 passed.
- [ ] **Step 5: Commit** `git commit -m "Let the fake Gemini grade speaking answers"`

### Task 2: The failing a11y and keyboard specs

**Files:**
- Create:
  - `e2e/tests/a11y.spec.js`
  - `e2e/tests/keyboard.spec.js`
  - `e2e/tests/a11y-helpers.js`
- Modify: `e2e/package.json`, `e2e/package-lock.json` (`@axe-core/playwright`, latest)
- Modify: `e2e/tests/helpers.js`, adding the seed helpers below

**Interfaces:**
- **Produces** in `a11y-helpers.js`:
  - `WIDTHS = [360, 768, 1440]`
  - `checkAxe(page, label)` runs `AxeBuilder` with the four tags and throws one message per violation, as `` `${label}: ${rule.id} (${rule.impact}) — ${node.target.join(' ')}` ``.
  - `checkNoSideScroll(page, label)`
  - `checkFieldBorders(page, label)`. For every visible `input:not([type=hidden]), textarea, select, [role="radio"], [aria-pressed]` it:
    1. reads `getComputedStyle(el).borderTopColor`;
    2. finds the first ancestor with an opaque `backgroundColor`;
    3. computes WCAG relative-luminance contrast, and requires ≥ 3 unless the element is disabled or has `border-top-width: 0px`. Borderless controls are checked by axe and the focus checks instead.
  - `checkNoRunningMotion(page, label)`. On a page from a context with `reducedMotion: 'reduce'`, `document.getAnimations()` must have none whose `effect.getTiming()` has `iterations === Infinity`, or `duration > 1`.
  - `holdRequest(page, urlGlob)` returns `release()`. It uses `page.route`, keeps the request pending until `release()`, then calls `route.continue()`.
  - `failRequest(page, urlGlob, status = 500)`
- **Produces** in `helpers.js`:
  - `seedFinishedInterview(request)` returns `{ sessionId }`, built through the API (start 1 question, text answer, `POST /interviews/{id}/finish`).
  - `seedWritingSubmission(request)` returns `{ submissionId }`.
  - `seedDueCard(request)` returns `{ cardId }`, with a front carrying a unique suffix.

**Specs** (names are the contract; each assertion uses the helpers above):
- **`a11y.spec.js`:**
  - For each `width` in `WIDTHS`, one test per route: `/`, `/interview`, the live room (via the setup UI, 4 questions), the report of `seedFinishedInterview`, `/english/writing`, `/english/writing/<seeded>`, `/english/speaking`, `/flashcards` (after `seedDueCard`), `/profile`, `/no-such-page`.
  - Each runs `checkAxe`, `checkNoSideScroll` and `checkFieldBorders` after the page's `<h1>` is visible.
  - **`interactive states at 1440`:** End Session dialog open; a report accordion open; flashcard flipped; Writing feedback on Vocabulary tab; recording in progress (Voice tab, Start recording, timer ≥ 0:01); graded Speaking result on each `GradingPanel` tab. Each gets `checkAxe`.
  - **`held states at 1440`:** `PreparingDialog` (hold `**/interviews/start`); AI-thinking (hold `**/interviews/*/answer`); Dashboard skeleton (hold `**/dashboard/stats`), then its error (`failRequest`); report loading and error; Writing prompt loading and error (`**/writing/prompts*`); Speaking grading (hold `**/speaking/evaluate`). Each gets `checkAxe`, and the visible held state is asserted by its text or role.
  - **`dialogs fit at 360`:** open `PreparingDialog` (held) and `EndSessionDialog` at 360 px. Each `[role=dialog]` bounding box has `x >= 0` and `x + width <= 360`.
  - **`reduced motion`:** a `test.describe` with `test.use({ reducedMotion: 'reduce' })` runs `checkNoRunningMotion` on every route above at 1440, plus the recording, PreparingDialog and AI-thinking states.
- **`keyboard.spec.js`:**
  - **`skip link moves focus to main`:** `Tab` once; the focused element's name is `Skip to main content`; `Enter`; `document.activeElement.closest('main#main')` is not null. Run at 1440 and at 360.
  - **`sidebar links are reachable by keyboard`** at 1440 and at 360: `Tab` through the page until each nav link (Dashboard, Mock Interview, Writing, Speaking, Flashcards) has been focused once. At most 40 presses; read the names from `navItems.js`.
  - **`writing flow by keyboard`:** focus Tech Daily Standup with Tab and press `Space`; type the essay into the focused textarea; Tab to Evaluate with AI and press `Enter`; the band appears. Focus the Corrections tab, press `ArrowRight`, and Vocabulary is selected and focused.
  - **`flashcard review by keyboard`:** after `seedDueCard`, `Space` flips the card and `3` rates it Good; the progress advances or Session complete shows.
  - **`end session dialog traps and returns focus`:** in the room, focus End Session and press Enter; focus is inside `[role=dialog]`; press `Tab` 6 times, and focus is still inside; press `Escape`; the dialog is gone and End Session is focused.
  - **`preparing dialog cancels on Escape`:** with `holdRequest(page, '**/interviews/start')`, press Enter on Start session; `PreparingDialog` is shown; press `Escape`; the dialog is gone, the URL is still `/interview`, and Start session is focused.
  - **`every focused element shows a ring`:** in each keyboard test, after each `Tab`, the focused element's computed `outline-style` is not `none` or its `box-shadow` is not `none`. A helper `expectVisibleFocus(page)` in `a11y-helpers.js` does this.

- [ ] **Step 1: Write the helpers and both specs** as above.
- [ ] **Step 2: Run them against the stack** (`bash e2e/stack.sh up`, then `cd e2e && npx playwright test a11y keyboard > <workspace>/a11y-red.txt`). Expected: failures.
  - Save the distinct axe rule IDs, the failing widths and the failing keyboard tests to the ledger as the to-do list for Tasks 3–8.
  - Expected at least: the skip link is missing, the field-border contrast check fails, and focus is not returned by the dialogs.
- [ ] **Step 3: Commit** `git commit -m "Add failing accessibility and keyboard specs"`. Do not push until Task 8 is green.

### Task 3: Dialog focus

**Files:**
- Create: `frontend/src/hooks/useDialogFocus.js`, test `frontend/src/hooks/useDialogFocus.test.jsx`
- Modify: `frontend/src/components/interview/EndSessionDialog.jsx`, `frontend/src/pages/InterviewSetup.jsx` (`PreparingDialog`)
- Test: `frontend/src/components/interview/EndSessionDialog.test.jsx` (create if missing), `frontend/src/pages/InterviewSetup.test.jsx`

**Interfaces:**
- **Produces:** `useDialogFocus(dialogRef, { onEscape, canEscape = true })`.
  - **On mount:** remember `document.activeElement`, then focus the first enabled focusable inside `dialogRef.current`, or the container itself (it needs `tabIndex={-1}`).
  - **On Tab/Shift+Tab:** wrap within the enabled focusables, or keep focus on the container when there are none.
  - **On Escape:** call `onEscape()` when `canEscape`.
  - **On unmount:** focus the remembered element if it is still `isConnected`.
- `EndSessionDialog`: `canEscape: !busy`, `onEscape: onCancel`. Remove its current keydown effect.
- `PreparingDialog`: `onEscape: onCancel`.

- [ ] **Step 1: Write the failing tests.**
  - **`useDialogFocus`:**
    - `focuses the first button on open`
    - `wraps Tab and Shift+Tab inside the dialog`
    - `keeps focus inside when every button is disabled`
    - `calls onEscape only when canEscape`
    - `returns focus to the opener on close`
    - `restores nothing when the opener is gone`: the opener is removed before unmount, and no throw.
  - **`EndSessionDialog`:** `Escape does nothing while busy`.
  - **`InterviewSetup`:** `Escape in the preparing dialog cancels the start and returns focus to Start session`.
- [ ] **Step 2: Run them and watch them fail** (`docker compose exec -T frontend npx vitest run src/hooks/useDialogFocus.test.jsx src/components/interview src/pages/InterviewSetup.test.jsx`).
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the whole frontend suite.** Expected: all pass.
- [ ] **Step 5: Commit** `git commit -m "Keep focus inside dialogs and return it when they close"`

### Task 4: Tab lists by keyboard

**Files:**
- Create: `frontend/src/hooks/useTablistKeys.js`, test `frontend/src/hooks/useTablistKeys.test.jsx`
- Modify: `frontend/src/components/writing/FeedbackTabs.jsx`, `frontend/src/components/speaking/GradingPanel.jsx`, `frontend/src/components/interview/SessionBar.jsx` (timer role, if missing)
- Test: the existing tests of both components (add cases)

**Interfaces:**
- **Produces:** `useTablistKeys(ids: string[], activeId: string, onSelect: (id) => void)` returns `{ onKeyDown, tabIndexFor: (id) => 0 | -1 }`.
  - `ArrowRight`/`ArrowLeft` move with wrap-around, and `Home`/`End` jump to the ends.
  - Each move selects the tab and focuses `document.getElementById(tabDomId)`. The caller passes the DOM ids.
  - Roving tabindex: only the active tab has `tabIndex=0`.
  - Panels already exist (`panel-feedback`, `speaking-panel`) with `aria-labelledby`; keep them.

- [ ] **Step 1: Write the failing tests.**
  - `moves with arrow keys`
  - `wraps and supports Home/End`
  - `only the active tab is in the tab order`
  - Per component: `ArrowRight on Corrections selects and focuses Vocabulary`.
  - **Timers:** every counting clock has `role="timer"` and a name (spec goal 3): Writing's timer, the interview `SessionBar` clock and VoiceDock's recording duration. Add a test `the session clock is a named timer` to `SessionBar`'s test, and add the role wherever it is missing.
- [ ] **Step 2: Watch them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the full suite.**
- [ ] **Step 5: Commit** `git commit -m "Move between feedback tabs with the arrow keys"`

### Task 5: Width bands for the sidebar

**Files:**
- Create: `frontend/src/hooks/useViewportBand.js`, test `frontend/src/hooks/useViewportBand.test.js`
- Modify: `frontend/src/components/layout/AppShell.jsx`, `Sidebar.jsx`, `Header.jsx`, `StreakWidget.jsx` (only if the compact form needs a prop change)
- Test: `AppShell.test.jsx`, `Sidebar.test.jsx`
- Modify: `frontend/src/test/setup.js`, adding a `window.matchMedia` stub that tests can drive (default: wide)

**Interfaces:**
- **Produces:** `useViewportBand()` returns `'narrow' | 'medium' | 'wide'`.
  - It uses `matchMedia('(min-width: 768px)')` and `matchMedia('(min-width: 1024px)')` and updates on `change`.
- `AppShell` passes `variant` to `Sidebar`:
  - `'top'` when narrow;
  - `'rail'` when medium, or when wide and collapsed;
  - `'full'` when wide and expanded.
- `Header` gets a new prop `canToggle`, which is true only when wide; when false, the toggle is not rendered.
- The user's `collapsed` state lives in `AppShell` and is never changed by the band.
- `main` gets `id="main"` and padding `p-4 md:p-8`.
- **Sidebar `top` variant:** a horizontal `<nav aria-label="Main">` row with the logo mark, the icon links (name via `aria-label`, `aria-current="page"` on the active one) and the compact streak, plus `w-full`. `ModeSwitch` is not rendered.
- **The skip link** lives in `AppShell` as the first child: `<a href="#main" className="sr-only focus:not-sr-only …">Skip to main content</a>`. On click it focuses `main`, which gets `tabIndex={-1}`.

- [ ] **Step 1: Write the failing tests.**
  - **`useViewportBand`:** `reports narrow, medium and wide from media queries`, and `updates when a query changes`.
  - **`AppShell`:**
    - `renders the top bar when narrow and hides the collapse toggle`
    - `renders the rail when medium whatever the toggle says`
    - `keeps the user's collapse choice when returning to wide`
    - `skip link is the first focusable and targets main`
  - **`Sidebar`:** `top variant links have names and mark the current page`.
- [ ] **Step 2: Watch them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run the full suite and the build.**
- [ ] **Step 5: Commit** `git commit -m "Fit the sidebar to small and medium screens and add a skip link"`

### Task 6: Screen states

**Files:**
- Modify: `frontend/src/pages/InterviewSetup.jsx`, plus any screen the audit below finds lacking
- Test: `frontend/src/pages/InterviewSetup.test.jsx`, plus each touched screen's test file

**Interfaces:**
- `InterviewSetup` holds `profileStatus`: `'loading' | 'ready' | 'error'`.
  - While loading, the Session summary's role and CV lines show `Loading…`.
  - On error, a `role="status"` notice reads `Couldn't load your saved profile. You can still type a role and start.`
  - A role the user has typed is never overwritten.

- [ ] **Step 1: Audit.** For each "exists" or "verify" row of the spec's states table, find the test that covers it.
  - Record, per screen, the test name, or "missing" for any state without a test.
  - Header stats: confirm that a failed `/dashboard/stats` leaves the header usable (no crash, streak shows its empty look).
- [ ] **Step 2: Write the failing tests:**
  - `shows a notice when the profile cannot load`
  - `a late profile failure keeps the typed role`
  - `shows loading in the summary while the profile loads`
  - one test per "missing" state from Step 1, named `<screen> shows <state>`.
- [ ] **Step 3: Watch them fail.**
- [ ] **Step 4: Implement.**
- [ ] **Step 5: Run the full suite.** Then commit `git commit -m "Show loading and error states the screens were missing"`

### Task 7: Contrast, borders, focus ring and reduced motion

**Files:**
- Modify: `frontend/src/index.css`
- Modify: the three `text-slate-500` spots (`RatingButtons.jsx:50`, `EditorPanel.jsx:77`, `EditorPanel.jsx:156`)
- Modify: every control border listed under Global constraints, across `frontend/src`:
  - `InterviewSetup` `fieldClass` and the `Choice` buttons;
  - `AnswerDock` text and code boxes;
  - `EditorPanel` task-type group and editor;
  - `VoiceDock` and `PracticePanel` controls;
  - flashcard edit fields, if any.

  Find them with `grep -rn "border-slate-700" --include=*.jsx` and keep card and divider borders.
- Modify: the six unguarded animated files (`InterviewerCard.jsx`, `Transcript.jsx`, `VoiceDock.jsx`, `components/ui/button.jsx`, `EditorPanel.jsx`, `pages/Flashcards.jsx`). Add `motion-safe:`/`motion-reduce:` to each `animate-*` and `transition*` class.
- Replace every `outline-none` that has no `focus-visible:` replacement with `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400`. For the essay editor and the code box, which have no own border, put `focus-within:` on their container instead.

**`index.css` additions:**
- `:focus-visible { outline: 2px solid #818cf8; outline-offset: 2px; }`
- `@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation-duration: 0.01ms !important; animation-iteration-count: 1 !important; transition-duration: 0.01ms !important; scroll-behavior: auto !important; } }`

The unit tests cannot see computed colours. These changes are verified by Task 2's specs (`checkFieldBorders`, axe `color-contrast`, `expectVisibleFocus`, `checkNoRunningMotion`), which are the RED for this task.

- [ ] **Step 1: Confirm RED.** Run `npx playwright test a11y keyboard` against a stack rebuilt from the current branch (`bash e2e/stack.sh up`). Expected: `checkFieldBorders`, `color-contrast` and the reduced-motion checks fail. Record the counts.
- [ ] **Step 2: Implement** the changes above.
- [ ] **Step 3: Run the full Vitest suite.** Existing tests that pin class names (e.g. `components/common/common.test.jsx`) are updated only when the class they pin is one of the controls changed here.
- [ ] **Step 4: Rebuild the e2e frontend** (`docker compose -p devcoach-e2e -f docker-compose.e2e.yml up -d --build frontend`) and rerun both specs. Expected: no `checkFieldBorders`, `color-contrast`, focus-ring or reduced-motion failures. Other failures may remain for Task 8.
- [ ] **Step 5: Commit** `git commit -m "Meet AA contrast for text and field borders, show focus, and honour reduced motion"`

### Task 8: All green

**Files:**
- Modify: whatever the remaining failures point at
- Modify: `README.md`, adding a short "Accessibility" note under the e2e section: what the two specs check, and how to run one width (`npx playwright test a11y -g 360`)
- Modify: the spec's "Accepted exceptions" section, only if an exclusion is unavoidable

- [ ] **Step 1: Run both specs** and list the remaining failures in the ledger.
- [ ] **Step 2: Fix them one at a time.**
  - A failure in app behaviour gets a Vitest test first (RED → GREEN), then the fix.
  - A failure that is purely a colour or layout value is fixed and checked by the spec itself.
  - An unavoidable exclusion needs a code comment, a spec line, and a ledger ruling.
- [ ] **Step 3: Run the full e2e suite three times in a row:** `interview`, `writing`, `ai-errors`, `a11y` and `keyboard`. All three runs must be green. Then run the full Vitest suite and `vite build`.
- [ ] **Step 4: Sabotage check.**
  - Temporarily change one field border back to `border-slate-700` and remove the skip link.
  - Confirm `a11y` and `keyboard` fail with readable messages, then restore.
- [ ] **Step 5: Commit** `git commit -m "Pass the accessibility and keyboard specs on every screen"`, then push. Pushing this branch needs the user's ok, unless they've already given it for this issue.
