import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { API, FAKE_TRANSCRIPT, REAL, articleCount, waitForAiReply } from './helpers.js'

const here = path.dirname(fileURLToPath(import.meta.url))

test('upload CV, answer by text and voice, report, flashcard, dashboard', async ({ page, request }) => {
  // 1. The CV goes in through the API: the Profile screen does not exist yet (issue #88).
  const upload = await request.post(`${API}/profile/upload-cv`, {
    multipart: {
      file: { name: 'cv.pdf', mimeType: 'application/pdf', buffer: readFileSync(path.join(here, '..', 'fixtures', 'cv.pdf')) },
    },
  })
  expect(upload.status()).toBe(200)
  const cv = await upload.json()
  expect(cv.char_count).toBeGreaterThan(0)
  expect(cv.preview).not.toBe('')

  // 2. Set up a 4-question session.
  await page.goto('/interview')
  await page.getByLabel('Target role').fill('Java Backend Developer')
  await page.getByRole('radiogroup', { name: 'Number of questions' }).getByRole('radio', { name: '4' }).click()
  await page.getByRole('button', { name: 'Start session' }).click()
  await expect(page).toHaveURL(/\/interview\/\d+$/)
  await expect(page.getByText('Question 1 of 4')).toBeVisible()

  // 3. A typed answer.
  let before = await articleCount(page)
  await page.getByLabel('Type your answer').fill(
    'An index is a sorted structure, usually a B-tree, that lets the database find rows without reading the whole table.',
  )
  await page.getByRole('button', { name: 'Send answer' }).click()
  await waitForAiReply(page, before)
  if (!REAL) await expect(page.getByText('Question 2 of 4')).toBeVisible()

  // 4. A spoken answer: Chromium's fake microphone plays fixtures/answer.wav.
  before = await articleCount(page)
  await page.getByRole('button', { name: 'Voice' }).click()
  await page.getByRole('button', { name: 'Start recording' }).click()
  // answer.wav is a 6 s sentence: record all of it, or real Gemini hears half a sentence and calls it "no speech".
  await expect(page.getByLabel('Recording duration')).toHaveText(/0:0[7-9]|0:[1-5]\d/, { timeout: 20_000 })
  await page.getByRole('button', { name: 'Stop recording' }).click()
  await page.getByRole('button', { name: 'Send answer' }).click()
  await waitForAiReply(page, before)
  const log = page.getByRole('log', { name: 'Live transcript' })
  const voiceAnswer = log.locator('article').filter({ hasText: /Voice · \d/ })
  await expect(voiceAnswer).toHaveCount(1)
  if (!REAL) await expect(voiceAnswer).toContainText(FAKE_TRANSCRIPT)
  await expect(voiceAnswer.getByRole('slider', { name: 'Your answer position' })).toBeVisible()
  // Play is enabled only once the recording has downloaded from the server; the slider shows while loading too.
  await expect(voiceAnswer.getByRole('button', { name: 'Play recording' })).toBeEnabled()

  // 5. End the session and read the report.
  await page.getByRole('button', { name: 'End Session' }).click()
  await page.getByRole('button', { name: 'End and see report' }).click()
  await expect(page).toHaveURL(/\/interview\/\d+\/report$/)
  const breakdown = page.getByRole('region', { name: 'Question breakdown' })
  const headers = breakdown.locator('button[aria-expanded]')
  if (REAL) await expect(headers.first()).toBeVisible()
  else await expect(headers).toHaveCount(2)

  // The spoken answer can be played back from the report: its player loads the recording from the server.
  const players = page.getByRole('slider', { name: /^(Your answer|Follow-up \d+) position$/ })
  for (let i = 0; i < (await headers.count()) && (await players.count()) === 0; i += 1) {
    if ((await headers.nth(i).getAttribute('aria-expanded')) !== 'true') await headers.nth(i).click()
  }
  await expect(players.first()).toBeVisible()
  await expect(breakdown.getByRole('button', { name: 'Play recording' }).first()).toBeEnabled()

  // 6. Save the open question as a flashcard.
  const add = breakdown.getByRole('button', { name: 'Add to Mistake Flashcards' }).first()
  await add.click()
  await expect(breakdown.getByRole('button', { name: 'Added to Flashcards' }).first()).toBeVisible()

  // 7. Review a due card.
  await page.goto('/flashcards')
  await page.getByRole('button', { name: /Press to flip/ }).click()
  await expect(page.getByText('How well did you remember it?')).toBeVisible()
  const progress = page.getByRole('progressbar', { name: 'Review progress' })
  const cleared = Number(await progress.getAttribute('aria-valuenow'))
  await page.getByRole('button', { name: /^Good/ }).click()
  await expect(
    page
      .locator(`[role="progressbar"][aria-label="Review progress"][aria-valuenow="${cleared + 1}"]`)
      .or(page.getByRole('heading', { name: 'Session complete' }))
      .first(),
  ).toBeVisible()

  // 8. The Dashboard counts the session and its score.
  await page.goto('/')
  const metrics = page.getByRole('region', { name: 'Key metrics' })
  await expect(metrics).toContainText(/Total Mock Sessions\s*[1-9]/)
  await expect(metrics).toContainText(/Avg Technical Score\s*\d/)
})
