# Dashboard Wiring Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Dashboard's and sidebar streak's sample data with `GET /api/v1/dashboard/stats`, add loading/empty/error states, and make "View Feedback" open the interview report or a new read-only Writing review page.

**Architecture:** `AppShell` wraps its children in a `DashboardStatsProvider` that fetches the stats once and again on every pathname change; the Sidebar and the Dashboard read the same value from context. Pure formatting helpers in `utils/dashboard.js` turn the raw API numbers into display strings. A new route `/english/writing/:submissionId` shows a past Writing submission read-only, reusing `BandSummary` and `FeedbackTabs`.

**Tech Stack:** React 18, React Router 6, axios, Recharts 2, Tailwind, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-02-dashboard-wiring-design.md` (API shape: `docs/superpowers/specs/2026-12-01-dashboard-stats-design.md`, section "Response").

## Global Constraints

- Frontend only. No backend changes.
- All commands run from `frontend/`. Test: `npx vitest run <path>`. Full suite: `npx vitest run`. Build: `npx vite build`.
- Known failure on `main` before this work: `src/components/layout/ModeSwitch.test.jsx > clicking English Coach navigates to the English page` (network error in jsdom). Not in scope; it must not get worse, and no new failures may appear.
- Missing data is never shown as 0: `null` checks use `== null`, never truthiness (an average of `0` displays `0`).
- The minus sign in deltas is U+2212 `−`.
- Colours stay within the existing palette: positive emerald-400, negative rose-400, neutral slate-400.
- Copy is English, as in the rest of the UI.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **A date-only week string shifts a day in time zones west of UTC.** `new Date('2026-10-12')` is UTC midnight, so it reads as Oct 11 in America. `formatWeek` must split the string, not parse it. Pinned in Task 1.
2. **A score of exactly 0, or a count of 0.** It must show `0`, not `—`. Pinned in Task 1 (`toMetrics` with `average: 0`, `due_cards: 0`).
3. **Navigating quickly between pages.** A slow earlier response must not overwrite a newer one. Pinned in Task 2.
4. **One chart series empty while the other has data.** The chart renders, and the text alternative describes each series on its own terms. Pinned in Task 3.
5. **Decimal scores in the recent table.** `84.5` → `84.5 / 100`, a band of `6` → `Band 6.0`. Pinned in Task 1.

---

## File map

| File | Responsibility |
|---|---|
| `src/utils/dashboard.js` (new) | Pure formatting: metric cards, recent rows, dates, chart text and y-floor |
| `src/utils/tone.js` | Gains `bandTone` |
| `src/api/dashboard.js` (new) | `fetchDashboardStats()` |
| `src/hooks/useDashboardStats.js` (new) | Fetch, refetch on pathname change, stale guard |
| `src/components/layout/DashboardStatsContext.jsx` (new) | Context, provider, consumer hook |
| `src/components/layout/AppShell.jsx`, `Sidebar.jsx`, `StreakWidget.jsx` | Provider placement, streak from context, placeholder |
| `src/components/dashboard/*` | Charts take nulls; cards and table take props; new skeleton and empty state |
| `src/pages/Dashboard.jsx` | Chooses loading / error / empty / ready |
| `src/pages/WritingReview.jsx` (new), `src/routes.jsx`, `src/api/writing.js`, `src/utils/grading.js`, `src/pages/WritingCoach.jsx` | Read-only Writing review |
| `src/test/setup.js`, `src/test/fixtures/dashboardStats.js` (new) | Default API mock, shared fixtures |
| `src/mocks/dashboard.js` | Deleted |

---

### Task 1: Formatting helpers

**Files:**
- Create: `src/utils/dashboard.js`, `src/utils/dashboard.test.js`, `src/test/fixtures/dashboardStats.js`
- Modify: `src/utils/tone.js`, `src/utils/tone.test.js`

**Interfaces:**
- Produces (all in `utils/dashboard.js`):
  - `formatNumber(n: number) -> string`: one decimal at most, trailing `.0` dropped (`76` → `'76'`, `76.4` → `'76.4'`).
  - `formatSessionDate(iso: string) -> string`: `'2026-10-17T09:12:00'` → `'Oct 17, 2026'` (`en-US`, `month: 'short'`, local time).
  - `formatWeek(isoDate: string) -> string`: `'2026-10-12'` → `'Oct 12'`, built from the split year/month/day.
  - `toMetrics(stats) -> Metric[]`, where `Metric = { key, title, value, unit?, progress?, sub?, trend?, link? }`, `trend ∈ 'up' | 'down' | 'flat'`. Keys and titles in order: `sessions` "Total Mock Sessions", `tech` "Avg Technical Score", `band` "Estimated English Band", `due` "Due Flashcards Today".
  - `toRecentRows(recent) -> Row[]`, where `Row = { key, kind, type, topic, score, tone, date, href }`. `href` is `null` for `SPEAKING`.
  - `chartFloor(values: (number|null)[]) -> number`: 40, or the nearest multiple of 20 at or below the smallest non-null value when that is under 40.
- Produces in `utils/tone.js`: `bandTone(band) -> 'g'|'a'|'r'` (≥7 `g`, ≥6 `a`, else `r`).
- Produces `test/fixtures/dashboardStats.js`: `STATS` (the spec's example response, values copied exactly, with `recent` holding 6 rows: `INTERVIEW` id 41 score 84.0, `WRITING` id 7 band 6.5, `SPEAKING` id 3 band 7.0, `INTERVIEW` id 40 score 62.0, `WRITING` id 6 band 5.5, `SPEAKING` id 2 band 6.0) and `EMPTY_STATS` (total 0, every average null, `due_cards: 3`, `streak.days: 0`, all-false week, radar all null, weekly all null, `recent: []`).

- [ ] **Step 1: Write the failing tests** in `utils/dashboard.test.js` and `utils/tone.test.js`. The cases and expected values:

```js
// toMetrics: sessions sub-line
expect(subOf({ sessions: { total: 48, delta: 6 } })).toEqual({ text: '+6 sessions vs last week', trend: 'up' })
expect(subOf({ sessions: { total: 48, delta: 1 } })).toEqual({ text: '+1 session vs last week', trend: 'up' })
expect(subOf({ sessions: { total: 48, delta: -2 } })).toEqual({ text: '−2 sessions vs last week', trend: 'down' })
expect(subOf({ sessions: { total: 48, delta: 0 } })).toEqual({ text: 'Same as last week', trend: 'flat' })
// tech card
tech({ average: 76.0, delta: 4.2 })   // value '76', unit '/ 100', sub '+4.2 pts vs last week', trend 'up'
tech({ average: 76.4, delta: -1.5 })  // value '76.4', sub '−1.5 pts vs last week', trend 'down'
tech({ average: 70, delta: null })    // sub 'No data from last week', trend 'flat'
tech({ average: null, delta: null })  // value '—', sub 'No interviews yet', trend 'flat'
tech({ average: 0, delta: 0 })        // value '0', sub 'Same as last week'
// band card
band({ band: 6.5, percent: 72, target: 7.0 })  // value '6.5', unit 'IELTS', progress 72, sub 'Target band 7.0'
band({ band: 6, percent: 67, target: null })   // value '6.0', sub 'No target set'
band({ band: null, percent: null, target: 7 }) // value '—', progress 0, sub 'No English practice yet'
// due card
due(0)   // value '0', unit 'cards', link { to: '/flashcards', label: 'Start review →' }
// recent rows
toRecentRows([{ kind: 'INTERVIEW', id: 41, title: 'Tech Interview', topic: 'Java', score: 84.5, scale: 'POINTS', created_at: '2026-11-30T09:12:00' }])
  // → [{ key: 'INTERVIEW-41', kind: 'INTERVIEW', type: 'Tech Interview', topic: 'Java', score: '84.5 / 100', tone: 'g', date: 'Nov 30, 2026', href: '/interview/41/report' }]
// WRITING id 7 score 6 BAND → score 'Band 6.0', tone 'a', href '/english/writing/7'
// SPEAKING id 3 score 5.5 BAND → score 'Band 5.5', tone 'r', href null
// dates
expect(formatWeek('2026-10-12')).toBe('Oct 12')
expect(formatSessionDate('2026-10-17T09:12:00')).toBe('Oct 17, 2026')
// chart floor
expect(chartFloor([58, null, 81])).toBe(40)
expect(chartFloor([35, 70])).toBe(20)
expect(chartFloor([null, null])).toBe(40)
expect(chartFloor([0])).toBe(0)
// tone.js
expect(bandTone(7)).toBe('g'); expect(bandTone(6.5)).toBe('a'); expect(bandTone(5.5)).toBe('r')
```

`subOf`, `tech`, `band`, `due` are local test helpers that build a full `stats` from `STATS` with one part overridden and pick the matching card from `toMetrics`.

- [ ] **Step 2: Run `npx vitest run src/utils/dashboard.test.js src/utils/tone.test.js`.** Expected: FAIL (module not found / `bandTone` not a function).

- [ ] **Step 3: Implement `utils/dashboard.js`, `bandTone`, and the fixtures.** The point score's tone uses the existing `scoreTone`; the band score's tone uses `bandTone`. Bands always show one decimal (`toFixed(1)`); points use `formatNumber`.

- [ ] **Step 4: Run the same command.** Expected: PASS.

- [ ] **Step 5: Commit** `Add dashboard formatting helpers and fixtures`.

---

### Task 2: Shared stats loading and the sidebar streak

**Files:**
- Create: `src/api/dashboard.js`, `src/hooks/useDashboardStats.js`, `src/hooks/useDashboardStats.test.jsx`, `src/components/layout/DashboardStatsContext.jsx`
- Modify: `src/components/layout/AppShell.jsx`, `src/components/layout/Sidebar.jsx`, `src/components/layout/StreakWidget.jsx`, `src/components/layout/Sidebar.test.jsx`, `src/test/setup.js`

**Interfaces:**
- Consumes: `STATS` from Task 1's fixtures.
- Produces:
  - `fetchDashboardStats() -> Promise<Stats>`: `api.get('/dashboard/stats')`, returns `data`.
  - `useDashboardStats(fetcher = fetchDashboardStats) -> { status: 'loading'|'ready'|'error', data: Stats|null, error: unknown|null, refetch: () => void }`. It must be called under a router (it uses `useLocation`).
  - `DashboardStatsContext` (exported, so tests can supply a value), `DashboardStatsProvider({ children })`, `useDashboardStatsContext()`. The context's default value is `{ status: 'loading', data: null, error: null, refetch: () => {} }`, so a component rendered without the provider shows its loading look.
  - `StreakWidget({ days: number|null, week: boolean[]|null, collapsed })`.
- `src/test/setup.js` gains a default mock so that every test rendering the shell makes no network call:

```js
vi.mock('@/api/dashboard', () => ({ fetchDashboardStats: vi.fn(() => new Promise(() => {})) }))
```

Tests that need data call `fetchDashboardStats.mockResolvedValue(...)` in their own `beforeEach`.

- [ ] **Step 1: Write the failing tests.**
  - `useDashboardStats.test.jsx` renders a probe component that prints `status` and `data?.sessions.total`, inside a `MemoryRouter` with a `Link` to `/other`. It passes a `vi.fn()` fetcher.
    - `starts loading, then ready with data`: the fetcher resolves `STATS`. The probe first shows `loading`, then `ready` and `48`.
    - `refetches on navigation and keeps the old data meanwhile`: the second call returns a pending promise. After clicking the link, the fetcher has been called twice and the probe still shows `ready` and `48`.
    - `ignores a response that arrives after a newer one`: the first call resolves late with `total: 1`, the second resolves at once with `total: 2`. The probe ends at `2`.
    - `error with no data`: the fetcher rejects. Status is `error`. Calling `refetch` (a probe button) with a resolving fetcher gives `ready`.
    - `error after data keeps the data`: the first call resolves `STATS`, the second rejects. Status stays `ready` and the probe shows `48`.
  - `Sidebar.test.jsx` adds:
    - `streak comes from the dashboard stats`: render `Sidebar` inside `DashboardStatsContext.Provider` with `{ status: 'ready', data: STATS }`. Expect the text `14 Day Streak`, and 6 elements with `data-filled="true"`.
    - `shows a placeholder before the stats arrive`: render without a provider. Expect `– Day Streak`, and every bar `data-filled="false"`.

- [ ] **Step 2: Run `npx vitest run src/hooks/useDashboardStats.test.jsx src/components/layout/Sidebar.test.jsx`.** Expected: FAIL.

- [ ] **Step 3: Implement.**
  - Stale guard: keep a request counter in a ref. Apply a result only if its number is still the latest.
  - `status` becomes `error` only when `data` is null.
  - `AppShell` wraps its whole tree in `DashboardStatsProvider`.
  - `Sidebar` drops `STREAK_DAYS` and `STREAK_WEEK` and passes `data?.streak.days ?? null` and `data?.streak.week ?? null`.
  - `StreakWidget` renders `–` for a null `days` (both the expanded and the collapsed form) and 7 empty bars for a null `week`.

- [ ] **Step 4: Run the same command, then the shell tests** `npx vitest run src/components/layout src/routes.test.jsx src/App.test.jsx`. Expected: PASS, apart from the known `ModeSwitch` failure.

- [ ] **Step 5: Commit** `Load dashboard stats once in the app shell; show the real streak`.

---

### Task 3: Charts handle missing data

**Files:**
- Modify: `src/components/dashboard/CompetencyRadar.jsx`, `src/components/dashboard/ScoreProgression.jsx`, `src/components/dashboard/charts.test.jsx`, `src/utils/dashboard.js`

**Interfaces:**
- Consumes: `chartFloor`, `formatWeek`, `formatNumber` from Task 1.
- Produces: `describeSeries(values: (number|null)[], weeks: string[]) -> string` and `describeRadar(labels: string[], current: (number|null)[]) -> string` in `utils/dashboard.js`; `CompetencyRadar({ labels, current: (number|null)[], target })` (unchanged signature) and `ScoreProgression({ weeks: string[], tech: (number|null)[], english: (number|null)[] })` (gains `weeks`).

- [ ] **Step 1: Rewrite `charts.test.jsx`** against `STATS` and inline arrays, dropping the `mocks/dashboard` import. Assertions:
  - The radar, with `current: [72, 85, 68, 74, null]`, has the accessible name `Radar chart. Backend Architecture 72, Database & SQL 85, Problem Solving 68, English Fluency 74, Grammar/Vocab no data yet, out of 100.` The text `Grammar/Vocab (no data)` is present, and the legend still shows `Target (80)`.
  - The line chart, given `STATS.weekly` (with a null tech week and a null English week), has the name `Line chart of weekly scores. Technical interviews went from 58 to 81 over 8 weeks. English writing went from 52 to 72 over 8 weeks.`
  - `describeSeries([null, 70, null], weeks)` → `'was 70 in the week of Oct 19'`. `describeSeries([null, null], weeks)` → `'has no scores in the last 8 weeks'`. `describeSeries([null, 60, 64, null], weeks)` → `'went from 60 to 64 over 2 weeks'`.
  - A line chart with `tech` all null and `english: [50, 60]` renders, and its name reads `Technical interviews has no scores in the last 8 weeks. English writing went from 50 to 60 over 2 weeks.` (the start of the name is unchanged).
  - The x-axis shows `Oct 12` for `weeks[0] = '2026-10-12'` (`screen.getByText('Oct 12')`).

- [ ] **Step 2: Run `npx vitest run src/components/dashboard/charts.test.jsx src/utils/dashboard.test.js`.** Expected: FAIL.

- [ ] **Step 3: Implement.**
  - Radar data uses `current[i] ?? 0`, and the subject label gets ` (no data)` when the value is null.
  - The line chart's x data uses `formatWeek(weeks[i])`.
  - `YAxis domain={[floor, 100]}`, with ticks every 20 from `floor`, where `floor = chartFloor([...tech, ...english])`.
  - `Line` keeps nulls as gaps (`connectNulls={false}`, the Recharts default).
  - Numbers in the text use `formatNumber`. The "over N weeks" count runs from the first non-null week to the last, inclusive.

- [ ] **Step 4: Run the same command.** Expected: PASS.

- [ ] **Step 5: Commit** `Show missing chart data as gaps, with matching text alternatives`.

---

### Task 4: Metric cards and recent sessions take real data

**Files:**
- Modify: `src/components/dashboard/MetricCards.jsx`, `src/components/dashboard/RecentSessions.jsx`, `src/components/dashboard/dashboard.test.jsx`

**Interfaces:**
- Consumes: `toMetrics`, `toRecentRows` output shapes from Task 1.
- Produces: `MetricCards({ metrics: Metric[] })` and `RecentSessions({ rows: Row[] })`.

- [ ] **Step 1: Rewrite `dashboard.test.jsx`** with `toMetrics(STATS)` and `toRecentRows(STATS.recent)`, rendering inside `MemoryRouter`. Assertions:
  - The four titles are present. The values `48`, `76`, `6.5` and `23` are present, along with `Target band 7.0`.
  - `+6 sessions vs last week` has class `text-emerald-400`. Re-rendered with `delta: -2`, `−2 sessions vs last week` has `text-rose-400`, and with `delta: 0`, `Same as last week` has `text-slate-400`.
  - The `Start review →` link points to `/flashcards`.
  - The table keeps the five column headers and 6 body rows.
  - In the interview row, `getAllByRole('link', { name: 'View Feedback' })` includes one with `href` `/interview/41/report` (use the fixture's id). The writing row's link points to `/english/writing/<id>`.
  - The speaking rows have a `button` named `View Feedback` that is `toBeDisabled()`, with the accessible description `Speaking feedback review is coming soon` (`toHaveAccessibleDescription`).
  - Badge tones: `84 / 100` has `text-emerald-400`, `62 / 100` has `text-amber-400`, and `Band 5.5` has `text-rose-400`.

- [ ] **Step 2: Run `npx vitest run src/components/dashboard/dashboard.test.jsx`.** Expected: FAIL.

- [ ] **Step 3: Implement.**
  - `MetricCards` maps over `metrics` and picks the sub-line colour from `trend`: `up` emerald-400, `down` rose-400, `flat` slate-400.
  - `RecentSessions` uses `row.key` as the React key.
  - The dot colour comes from `kind`: `INTERVIEW` indigo-400, `WRITING` sky-400, `SPEAKING` violet-400.
  - The action cell is a `Link` with the current button classes when `href` is set. Otherwise it is a disabled `button` with `title="Speaking feedback review is coming soon"` and `aria-describedby` pointing to a `sr-only` span with the same text (ids unique per row).

- [ ] **Step 4: Run the same command.** Expected: PASS.

- [ ] **Step 5: Commit** `Feed metric cards and recent sessions from the stats API; link View Feedback`.

---

### Task 5: Dashboard page states

**Files:**
- Create: `src/components/dashboard/DashboardSkeleton.jsx`, `src/components/dashboard/DashboardEmpty.jsx`, `src/pages/Dashboard.test.jsx`
- Modify: `src/pages/Dashboard.jsx`
- Delete: `src/mocks/dashboard.js` (confirm with `grep -r "mocks/dashboard" src` that nothing still imports it)

**Interfaces:**
- Consumes: `useDashboardStatsContext` (Task 2); `toMetrics`, `toRecentRows` (Task 1); components from Tasks 3–4.

- [ ] **Step 1: Write `pages/Dashboard.test.jsx`.** Render `Dashboard` in a `MemoryRouter` inside `DashboardStatsContext.Provider` with each value:
  - `{ status: 'loading', data: null }`:
    - The `Dashboard` h1 is present.
    - `getByRole('status')` has the text `Loading dashboard`.
    - The main wrapper has `aria-busy="true"`.
    - The text `Competency radar` is absent.
  - `{ status: 'error', data: null, refetch }`:
    - The text `Couldn't load your dashboard.` is present.
    - Clicking `Try again` calls `refetch` once.
  - `{ status: 'ready', data: EMPTY_STATS }`:
    - The heading `No practice yet` is present.
    - The links `Start a mock interview` (`/interview`) and `Write an essay` (`/english/writing`) are present.
    - The metric value `3` (due cards) is present, and `—` appears twice (score and band).
    - `Competency radar` and `Recent Practice Sessions` are absent.
  - `{ status: 'ready', data: STATS }`:
    - `Competency radar`, `Weekly score progression` and `Recent Practice Sessions` are present.
    - `aria-busy` is not `"true"`.

- [ ] **Step 2: Run `npx vitest run src/pages/Dashboard.test.jsx`.** Expected: FAIL.

- [ ] **Step 3: Implement.**
  - **Loading:** the `PageHeader` stays in place. Below it, `DashboardSkeleton` lays out 4 card blocks, 2 chart blocks and a 6-row table block using `Card` and `animate-pulse` on `bg-slate-800` bars (`motion-reduce:animate-none`), plus a `role="status"` `sr-only` "Loading dashboard".
  - **Error:** a `Card` with "Couldn't load your dashboard." and the line "Check that the server is running, then try again.", plus a `Try again` button.
  - **Empty:** shown when `data.sessions.total === 0`. `DashboardEmpty` is a `Card` with an h2 `No practice yet`, the line "Your charts and recent sessions will appear here after your first session.", and the two links styled like the existing primary/secondary buttons.

- [ ] **Step 4: Run the full suite** with `npx vitest run`. Expected: PASS, apart from the known `ModeSwitch` failure. Also check the `mocks/dashboard` grep: it should find nothing.

- [ ] **Step 5: Commit** `Show the dashboard's loading, error and empty states; drop the sample data`.

---

### Task 6: Read-only Writing review page

**Files:**
- Create: `src/pages/WritingReview.jsx`, `src/pages/WritingReview.test.jsx`
- Modify: `src/api/writing.js`, `src/utils/grading.js`, `src/utils/grading.test.js`, `src/pages/WritingCoach.jsx`, `src/routes.jsx`, `src/routes.test.jsx`

**Interfaces:**
- Produces:
  - `fetchWritingSubmission(id) -> Promise<WritingSubmissionOut>`: `api.get(`/english/writing/${id}`)`.
  - `toGrading(result, essay)`: moved unchanged from `WritingCoach.jsx` into `utils/grading.js` and exported. `WritingCoach` imports it from there.
  - `WRITING_TASK_LABELS = { IELTS_TASK2: 'IELTS Writing Task 2', TECH_STANDUP: 'Tech Daily Standup' }` in `utils/grading.js`. Unknown types show the raw `task_type`.
  - Route `{ path: 'english/writing/:submissionId', element: <WritingReview /> }`.

- [ ] **Step 1: Write the failing tests.** `WritingReview.test.jsx` mocks `fetchWritingSubmission` and renders through `createMemoryRouter(routes, { initialEntries: ['/english/writing/7'] })`. Its fixture is a full `WritingSubmissionOut`: `task_type 'IELTS_TASK2'`, `created_at '2026-11-29T10:52:02'`, `overall_band 6.5`, at least one sentence correction and one upgraded vocab item.
  - **loaded:**
    - The h1 `Writing feedback` is present.
    - The text `IELTS Writing Task 2`, `Nov 29, 2026`, the prompt topic and the essay text are present.
    - The band summary shows `6.5`.
    - The link `Write a new essay →` points to `/english/writing`.
    - `fetchWritingSubmission` was called with `'7'`.
    - No `textarea` is present.
  - **draft untouched:** set `localStorage['writing-draft:ielts'] = 'my draft'` before rendering, then assert it still equals `'my draft'` after the page loads.
  - **404:** reject with `{ response: { status: 404 } }`. Expect `We couldn't find this submission` and a link `Back to Writing Coach` to `/english/writing`.
  - **other error, then retry:** reject with `{}` once. Expect `Couldn't load this submission. Check your connection and try again.`. Then click `Try again` with a resolving mock, and the essay text appears.
  - **routes.test.jsx:** add `['/english/writing/7', 'Writing feedback']` to the heading table. Mock `fetchWritingSubmission` there with a never-settling promise, so the h1 must render while loading.
  - **grading.test.js:** `toGrading(result, essay)` returns `id`, `overall.band` and `criteria` from a fixture. A short test is enough, since the function is moved, not changed.

- [ ] **Step 2: Run `npx vitest run src/pages/WritingReview.test.jsx src/routes.test.jsx src/utils/grading.test.js`.** Expected: FAIL.

- [ ] **Step 3: Implement `WritingReview`.**
  - It reads `submissionId` from `useParams` and loads it with a status of `loading`, `ready`, `not-found` or `error`.
  - The visible h1 `Writing feedback` shows in every state.
  - **Ready layout:** the same two-column flex as `WritingCoach`.
    - Left: a `Card` with the task label, the date (`formatSessionDate` from Task 1), the prompt topic, the essay split into paragraphs on blank lines, and `N words` from `word_count`.
    - Right: `BandSummary` and `FeedbackTabs` from `toGrading(result, result.user_essay)`, with `submissionId={result.id}`.
  - **Loading:** a pulse skeleton in both columns.
  - It must not import `useDraft` or touch `localStorage`.

- [ ] **Step 4: Run the same command, then the whole suite** with `npx vitest run`. Expected: PASS, apart from the known `ModeSwitch` failure.

- [ ] **Step 5: Commit** `Add a read-only page for a past Writing submission`.

---

### Task 7: Follow-up issue and end-to-end check

**Files:** none (unless the check finds a bug, which then goes back to the owning task with a test).

- [ ] **Step 1: Open the follow-up issue.**
  - Run `gh issue create --title "[W5] Xem lại bài Speaking đã nộp từ Dashboard" --label frontend --label backend`.
  - Body:
    - Backend: `GET /english/speaking/{id}`.
    - Frontend: a read-only page like `/english/writing/:id`.
    - Dashboard: the "View Feedback" button for Speaking rows turns into a link.
    - Reference #35.
  - If the `backend` label does not exist, drop that flag.
  - Record the issue number for the PR description.

- [ ] **Step 2: Build.** Run `npx vite build`. Expected: exits 0.

- [ ] **Step 3: Run the app** (`docker compose up -d --build` from the repo root; the database is already at migration `0008`). Then check in the browser at `http://localhost:5173`:
  - The Dashboard first shows the skeleton, then the real numbers.
  - The sidebar streak matches the API: `curl http://localhost:8000/api/v1/dashboard/stats`.
  - "View Feedback" on an interview row opens its report. On a Writing row it opens `/english/writing/<id>` and shows the essay and grading. The Speaking button is disabled.
  - Going to Flashcards and back refreshes the numbers without the skeleton flashing.
  - The browser console has no errors.

- [ ] **Step 4: Report.** Record what was checked and anything that could not be checked. No commit is needed unless a fix was made.
