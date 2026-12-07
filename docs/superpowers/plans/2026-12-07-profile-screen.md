# Profile Screen Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the CV & JD Profile screen from `design/Profile.dc.html`: edit details, upload a CV PDF and read its extracted text.

**Architecture:** A small `api/profile.js` wraps the three existing endpoints. Pure helpers in `utils/profile.js` hold the copy, the error mapping and the goal options. Two cards (`DetailsCard`, `CvCard`) own their own state; `pages/Profile.jsx` loads the profile and passes it down.

**Tech Stack:** React 18, React Router 6, Tailwind, axios, Vitest + Testing Library, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-07-profile-screen-design.md`

## Global Constraints

- No backend changes, no JD field.
- All UI copy in English, exactly as the spec's tables and lines give it.
- Limits: name and role up to 100 characters; CV up to 5 MB (`5 * 1024 * 1024` bytes); `.pdf` only.
- Colours and spacing follow the existing pages (slate-950/900 surfaces, indigo-600 primary button as in `InterviewSetup.jsx:326`, `Card` from `components/common/Card`), with `motion-reduce:` on every animation.
- Run frontend tests with `npx vitest run <path>` from `frontend/` (in Docker: `docker compose run --rm -T --no-deps frontend npx vitest run <path>`; the local Node fails `ModeSwitch.test.jsx` for an unrelated reason).

## Review Focus

- **Choosing the same file twice in a row** (after an error): the second pick must upload again. The input's value is reset after each pick. Test in Task 4.
- **Clicking Save twice quickly:** one `PUT` only. Test in Task 3.
- **The refetch after a successful upload fails:** the card still shows "CV uploaded", with the upload reply's preview and character count, not an error. Test in Task 4.
- **Editing a field and typing the old value back:** the form is clean again ("All changes saved", Save disabled). Test in Task 3.
- **A stored `full_name` of null:** the page opens without the red "Enter your name…" line; it appears only once the field is edited. Test in Task 3.

---

### Task 1: Profile API

**Files:**
- Create: `frontend/src/api/profile.js`, `frontend/src/api/profile.test.js`
- Modify: `frontend/src/api/interview.js:12-15` (replace `fetchProfile` with `export { fetchProfile } from './profile'`), `frontend/src/api/interview.test.js` (move the `fetchProfile` test to `profile.test.js`)

**Interfaces:**
- Produces:
  - `fetchProfile(): Promise<{ id, full_name, target_role, english_target, cv_text, has_cv }>`
  - `updateProfile({ fullName, targetRole, englishTarget }): Promise<same shape>`: `PUT /profile` with `{ full_name, target_role, english_target }`
  - `uploadCv(file: File): Promise<{ char_count, preview }>`: `POST /profile/upload-cv`, `FormData` field `file`, config `{ timeout: UPLOAD_CV_TIMEOUT_MS }`
  - `UPLOAD_CV_TIMEOUT_MS = 60000`

- [ ] **Step 1: Write the failing tests** in `profile.test.js`, spying on `api` like `interview.test.js`:
  - `fetchProfile reads the saved profile`: `get` called with `'/profile'`, returns `data`.
  - `updateProfile sends the fields in API names`: `put` called with `('/profile', { full_name: 'Bao', target_role: 'Java Backend Intern', english_target: 'IELTS 7.0' })`.
  - `uploadCv posts the file as multipart with a long timeout`: `post` called with `'/profile/upload-cv'`, a `FormData` whose `get('file')` is the file, and `{ timeout: 60000 }`.
- [ ] **Step 2:** `npx vitest run src/api/profile.test.js` → FAIL (module not found).
- [ ] **Step 3:** Implement the three functions; re-export `fetchProfile` from `interview.js`.
- [ ] **Step 4:** `npx vitest run src/api` → PASS, including `interview.test.js` and the Session Setup tests (`npx vitest run src/pages/InterviewSetup.test.jsx`).
- [ ] **Step 5:** Commit `Add a profile API module for update and CV upload`.

### Task 2: Profile helpers

**Files:**
- Create: `frontend/src/utils/profile.js`, `frontend/src/utils/profile.test.js`

**Interfaces:**
- Produces:
  - `MAX_CV_BYTES = 5 * 1024 * 1024`
  - `ROLE_SUGGESTIONS = ['Java Backend Intern', 'Python Backend Intern', 'Java/Python Backend Intern']`
  - `ENGLISH_GOALS = ['IELTS 6.5', 'IELTS 7.0', 'IELTS 7.5', 'Tech standup']`
  - `goalOptions(stored: string | null): string[]`: `ENGLISH_GOALS`, plus `stored` appended when it is non-empty and not in the list.
  - `checkCvFile(file: File): string | null`: `'UNSUPPORTED_FILE_TYPE'` unless the name ends in `.pdf` (case-insensitive), else `'FILE_TOO_LARGE'` when `file.size > MAX_CV_BYTES`, else `null`.
  - `describeCvError(codeOrError): { title, message, canRetry }`: accepts a code string or an axios error (code read from `error.response.data.error.code`). The five codes map to the spec's table with `canRetry: false`; anything else gives `{ title: 'Upload failed', message: 'Check your connection and try again.', canRetry: true }`.
  - `formatCharCount(n: number): string`: `2184` → `'2,184 characters'`, `1` → `'1 character'` (`toLocaleString('en-US')`).

- [ ] **Step 1: Write the failing tests:**
  - `goalOptions` returns the four for `'IELTS 7.0'`, `null` and `''`; appends `'IELTS 6.0'` for `'IELTS 6.0'`.
  - `checkCvFile`: `cv.docx` → `'UNSUPPORTED_FILE_TYPE'`; `CV.PDF` of 10 bytes → `null`; `cv.pdf` of `MAX_CV_BYTES + 1` → `'FILE_TOO_LARGE'`; exactly `MAX_CV_BYTES` → `null`.
  - `describeCvError` for each of the five codes returns the spec's exact title and message; `{ response: { data: { error: { code: 'CV_TOO_LONG' } } } }` maps like the string; `new Error('Network Error')` and `{ response: { status: 500 } }` give the "Upload failed" entry with `canRetry: true`.
  - `formatCharCount(2184)` → `'2,184 characters'`; `formatCharCount(1)` → `'1 character'`.
- [ ] **Step 2:** `npx vitest run src/utils/profile.test.js` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** Commit `Add profile helpers: CV checks, error copy and goal options`.

### Task 3: Your details card

**Files:**
- Create: `frontend/src/components/profile/DetailsCard.jsx`, `frontend/src/components/profile/DetailsCard.test.jsx`

**Interfaces:**
- Consumes: `updateProfile` (Task 1); `ROLE_SUGGESTIONS`, `goalOptions` (Task 2); `useTablistKeys(ids, active, onSelect, domIdFor, { upDown: true })`.
- Produces: `<DetailsCard profile={profile} onSaved={(profile) => void} />`. `profile` is the `GET /profile` shape. A `section` labelled by its `h2` "Your details".

Behaviour (spec, "Your details"): saved values are `{ name, role, goal }` from `profile` (`full_name ?? ''`, `target_role`, `english_target ?? ''`). The form is dirty when any trimmed field differs from the saved values. Save calls `updateProfile` with trimmed values, then `onSaved(reply)` and the reply becomes the new saved values. A ref blocks a second request while one is in flight. Labels: "Full name", "Target role", "English goal"; the radiogroup is labelled by the "English goal" text and each chip is `role="radio"` with `aria-checked`, ids `goal-<index>`. Errors: "Enter your name so reports can address you." and "Enter the role you are preparing for.", each shown only when its field is blank and has been edited.

- [ ] **Step 1: Write the failing tests** (render with a fixture profile `{ full_name: 'Pham Quoc Bao', target_role: 'Java Backend Developer', english_target: 'IELTS 7.0', ... }`, `updateProfile` mocked):
  - shows the three fields filled, "All changes saved", and Save changes disabled.
  - editing the name shows "Unsaved changes" and enables Save; Save sends `{ fullName: 'Bao', targetRole: 'Java Backend Developer', englishTarget: 'IELTS 7.0' }` (trimmed from `'  Bao  '`), then shows "Saved just now" and calls `onSaved` with the reply.
  - while saving, the button reads "Saving…"; two quick clicks send one request.
  - a rejected save shows the alert "Couldn't save your changes. Try again.", keeps `'Bao'` in the field and "Unsaved changes".
  - clearing the name shows "Enter your name so reports can address you." and disables Save; same for the role with "Enter the role you are preparing for."
  - typing a name then typing the original back gives "All changes saved" and a disabled Save.
  - `full_name: null` renders no alert on load.
  - clicking the "Python Backend Intern" suggestion fills Target role.
  - chips: "IELTS 7.0" is checked; ArrowRight moves to "IELTS 7.5" and focuses it; `english_target: 'IELTS 6.0'` renders a fifth checked chip "IELTS 6.0".
- [ ] **Step 2:** `npx vitest run src/components/profile/DetailsCard.test.jsx` → FAIL.
- [ ] **Step 3:** Implement following the design's card (`design/Profile.dc.html`, section `DETAILS`), status colours amber-400 / emerald-400.
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** Commit `Add the Your details card to the Profile screen`.

### Task 4: Your CV card

**Files:**
- Create: `frontend/src/components/profile/CvCard.jsx`, `frontend/src/components/profile/CvCard.test.jsx`

**Interfaces:**
- Consumes: `uploadCv` (Task 1); `checkCvFile`, `describeCvError`, `formatCharCount` (Task 2).
- Produces: `<CvCard cvText={string | null} onUploaded={() => Promise<string | null>} />`. `onUploaded` refetches the profile and resolves to the new full `cv_text`, or rejects. A `section` labelled by its `h2` "Your CV".

Behaviour (spec, "Your CV"): view is `empty` | `uploading` | `error` | `filled`, starting at `filled` when `cvText` is non-empty, else `empty`. A hidden file input labelled "Choose PDF file" (`accept="application/pdf,.pdf"`) is opened by "Choose PDF", "Choose another PDF" and "Replace"; its value is reset after each pick. Drop on the zone takes the first file. A pick first runs `checkCvFile`; a code goes straight to `error`. Otherwise `uploading` → `uploadCv` → `onUploaded()`; the filled view shows the returned text, or, if `onUploaded` rejects, the upload reply's `preview` and `char_count`. On failure the view becomes `error` with `describeCvError`; "Try again" (only when `canRetry`) resends the same file; "Keep current CV" (only when a text is stored) returns to `filled` with the old text. The file name shows in the filled row only after an upload in this visit, else "Your CV". Picking and dropping are ignored while uploading.

- [ ] **Step 1: Write the failing tests** (`uploadCv` mocked, files built with `new File(['%PDF-1.4'], 'cv.pdf', { type: 'application/pdf' })`, picked with `userEvent.upload` on the "Choose PDF file" input):
  - `cvText: null` shows "Drop your CV here" and a "Choose PDF" button.
  - `cvText: 'PHAM QUOC BAO\nSKILLS'` shows "Your CV", "20 characters", "Text extracted", and the text in the element labelled "Extracted CV text, scrollable".
  - a pick shows the file name and "Reading your CV. This takes a few seconds." in a `status` until `uploadCv` resolves; then `onUploaded` is called and its resolved text shows with the file name.
  - `onUploaded` rejecting: the filled view shows the reply's `preview` and `formatCharCount(char_count)`.
  - `cv.docx` and a 6 MB `cv.pdf` show "Only PDF files are supported" / "File is larger than 5 MB" in an `alert` without calling `uploadCv`.
  - each server code (`CV_NO_TEXT_LAYER`, `CV_TOO_LONG`, `CV_UNREADABLE`, `UNSUPPORTED_FILE_TYPE`, `FILE_TOO_LARGE`) shows its title; no "Try again" button.
  - a network error shows "Upload failed" and "Try again"; Try again calls `uploadCv` again with the same file.
  - with a stored CV, after an error "Keep current CV" shows the old text; with no stored CV the button is absent.
  - picking the same file twice in a row after an error calls `uploadCv` twice.
  - dropping a file on the zone uploads it.
- [ ] **Step 2:** `npx vitest run src/components/profile/CvCard.test.jsx` → FAIL.
- [ ] **Step 3:** Implement following the design's `EMPTY`, `LOADING`, `ERROR`, `FILLED` blocks; the progress bar is an indeterminate `motion-safe:` animation.
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** Commit `Add the Your CV card with upload states and errors`.

### Task 5: Profile page

**Files:**
- Modify: `frontend/src/pages/Profile.jsx`, `frontend/src/routes.test.jsx` (mock `@/api/profile`'s `fetchProfile` with a never-settling promise, like the others)
- Create: `frontend/src/pages/Profile.test.jsx`

**Interfaces:**
- Consumes: `fetchProfile` (Task 1); `DetailsCard` (Task 3); `CvCard` (Task 4).

Behaviour (spec, "Page states"): `h1` "CV & JD Profile" with the line "The interviewer reads your CV and target role before it writes each question. Keep both current." States `loading` (skeleton of two cards, `aria-busy`, hidden status "Loading profile"), `error` (alert "Couldn't load your profile. Check your connection and try again." and Try again), `ready`. `onSaved` replaces the stored profile; `onUploaded` calls `fetchProfile`, stores the result and resolves to its `cv_text`.

- [ ] **Step 1: Write the failing tests** (render through `createMemoryRouter(routes, { initialEntries: ['/profile'] })`, API mocked):
  - loading shows the status "Loading profile".
  - ready shows both sections ("Your details", "Your CV") with the profile's values.
  - a failed load shows the alert; Try again loads and shows the sections.
  - after an upload, `fetchProfile` is called a second time and the new text shows.
- [ ] **Step 2:** `npx vitest run src/pages/Profile.test.jsx` → FAIL.
- [ ] **Step 3:** Implement; replace `PageHeader` usage with the page's own heading block.
- [ ] **Step 4:** `npx vitest run` (whole suite; in Docker if local Node fails `ModeSwitch`) → PASS, and `npm run build` succeeds.
- [ ] **Step 5:** Commit `Build the Profile screen from the design`.

### Task 6: End-to-end through the screen

**Files:**
- Modify: `e2e/tests/interview.spec.js:10-19`, `e2e/tests/a11y.spec.js`

- [ ] **Step 1:** In `interview.spec.js`, step 1 becomes: `page.goto('/profile')`, `page.getByLabel('Choose PDF file').setInputFiles(<fixtures/cv.pdf>)`, then expect `page.getByLabel('Extracted CV text, scrollable')` to contain `'Java Backend Developer'` (the fixture's heading; check with `make_fixtures.md`). Drop the now-unused imports.
- [ ] **Step 2:** In `a11y.spec.js`, add a test `profile with a CV uploaded` that uploads the fixture the same way, waits for the extracted text, and runs `checkAxe(page, 'profile cv uploaded')`.
- [ ] **Step 3:** `bash e2e/stack.sh up`, then from `e2e/`: `npx playwright test` → all pass; `bash e2e/stack.sh down`.
- [ ] **Step 4:** Commit `Upload the CV through the Profile screen in the end-to-end tests`.
