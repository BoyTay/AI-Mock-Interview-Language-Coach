# Dashboard wiring design (issue #35)

**Intent:** the Dashboard (`frontend/src/pages/Dashboard.jsx`, design `design/Main.dc.html`) and the sidebar streak widget still show sample data from `frontend/src/mocks/dashboard.js` and constants in `Sidebar.jsx`. Issue #34 shipped `GET /api/v1/dashboard/stats` (spec `2026-12-01-dashboard-stats-design.md`). This issue replaces the sample data with that API, adds loading, empty and error states, and makes "View Feedback" open the right report.

## Goals

1. Metric cards, radar, weekly chart, recent sessions and the sidebar streak all come from `/dashboard/stats`.
2. A skeleton while the first load is in flight.
3. An empty state for a new user with no sessions.
4. "View Feedback" opens the interview report for interviews and a new read-only page for Writing submissions.
5. Both charts keep a text alternative for screen readers, built from the real data, including missing values.

## Non-goals

- Reviewing a past Speaking submission. There is no backend endpoint to fetch one, and no page to show it. A follow-up issue covers it.
- Backend changes. The API is used as it is.
- Changing the design's layout or colours.

## Anti-goals

- **Gaps shown as zeros.** A week with no data, or a radar axis with no data, must not read as a score of 0, in the chart or in its text alternative.
- **Sidebar and Dashboard disagreeing.** Both read the same response.
- **A skeleton flash on every page change.** After the first load, a refetch keeps the old numbers on screen until the new ones arrive.
- **Losing the user's Writing draft** when they open a past submission.

## Approaches (decided with the user)

**Scope of "View Feedback": B, chosen.** Interviews and Writing open their reports, and the Speaking button is disabled with a "coming soon" note. Rejected: A, all three (needs a new backend endpoint and a Speaking review view, about twice the work); C, only interviews get a button.

**Viewing a past Writing submission: W1, chosen.** A new read-only page at `/english/writing/:submissionId`. Rejected: W2, `WritingCoach` loads `?submission=id` into the editor. W2 would overwrite the saved draft, leave the timer running, and leave "Evaluate" clickable on an old essay.

**Sharing the stats: D2, chosen.** `AppShell` fetches once and passes the result to both the Sidebar and the Dashboard through a context. It fetches again on every route change, so the streak and numbers are current after practice on another page. Rejected: D1, each component fetches on its own (two identical requests on the Dashboard, and the two can disagree).

## Design

### Data loading

- `api/dashboard.js`: `fetchDashboardStats()` calls `GET /dashboard/stats`.
- `useDashboardStats()` hook, used once in `AppShell`. It returns `{ status, data, error, refetch }`, where `status` is `loading` | `ready` | `error`.
  - It fetches on mount and whenever `location.pathname` changes.
  - A response that arrives after a newer request has started is ignored.
  - A refetch keeps the previous `data` while it runs. If the refetch fails and there is previous data, the old data stays and no error is shown. The error state is used only when there is nothing to show.
- `DashboardStatsContext` carries the hook's value. Sidebar and Dashboard read it with a small `useDashboardStatsContext()` helper.
- `mocks/dashboard.js` is deleted. Tests use their own fixtures.

### Formatting (pure functions in `utils/dashboard.js`, unit-tested)

- **Total Mock Sessions:** value `sessions.total`. The sub-line reads `+6 sessions vs last week`, `−2 sessions vs last week`, or `Same as last week`, using `1 session` for a delta of ±1. Emerald for a positive delta, rose for negative, slate for zero.
- **Avg Technical Score:** value `tech_score.average` with a trailing `.0` dropped (76.0 → `76`, 76.4 → `76.4`), unit `/ 100`. Sub-line `+4.2 pts vs last week`, coloured as above. With no average, the value is `—` and the sub-line `No interviews yet`. With an average but `delta` null, the sub-line is `No data from last week` in slate.
- **Estimated English Band:** value `english_band.band` with one decimal, progress bar `percent`. Sub-line `Target band 7.0`, or `No target set` when `target` is null. With no band, the value is `—`, the bar is empty, and the sub-line is `No English practice yet`.
- **Due Flashcards Today:** value `due_cards`, link `Start review →` to `/flashcards` (unchanged).
- **Recent sessions row:**
  - Type label from `title`, dot colour by `kind`: `INTERVIEW` indigo, `WRITING` sky, `SPEAKING` violet.
  - Score: `84 / 100` for `POINTS`, `Band 6.5` for `BAND`. The badge tone uses the existing `utils/tone.js` (`scoreTone` for points; for bands, ≥7 green, ≥6 amber, else red, matching `bandColor`).
  - Date: `Oct 17, 2026` (`en-US`, month short, local time).
- **Weekly chart x-axis:** the Monday of each week as `Oct 12`.

### Dashboard page states

- **Loading (first load, no data):** a skeleton in the same layout: 4 card blocks, 2 chart blocks, and 6 table rows. The page has `aria-busy="true"` and a visually hidden "Loading dashboard" status.
- **Error (no data):** a card that says the dashboard couldn't load, with a "Try again" button that calls `refetch`.
- **Empty (`sessions.total === 0`):** the metric cards still show (0 sessions, `—` for the score and the band, and the real due-card count, since a new user may already have cards). The charts and the table are replaced by one card: "No practice yet". It explains that the charts fill in after the first session, and has two links: "Start a mock interview" (`/interview`) and "Write an essay" (`/english/writing`).
- **Ready:** the current layout, fed by the API.

### Charts

- **Radar:** a `null` axis is plotted at 0 so the shape still closes, and its tick label gets ` (no data)`. The text alternative says `Grammar/Vocab no data yet` instead of a number. Target stays `radar.target`.
- **Weekly chart:** `null` points leave a gap (`connectNulls={false}`), with no dot. The y-axis starts at 40, as in the design, or at the nearest multiple of 20 below the smallest value if one is lower than 40.
- **Text alternative:** for each series, `went from X to Y over N weeks`, using the first and last non-null weeks. A series with a single week reads `was X in the week of Oct 12`, and an empty series reads `has no scores in the last 8 weeks`.
- A chart whose series are all null still renders its axes and its text alternative. The empty-state card only replaces the charts when there are no sessions at all.

### "View Feedback"

- `INTERVIEW`: a link to `/interview/:id/report`.
- `WRITING`: a link to `/english/writing/:id`.
- `SPEAKING`: a disabled button, with visible helper text on hover/focus through `title`, and a visually hidden "Speaking feedback review is coming soon" in its accessible description.
- Links keep the existing button styling.

### Writing review page

- Route `english/writing/:submissionId`, component `pages/WritingReview.jsx`. React Router ranks it apart from `english/writing`, so the existing page is unchanged.
- It loads `GET /english/writing/{id}` through a new `fetchWritingSubmission(id)` in `api/writing.js`.
- Layout, reusing what `WritingCoach` already has:
  - Left: task label (`IELTS Writing Task 2` or `Tech Daily Standup`), the submission date, the prompt topic, and the essay as read-only text with its word count.
  - Right: `BandSummary` and `FeedbackTabs`, built with the existing `toGrading` logic (moved somewhere both pages can import), and `submissionId` passed so new flashcards keep their source.
  - Top: a link "Write a new essay →" to `/english/writing`.
- States: a skeleton while loading. A 404 shows "We couldn't find this submission" with a link back to `/english/writing`. Other errors show the same `describeError` message with "Try again".
- It never reads or writes the `writing-draft:*` localStorage keys.

### Sidebar streak

- `Sidebar` reads `streak` from the context instead of the constants.
- Until data arrives (or if it never does), the widget shows `–` in place of the day count and all 7 bars empty, with no "0 Day Streak" claim.

### Follow-up

- Open a GitHub issue for reviewing a past Speaking submission (backend `GET /english/speaking/{id}` and a read-only page). The disabled button's note points at it.

## Tests (Vitest + Testing Library)

- `utils/dashboard.test.js`: every formatting rule above, including null and ±1 cases.
- `useDashboardStats`: the first load, a refetch on route change keeps old data, a stale response is ignored, and an error with and without previous data.
- Dashboard page: skeleton, error with retry, empty state, and ready state rendered from a fixture.
- Charts: a text alternative with null values, gaps, and the y-axis floor.
- Recent sessions: link targets per kind, and the disabled Speaking button.
- Writing review page: loaded, 404, and the draft left untouched.
- Sidebar: the streak from the context, and the placeholder before data.
- The existing tests that import `mocks/dashboard.js` move to fixtures.

## Left to the builder

- File names for the context and the skeleton components.
- Where `toGrading` moves to.
- Exact skeleton styling, within the existing `Card` and slate palette.
