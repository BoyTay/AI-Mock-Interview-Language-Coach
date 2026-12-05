import { expect } from '@playwright/test'

export const API = process.env.E2E_API_URL ?? 'http://localhost:8001/api/v1'
// Real mode runs the same specs against the dev stack and real Gemini (Task 7); fixed fake texts are not checked there.
export const REAL = process.env.E2E_REAL_GEMINI === '1'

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
