# Accessibility, small screens and screen states (issue #39): design

**Issue:** #39 "[W6] Rà soát accessibility, responsive và các trạng thái", milestone "Tuần 6 - Hoàn thiện và đóng gói".

## Intent

Week 6 polishes the app before it is packaged and shown. This issue makes sure:
- someone using only a keyboard, or a screen reader, can use every screen;
- the dark theme meets WCAG AA contrast;
- the layout holds at 360, 768 and 1440 px;
- every screen tells the user when it is loading, when something failed, and when there is nothing to show;
- users who ask their system for reduced motion get a still interface.

The work must stay fixed after this issue closes, so every point gets an automatic check that runs in CI.

## Decisions made with the user

- **360 px means "nothing breaks and the page never scrolls sideways".** A real phone layout (menu drawer, touch gestures, phone-first redesign) is out of scope.
- **Approach A.** Fix by hand, then lock the result in with automatic checks:
  - an axe-core Playwright spec in the existing e2e suite (stack and CI from #38);
  - Vitest tests for loading, error and empty states.
- **Field and control borders go to slate-500**, so the outline of every field reaches 3:1 (WCAG 1.4.11). A check of our own measures this, because axe-core does not test non-text contrast. The user accepted that this is a subtle but visible change on every screen.

## Approaches considered

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| **A** | Fix by hand. Add an axe-core Playwright spec that opens every screen at 360/768/1440 px and fails on WCAG AA problems and on sideways scrolling. Add Vitest tests for the states. | Checks all five points of the issue, in CI, on every push. One dev dependency in `e2e/`, and about 30–60 s more per run. | **Chosen** |
| B | Fix by hand, with axe only in Vitest component tests. | Fast, but jsdom computes neither colours nor layout, so it cannot check contrast or the 360 px rule. | Rejected |
| C | One audit with Lighthouse/axe in Chrome, fix, write it down. | Cheapest, but nothing stops the next change from undoing it. | Rejected |

## What exists today (recon, 2026-12-06)

- **ARIA.** Most of what the issue names is already labelled:
  - charts are `role="img"` with an `aria-label`;
  - Writing's timer is `role="timer"`;
  - the accordion uses `aria-expanded`/`aria-controls`;
  - feedback tabs are `role="tablist"`/`role="tab"`;
  - the flip card is a `button` with `aria-pressed` and an sr-only name;
  - the review progress is a `progressbar`.

  The #38 specs already drive these by role and label.
- **Reduced motion.** 14 files respect it (`motion-safe:`, `motion-reduce:`, and the `.flip-card` media query in `index.css`). Six animated files do not yet:
  - `components/interview/InterviewerCard.jsx`
  - `components/interview/Transcript.jsx`
  - `components/interview/VoiceDock.jsx`
  - `components/ui/button.jsx`
  - `components/writing/EditorPanel.jsx`
  - `pages/Flashcards.jsx`
- **Focus.**
  - Six text fields set `outline-none` and only change their border colour on focus.
  - The essay editor (`EditorPanel.jsx`) and the code box (`AnswerDock.jsx`) show no focus indicator at all.
  - Only six components use `focus-visible:` styles. Everything else relies on the browser default, which `outline-none` removes in places.
- **Contrast.** Four small texts use `text-slate-500` on the slate-900/950 background (about 3.7:1, which fails AA for small text):
  - `RatingButtons.jsx:50`, the keyboard hint;
  - `QuestionBreakdown.jsx:152`, a decorative arrow (`aria-hidden`, so exempt);
  - `EditorPanel.jsx:77`, the `--:--` timer placeholder;
  - `EditorPanel.jsx:156`, "Saving draft...".

  The rest of the text uses slate-400 or lighter, about 6.9:1 or better.
- **Small screens.**
  - There is no mobile layout. `AppShell` is a wrapping flex row: a 264 px (or 76 px collapsed) `Sidebar`, then the content with a 560 px flex basis and `p-8`.
  - Below about 800 px the whole sidebar wraps above the content, so a phone sees the full navigation block before any page content.
  - `design/*.dc.html` has no mobile designs.
- **States.** Most data screens already have loading and error states: Dashboard (skeleton, error, `DashboardEmpty`), report, writing review (`not-found` too), flashcards (`NoCardsDue`, `SessionComplete`), and the Writing/Speaking prompt loaders.

  Known gap: `InterviewSetup` swallows a failed `fetchProfile()` (`.catch(() => {})`), so the user never learns that their saved role and CV did not load.
- **Profile** (`pages/Profile.jsx`) is a placeholder until #88. It only needs to pass the axe and layout checks.

## Goals

### 1. Contrast (WCAG 2.1 AA)

- Text meets 4.5:1, or 3:1 for large text (≥ 24 px, or ≥ 18.66 px bold).
- Non-text UI that carries meaning meets 3:1: focus indicators, input borders that mark a field's edge, chart strokes that carry data, icons that are the only label.
- Disabled controls and `aria-hidden` decoration are exempt, as WCAG allows.
- Fix the three non-exempt `text-slate-500` spots (slate-400 or lighter), plus anything axe finds.
- **Field and control borders** (text inputs, textareas, the code box, selects, radio/choice buttons, and toggle groups whose border is their only edge) change from slate-700 to **slate-500**. That is about 4:1 on slate-950 and 3.75:1 on slate-900.
  - Borders that only decorate a card or divide sections stay as they are; they mark no control.
  - Hover and focus states keep a visible difference from the resting border.
- **Do not change the theme's look beyond what a ratio needs.** The border change above is the one deliberate exception, agreed with the user.

### 2. Keyboard and focus

- **A visible focus indicator on every focusable element.** Add one baseline rule in `index.css`: a `:focus-visible` outline, 2 px, indigo-400, offset 2 px. This colour must reach 3:1 against slate-950/900.
  - Elements with their own ring keep it.
  - Every `outline-none` text field gets a `focus-visible` ring (or the baseline outline back).
  - The essay editor and the code box get a ring on their containers, using `focus-within`.
- **Every action works from the keyboard** (Tab, Shift+Tab, Enter, Space, plus the keys a widget's ARIA pattern expects). No focus traps, except inside a modal.
- **Modals** (`EndSessionDialog`, `PreparingDialog`, and any other):
  - move focus inside when they open;
  - keep Tab inside;
  - close on Esc where closing is allowed. In `EndSessionDialog`, Esc does nothing while the finish request is running. In `PreparingDialog`, Esc does the same as its only button, **Cancel**: it aborts the start request and closes;
  - return focus to the control that opened them.
- **Skip link** (builder's call, adopted). A "Skip to main content" link, first in the tab order, shown only when it has focus, pointing at `<main id="main">`.
- **Focus after navigation** (builder's call). Route changes need no extra handling: React Router keeps focus on the clicked link, which is acceptable, and each page already has an `<h1>`.

### 3. ARIA names and roles

- Charts, timers, accordions, tabs and the flip card keep their current names; fix only what axe or the checks below find.
- Tabs: each `role="tab"` has `aria-controls` pointing at its `role="tabpanel"`, and each panel has `aria-labelledby`. Left/Right arrow keys move between tabs (the ARIA APG tabs pattern). This is the builder's call, adopted because it is small and expected by screen-reader users.
- Every timer that counts (Writing's timer, the interview session clock, the recording duration) has `role="timer"` or an equivalent accessible name.
- Icon-only buttons have an accessible name. `aria-hidden` icons beside text are fine.

### 4. Layout at 360 / 768 / 1440 px

- **The rule.** At each width the document never scrolls sideways (`document.documentElement.scrollWidth <= window.innerWidth`), and nothing overlaps or gets cut off so that it can't be read or used.
  - Wide content (code, tables, long words) may scroll inside its own box (`overflow-x-auto`, `break-words`).
- **Three bands** (builder's call, adopted). The full sidebar needs 824 px beside the content (264 px plus the content's 560 px basis), so today it wraps above the page at 768 px too.
  - **≥ 1024 px:** unchanged. The full sidebar, which the user can collapse with the header toggle.
  - **768–1023 px:** the sidebar sits beside the content in its existing collapsed 76 px form (icons with names, `ModeSwitch` hidden, compact `StreakWidget`), whatever the toggle says. The toggle is hidden in this band.
  - **< 768 px:** the sidebar becomes a single row across the top of the page:
    - the logo mark, the nav icon links (each with its accessible name and `aria-current`) and the compact streak;
    - `ModeSwitch` and the collapse toggle are hidden, as in the collapsed sidebar today;
    - `main` padding drops from 32 px to 16 px.
- Dialogs fit inside 360 px, with a `max-width` and margins.

### 5. Loading, error and empty states

Every screen that loads data shows all three, with copy in the app's existing style: English, except AI errors, which keep the Vietnamese from #37.

| Screen | Loading | Error | Empty |
|---|---|---|---|
| Dashboard | skeleton (exists) | message + retry (exists; verify) | `DashboardEmpty` (exists) |
| Interview setup | role field and summary show loading while the profile loads | **gap:** show a non-blocking notice that the saved profile could not load; the user can still type a role and start | n/a |
| Interview room | n/a (reads `sessionStorage`) | `NotAvailable` (exists) | n/a |
| Interview report | exists | exists | n/a (finishing needs ≥ 1 answer) |
| Writing coach | prompt loading (exists) | prompt error + retry (exists) | n/a |
| Writing review | exists | exists (+ not found) | n/a |
| Speaking coach | prompt loading (exists) | exists | verify |
| Flashcards | exists | exists | `NoCardsDue` (exists) |
| Header streak / stats | verify the loading look and that a failure doesn't break the header | verify | n/a |

The builder checks each "exists" and "verify" entry against the code. Any state that is missing or not covered by a test gets a Vitest test that fakes the API to produce it.

### 6. Reduced motion

- Every animation and transition is either still or reduced under `prefers-reduced-motion: reduce`.
- Components keep using `motion-safe:`/`motion-reduce:`.
- Add one global backstop in `index.css`. Under `prefers-reduced-motion: reduce`, set `animation-duration` and `transition-duration` to 0.01 ms, `animation-iteration-count` to 1, and `scroll-behavior: auto`, for all elements and pseudo-elements.
- The six unguarded files get explicit guards anyway, so their intent is visible in the code.

## How it is checked

### New spec: `e2e/tests/a11y.spec.js`

- **Dev dependency:** `@axe-core/playwright` in `e2e/package.json`. The frontend gets no new runtime dependency.
- **Runtime:** the two new specs add about 1–2 minutes to the e2e run.
- **Routes**, each at 360, 768 and 1440 px:
  - `/` (Dashboard)
  - `/interview`
  - a live `/interview/:id` (reached through the setup UI, as `interview.spec` does)
  - `/interview/:id/report`, for a session started, answered and finished through the API, then opened in the browser
  - `/english/writing`
  - `/english/writing/:id`, for a submission made through the API
  - `/english/speaking`
  - `/flashcards`, with at least one due card created through the API
  - `/profile`
  - an unknown route (404)
- **Extra states**, checked with axe at 1440 px and by the reduced-motion check:
  - the End Session dialog open;
  - a report accordion open;
  - a flipped flashcard;
  - the Writing feedback on its second tab;
  - recording in progress (VoiceDock waveform and pulse), using the fake microphone;
  - **held states**, frozen by the test's own `page.route` (delay the request until the check is done, or answer it with an error), so they stay on screen without fixed sleeps:
    - `PreparingDialog` (delay `POST /interviews/start`);
    - the transcript's AI-thinking state (delay `POST /interviews/{id}/answer`);
    - the Dashboard skeleton and Dashboard error (delay, then fail `GET /dashboard...`);
    - the report's loading and error states;
    - Writing prompt loading and its error;
    - the Speaking grading state;
  - the graded Speaking result, including its own feedback tabs (`GradingPanel`). The fake Gemini gains a reply for the Speaking evaluation schema (`transcript`, `summary`, `criteria`, …), with a test in `e2e/fake_gemini/test_server.py` like the others.
- **Assertions** per route and width:
  - axe with tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` reports **no violations**;
  - `scrollWidth <= innerWidth`.
  - **Field borders**: for every visible text input, textarea, select, `role="radio"` and toggle-group button, the computed border colour has at least 3:1 contrast against the nearest opaque background behind the control. A small helper in the spec walks up the ancestors to find that background.
- **A failure message names the rule, the element and the route**, so CI output is readable.
- **Rule exclusions** are allowed only with:
  - a comment in the spec giving the reason;
  - a line in this doc's "Accepted exceptions" section (empty at the start).

### New spec: `e2e/tests/keyboard.spec.js`

These run with keyboard input only; no mouse clicks.
- **Navigation:** Tab to the skip link and activate it, so focus lands in `main`. Move between all sidebar links at 1440 px and at 360 px.
- **Writing:** pick Tech Daily Standup, type the essay, reach Evaluate with AI and press Enter, then move between feedback tabs with the arrow keys.
- **Flashcards:** Space flips the card, and 1–4 rate it (the existing shortcuts).
- **Interview room:** open End Session, check focus is inside the dialog, then press Esc. The dialog closes and focus returns to End Session.
- **Interview setup:** with `POST /interviews/start` held, press Esc in `PreparingDialog`. The request is cancelled, the dialog closes, and focus returns to Start session.
- **Focus indicator:** on every focused element along the way, the computed `outline-style` is not `none`, or a box-shadow ring is present.

### Reduced-motion check

This sits in `a11y.spec.js`, using a context with `reducedMotion: 'reduce'`. After each route settles, `document.getAnimations()` has no running animation with infinite iterations or a duration over 0.01 ms. This catches spinners, waveforms and pulses.

### Vitest

- State tests for every gap the table above turns up.
- A test for the setup page's profile-failure notice.
- A test for the dialog focus return.
- A test for tab arrow-key movement.

### CI

The two new specs run in the existing `e2e` job, with no workflow change, because they live in `e2e/tests/`.

## Non-goals

- A phone-first layout, a menu drawer, or touch gestures.
- The Profile screen's content (#88).
- WCAG AAA, or a light theme.
- Translating the UI.
- Manual screen-reader testing (NVDA/VoiceOver). The user may do it; this issue doesn't require it.

## Anti-goals

These would make the work a failure even if every check passes:
- Getting to green by turning off axe rules, or by adding `aria-*` attributes that hide real problems, such as `aria-hidden` on content people need.
- Visibly restyling the dark theme beyond the contrast and focus fixes.
- Breaking any existing Vitest or e2e test, or making the e2e run flaky.

## Constraints

- **Styling:** Tailwind utility classes, `cn()`, and the existing tokens. Global CSS goes only in `index.css`.
- **Copy:** English, except AI errors (Vietnamese, from #37).
- **Tests:** written first (TDD), as in earlier issues.
- **Specs:** run against the e2e stack (fake Gemini, ports 5174/8001), use `workers: 1` and no fixed sleeps, and must stay green three runs in a row.

## Left to the builder

- Exact replacement shades, as long as each ratio is met.
- How the focus ring is built (outline or ring utility), within the 3:1 rule.
- How to structure the top icon row below 768 px, within the rule above.
- Which helper writes the API-seeded data the a11y spec needs. It may reuse `e2e/tests/helpers.js`.

## Accepted exceptions

None yet.
