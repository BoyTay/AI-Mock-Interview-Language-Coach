import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { expect } from '@playwright/test'

export const API = process.env.E2E_API_URL ?? 'http://localhost:8001/api/v1'
// Real mode runs the same specs against the dev stack and real Gemini (Task 7); fixed fake texts are not checked there.
export const REAL = process.env.E2E_REAL_GEMINI === '1'

// A made-up one-page CV (fixtures/make_fixtures.md); its text includes "Java Backend Developer".
export const CV_PDF = fileURLToPath(new URL('../fixtures/cv.pdf', import.meta.url))

// The fake Gemini's fixed replies (e2e/fake_gemini/server.py).
export const FAKE_TRANSCRIPT = 'An index lets the database find rows without scanning the whole table.'
export const FAKE_BAND = '6.5'

// 80+ words, as the Tech Daily Standup task requires. The fake corrects the first sentence.
export const ESSAY_FIRST_SENTENCE = 'Yesterday I fix the login bug.'
export const ESSAY = [
  ESSAY_FIRST_SENTENCE,
  'Today I am writing integration tests for the login flow and I will review a pull request from my teammate',
  'about caching the user profile. The blocker is that the staging database is very slow this week, so the',
  'integration tests take almost twenty minutes to run and sometimes they time out before they finish. I asked',
  'the platform team to look at the database size and the missing indexes. If they can fix it by tomorrow, I',
  'expect to merge the login changes before the sprint review on Friday afternoon.',
].join(' ')

// Answers the current interview question and waits for the AI's next message (a question or a follow-up).
export async function waitForAiReply(page, articlesBefore) {
  const log = page.getByRole('log', { name: 'Live transcript' })
  await expect(log.locator('article')).toHaveCount(articlesBefore + 2)
  await expect(log.getByRole('status')).toHaveCount(0)
}

export async function articleCount(page) {
  return page.getByRole('log', { name: 'Live transcript' }).locator('article').count()
}

async function postJson(request, path, data, expected) {
  const response = await request.post(`${API}${path}`, { data })
  expect(response.status(), `${path} → ${await response.text()}`).toBe(expected)
  return response.json()
}

// A finished one-question interview made through the API, for pages that need a report.
export async function seedFinishedInterview(request) {
  const started = await postJson(request, '/interviews/start', { question_count: 1 }, 201)
  await postJson(request, `/interviews/${started.session_id}/answer`, { answer: 'An index lets the database find rows quickly.' }, 200)
  await postJson(request, `/interviews/${started.session_id}/finish`, null, 200)
  return { sessionId: started.session_id }
}

export async function seedWritingSubmission(request) {
  const graded = await postJson(
    request,
    '/english/writing/evaluate',
    { task_type: 'TECH_STANDUP', prompt_topic: 'Daily standup', user_essay: ESSAY },
    201,
  )
  return { submissionId: graded.id }
}

// answer.wav lasts about 6 s; Speaking needs at least 30 s, so its samples are played six times over (about 36 s).
function longAnswerWav(times = 6) {
  const wav = readFileSync(new URL('../fixtures/answer.wav', import.meta.url))
  let at = 12
  while (wav.toString('ascii', at, at + 4) !== 'data') at += 8 + wav.readUInt32LE(at + 4)
  const fmt = wav.subarray(12, at)
  const samples = wav.subarray(at + 8, at + 8 + wav.readUInt32LE(at + 4))
  const data = Buffer.concat(Array(times).fill(samples))
  const header = Buffer.alloc(8)
  header.write('data', 0, 'ascii')
  header.writeUInt32LE(data.length, 4)
  const riff = Buffer.alloc(12)
  riff.write('RIFF', 0, 'ascii')
  riff.writeUInt32LE(4 + fmt.length + 8 + data.length, 4)
  riff.write('WAVE', 8, 'ascii')
  return Buffer.concat([riff, fmt, header, data])
}

// A graded Speaking recording made through the API, for the read-only review page.
export async function seedSpeakingSubmission(request) {
  const path = '/english/speaking/evaluate'
  const response = await request.post(`${API}${path}`, {
    multipart: {
      audio: { name: 'recording.wav', mimeType: 'audio/wav', buffer: longAnswerWav() },
      prompt_text: 'Give your daily standup update.',
    },
    timeout: 120_000,
  })
  expect(response.status(), `${path} → ${await response.text()}`).toBe(201)
  const graded = await response.json()
  return { submissionId: graded.id }
}

// A new card is due today, so the review screen always has one to show.
export async function seedDueCard(request) {
  const card = await postJson(
    request,
    '/flashcards',
    {
      source_type: 'GRAMMAR_ERROR',
      front_content: `I fix the bug yesterday. (${Date.now().toString(36)})`,
      back_content: 'I fixed the bug yesterday.',
      explanation: 'Past simple for finished actions.',
    },
    201,
  )
  return { cardId: card.id }
}
