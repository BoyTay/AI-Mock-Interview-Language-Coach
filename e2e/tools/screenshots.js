// Takes the README screenshots from the end-to-end stack, with made-up data. The stack is started with
// tools/real-gemini.compose.yml so the feedback on screen is real AI output; see docs/testing.md.
//
//   cd e2e && node tools/screenshots.js                      every image
//   cd e2e && node tools/screenshots.js interview-report     only the named ones (saves Gemini calls)
//
// Writes PNGs to docs/images/. E2E_BASE_URL / E2E_API_URL point at another stack, and SPEAKING_WAV at a
// 30-120 s recording of a spoken standup (without it, the looped test fixture is used).
import { mkdirSync, readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, expect, request as playwrightRequest } from '@playwright/test'
import { API, CV_PDF, seedSpeakingSubmission, seedWritingSubmission } from '../tests/helpers.js'

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:5174'
const OUT = fileURLToPath(new URL('../../docs/images/', import.meta.url))
const BANK = JSON.parse(readFileSync(new URL('../../scripts/data/questions.json', import.meta.url), 'utf8'))
// The real Gemini takes seconds per call; the fake answers at once.
const AI_WAIT = 120_000

async function postJson(api, path, data) {
  const response = await api.post(`${API}${path}`, { data })
  if (!response.ok()) throw new Error(`${path} → ${response.status()} ${await response.text()}`)
  return response.json()
}

const sentences = (text) => text.match(/[^.!?]+[.!?]+/g) ?? [text]

// Answers built from the question bank's reference answer, so they fit the question. A full answer
// is the whole reference; a thin one is its first sentence, and each follow-up to a thin answer adds
// the next sentence, so the report shows a weaker answer that improves under questioning.
function answerFor(questionText, { thin = false, followUp = 0 } = {}) {
  const entry = BANK.find((q) => q.question_text === questionText)
  if (!entry) return 'I would start from the requirements, compare the options and their trade-offs, and test the result.'
  const parts = sentences(entry.reference_answer).map((s) => s.trim())
  if (followUp) return parts[Math.min(followUp, parts.length - 1)]
  return thin ? parts[0] : parts.join(' ')
}

// A finished interview with several questions, so the report has more than one row.
async function seedInterview(api, questionCount) {
  const started = await postJson(api, '/interviews/start', { question_count: questionCount })
  let main = started.question
  let followUp = 0
  for (;;) {
    // The last question gets the thin answer.
    const answer = answerFor(main.text, { thin: main.index === questionCount, followUp })
    const reply = await postJson(api, `/interviews/${started.session_id}/answer`, { answer })
    if (reply.session_complete) break
    if (reply.next_question.type === 'MAIN_QUESTION') {
      main = reply.next_question
      followUp = 0
    } else {
      followUp += 1
    }
  }
  await postJson(api, `/interviews/${started.session_id}/finish`, null)
  return started.session_id
}

async function seedSpeaking(api) {
  const wav = process.env.SPEAKING_WAV
  if (!wav) return seedSpeakingSubmission(api)
  const response = await api.post(`${API}/english/speaking/evaluate`, {
    multipart: {
      audio: { name: basename(wav), mimeType: 'audio/wav', buffer: readFileSync(wav) },
      prompt_text: 'Give your daily standup update: what you did yesterday, what you will do today, and any blockers.',
    },
  })
  if (!response.ok()) throw new Error(`speaking → ${response.status()} ${await response.text()}`)
  return { submissionId: (await response.json()).id }
}

// A card with clean text; the test helper adds a unique suffix to its front.
async function seedCard(api) {
  const response = await api.post(`${API}/flashcards`, {
    data: {
      source_type: 'GRAMMAR_ERROR',
      front_content: 'Yesterday I fix the login bug.',
      back_content: 'Yesterday I fixed the login bug.',
      explanation: 'Use the past simple for an action that finished yesterday.',
    },
  })
  if (!response.ok()) throw new Error(`flashcard → ${response.status()} ${await response.text()}`)
}

async function settle(page) {
  await page.waitForLoadState('networkidle')
  await expect(page.locator('main')).toBeVisible()
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0)
}

async function shot(page, name, { fullPage = false } = {}) {
  await settle(page)
  await page.screenshot({ path: `${OUT}${name}.png`, fullPage })
  console.log(`docs/images/${name}.png`)
}

mkdirSync(OUT, { recursive: true })
const api = await playwrightRequest.newContext({ timeout: AI_WAIT })
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, baseURL: BASE })
page.setDefaultTimeout(AI_WAIT)

// Each image with what it needs; seeding happens only for the images being taken.
const steps = {
  profile: async () => {
    await page.goto('/profile')
    await page.getByLabel('Choose PDF file').setInputFiles(CV_PDF)
    await expect(page.getByLabel('Extracted CV text, scrollable')).toContainText('Java Backend Developer')
    await shot(page, 'profile')
  },
  'writing-review': async () => {
    const { submissionId } = await seedWritingSubmission(api)
    await page.goto(`/english/writing/${submissionId}`)
    await shot(page, 'writing-review')
  },
  'speaking-review': async () => {
    const { submissionId } = await seedSpeaking(api)
    await page.goto(`/english/speaking/${submissionId}`)
    await shot(page, 'speaking-review')
  },
  'interview-report': async () => {
    const sessionId = await seedInterview(api, 3)
    await page.goto(`/interview/${sessionId}/report`)
    await shot(page, 'interview-report', { fullPage: true })
  },
  'interview-room': async () => {
    await page.goto('/interview')
    await page.getByLabel('Target role').fill('Java Backend Developer')
    await page.getByRole('radiogroup', { name: 'Number of questions' }).getByRole('radio', { name: '4' }).click()
    await page.getByRole('button', { name: 'Start session' }).click()
    await expect(page.getByText('Question 1 of 4')).toBeVisible({ timeout: AI_WAIT })
    const log = page.getByRole('log', { name: 'Live transcript' })
    const first = await log.locator('article').first().innerText()
    const question = BANK.find((q) => first.includes(q.question_text))?.question_text ?? ''
    await page.getByLabel('Type your answer').fill(answerFor(question))
    await page.getByRole('button', { name: 'Send answer' }).click()
    // The answer and the AI's next message (a new question or a follow-up).
    await expect(log.locator('article')).toHaveCount(3, { timeout: AI_WAIT })
    await expect(log.getByRole('status')).toHaveCount(0, { timeout: AI_WAIT })
    await shot(page, 'interview-room')
  },
  flashcards: async () => {
    await seedCard(api)
    await page.goto('/flashcards')
    await shot(page, 'flashcards')
  },
  // Last, so it shows what the other steps made.
  dashboard: async () => {
    await page.goto('/')
    await shot(page, 'dashboard', { fullPage: true })
  },
}

const wanted = process.argv.slice(2)
const unknown = wanted.filter((name) => !(name in steps))
if (unknown.length) throw new Error(`Unknown image ${unknown.join(', ')}. Images: ${Object.keys(steps).join(', ')}`)

try {
  for (const [name, run] of Object.entries(steps)) {
    if (wanted.length === 0 || wanted.includes(name)) await run()
  }
} finally {
  await browser.close()
  await api.dispose()
}
