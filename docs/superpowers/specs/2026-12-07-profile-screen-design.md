# Profile screen design (issue #88)

**Intent:** `frontend/src/pages/Profile.jsx` shows only a heading. The backend already has `GET /profile`, `PUT /profile` and `POST /profile/upload-cv` (#6), and the screen is designed in `design/Profile.dc.html` (#7). This issue builds that screen so a user can upload a CV, read the extracted text, and edit their details from the app. The end-to-end test then uploads its CV through the screen instead of the API.

## Goals

1. "Your details" card: full name, target role, English goal, and Save changes with a saved / unsaved indicator.
2. "Your CV" card with the design's four states: no CV yet, uploading, upload error, and CV uploaded with the extracted text.
3. Every failure has its own message: wrong file type, over 5 MB, scanned PDF, too long, unreadable PDF, and network error. The profile itself failing to load also has a state.
4. Vitest coverage for the screen, and `e2e/tests/interview.spec.js` uploads the CV on the screen.

## Non-goals

- **A JD field.** The profile has no JD column and the design has no JD field. The JD stays in Session Setup, saved per interview session (decided with the user: option A).
- Backend changes. The API is used as it is.
- Storing the file name, page count or upload date. The backend keeps only the text.

## Anti-goals

- **Losing the current CV on a failed upload.** A failed replacement leaves the old text in place, and "Keep current CV" goes back to it.
- **Losing a stored value the screen cannot show.** A target role or English goal that is not one of the screen's options is kept and shown, not reset.
- **Unsaved edits lost silently.** The indicator says "Unsaved changes" until Save succeeds. A failed save keeps the edits on screen and says so.

## Decisions (my calls, open to correction)

- **Target role is a text field**, not the design's three fixed options. The backend and Session Setup take free text (up to 100 characters), and the seeded value is "Java Backend Developer", which none of the three options match. The design's options become suggestions under the field: clicking one fills it.
- **English goal uses the design's four chips** (`IELTS 6.5`, `IELTS 7.0`, `IELTS 7.5`, `Tech standup`), stored as that text in `english_target`. The Dashboard reads the number from it, so "Tech standup" means no band target. A stored value outside the four, such as `IELTS 6.0`, shows as a fifth chip, selected.
- **The heading stays "CV & JD Profile"**, as in the sidebar, with the design's line "The interviewer reads your CV and target role before it writes each question. Keep both current." under it.
- **The file row shows** the file name only right after an upload in this visit (otherwise "Your CV"), and "2,184 characters" from the stored text. No page count or date.
- **Messages are in English**, from the design, picked by the error code. The backend's Vietnamese messages are not shown.

## Design

### Data

`api/profile.js`:
- `fetchProfile()` (moved from `api/interview.js`, which re-exports it so Session Setup is unchanged).
- `updateProfile({ fullName, targetRole, englishTarget })` → `PUT /profile`.
- `uploadCv(file)` → `POST /profile/upload-cv` as multipart, with a 60 s timeout (parsing a long PDF takes a few seconds).

The upload reply holds only a 500-character preview, so after a successful upload the screen fetches the profile again to show the whole text.

### Page states

- **Loading the profile:** a skeleton of the two cards, `aria-busy`, and a visually hidden "Loading profile" status.
- **Profile failed to load:** "Couldn't load your profile. Check your connection and try again." with a Try again button.
- **Ready:** the two cards side by side, wrapping to one column on narrow screens.

### Your details

- **Full name:** text input, `autocomplete="name"`, up to 100 characters. Blank shows "Enter your name so reports can address you." and blocks saving.
- **Target role:** text input, up to 100 characters, with the three suggestion buttons. Blank shows "Enter the role you are preparing for." and blocks saving. Help text: "Sets the question bank and the level of follow-ups."
- **English goal:** a radio group of chips, moved with the arrow keys like the choice groups in Session Setup (`useTablistKeys` with `radioKeys`). Help text: "Used to grade your writing and speaking against a band target."
- **Save changes:** disabled until something changed. While saving, the button says "Saving…". Indicator: "Unsaved changes" (amber), "Saved just now" (emerald) after a save, "All changes saved" (emerald) on load. A failed save shows "Couldn't save your changes. Try again." as an alert and keeps the edits. Fields are trimmed before saving.

### Your CV

- **No CV yet:** dashed drop zone, "Drop your CV here", the design's line, and a Choose PDF button. The zone accepts a dropped file; the button opens a hidden `<input type="file" accept="application/pdf,.pdf">`.
- **Checked before sending:** a file whose name does not end in `.pdf` gets the "Not a PDF" error, and one over 5 MB gets the "Over 5 MB" error, without a request.
- **Uploading:** file name, an indeterminate progress bar, "Reading your CV. This takes a few seconds." in a polite status region, and a text skeleton. The bar holds still with reduced motion.
- **Upload error:** red dashed zone with `role="alert"`, a title and a message by code, then "Choose another PDF" and, when a CV is already stored, "Keep current CV".

  | Code | Title | Message |
  |---|---|---|
  | `UNSUPPORTED_FILE_TYPE` | Only PDF files are supported | Convert your .docx or image file to PDF, then upload it again. |
  | `FILE_TOO_LARGE` | File is larger than 5 MB | Compress the PDF or remove embedded images, then try again. |
  | `CV_NO_TEXT_LAYER` | No selectable text found | This PDF looks like a scan, so there is no text to read. Export your CV from Word or Google Docs as a PDF and upload it again. |
  | `CV_TOO_LONG` | This CV is too long | The file has more than 20 pages or 50,000 characters. Upload a shorter version, ideally one or two pages. |
  | `CV_UNREADABLE` | We couldn't open this PDF | The file may be damaged or password-protected. Export it again without a password and upload it. |
  | no response / other | Upload failed | Check your connection and try again. (adds a "Try again" button that resends the same file) |

- **CV uploaded:** the file row (icon, name, character count, "Text extracted" badge, Replace button), then "Extracted text" with "This is exactly what the interviewer reads.", the text in a scrollable, focusable `<pre>` labelled "Extracted CV text, scrollable", and the design's footnote about scans.

### Tests

- Vitest, with the API mocked, split across `pages/Profile.test.jsx` and the two cards' own test files: each page state, saving (success, failure, blank fields, unchanged form), the goal chips including an unknown stored value, each CV state, every error code, the client-side checks, drop, Keep current CV, and the refetch after upload.
- `e2e/tests/interview.spec.js`: step 1 opens `/profile`, sets the fixture `cv.pdf` on the file input, and waits for the extracted text.
- `e2e/tests/a11y.spec.js`: the Profile route is already checked; add the "CV uploaded" state after an upload.
