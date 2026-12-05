# Real-Gemini run of the end-to-end specs (issue #38)

- **Date:** 2026-12-05, 11:37–11:41 UTC
- **Code:** branch `feat/38-e2e-tests`. Run 1 used commit `b92ef13`. Run 2 used the spec change later committed in `cd21ed9`.
- **Target:** the dev stack (frontend `localhost:5173`, backend `localhost:8000`) with the real Gemini API (`gemini-2.5-flash`, embeddings `gemini-embedding-001`)
- **Command:** `E2E_REAL_GEMINI=1 E2E_BASE_URL=http://localhost:5173 E2E_API_URL=http://localhost:8000/api/v1 npx playwright test interview.spec.js writing.spec.js` (run 2: `interview.spec.js` only)
- **Before the run:** a database backup, `backups/devcoach_20261205_113714.dump`. The profile's CV text was replaced by the made-up test CV (`e2e/fixtures/cv.pdf`).

## Results

| Run | Spec | Result | Time |
|---|---|---|---|
| 1 | `writing.spec.js` | passed | not timed separately |
| 1 | `interview.spec.js` | **failed** at the voice answer: 422 `NO_SPEECH_DETECTED` | timed out |
| 2 | `interview.spec.js` (voice step records 7 s instead of 3 s) | passed | 22.5 s |

## Gemini calls

Every call succeeded on the first attempt: no retries, no 429s.

| Time (UTC) | Operation | Model | Duration | Outcome |
|---|---|---|---|---|
| 11:37:29 | `embed_query` (start, run 1) | gemini-embedding-001 | 753 ms | ok |
| 11:37:32 | `interview_eval` (text answer) | gemini-2.5-flash | 2390 ms | ok |
| 11:37:40 | `interview_voice_eval` | gemini-2.5-flash | 3873 ms | ok, but empty transcript |
| 11:39:42 | `writing_eval` | gemini-2.5-flash | 3013 ms | ok |
| 11:40:58 | `embed_query` (start, run 2) | gemini-embedding-001 | 686 ms | ok |
| 11:41:02 | `interview_eval` (text answer) | gemini-2.5-flash | 3521 ms | ok |
| 11:41:15 | `interview_voice_eval` | gemini-2.5-flash | 5899 ms | ok |
| 11:41:17 | `report` | gemini-2.5-flash | 1598 ms | ok |

That is 8 calls: 6 generation and 2 embedding. The fake Gemini answers the same calls in a few milliseconds each.

## What differed from fake mode

1. **Follow-up questions.** Real Gemini asked a follow-up after the text answer, because the scripted answer (about database indexes) did not match the question drawn from the CV (Java Streams). The fake never asks follow-ups. The spec allows for this: in real mode it waits for the next AI message rather than for "Question 2 of 4".
2. **A clipped voice answer counts as silence.** The spec first stopped recording at 0:03. That is half of the 6 s fixture sentence. Gemini returned an empty transcript, and the app correctly answered 422 "Không nghe thấy giọng nói trong bản ghi". A spectrogram of a recording made the same way shows clear speech, so Chromium's fake microphone did play `answer.wav`. The spec now records until 0:07, the whole sentence, and run 2 passed. The fake ignores audio, so only a real run could catch this.
3. **Timings.** Real calls take 0.7–5.9 s. The longest was the voice evaluation (5.9 s), well inside the frontend's 120 s voice timeout and the backend's 100 s audio timeout.

## Data left in the dev database

- Two interview sessions: run 1's session was left unfinished, and run 2's was finished with a report.
- One writing submission.
- Two flashcards: one grammar card and one interview card. Run 2 reviewed one card.
- The profile's CV text, now the made-up test CV.

Restore the backup above to undo all of this.
