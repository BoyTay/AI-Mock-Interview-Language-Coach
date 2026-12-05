import { expect, test } from '@playwright/test'
import { API, ESSAY, ESSAY_FIRST_SENTENCE, FAKE_BAND, REAL } from './helpers.js'

// Saving a card that already exists hands back the old one, so the check is "the card is there", not a count.
async function grammarCards(request) {
  const response = await request.get(`${API}/flashcards?limit=200`)
  expect(response.ok()).toBe(true)
  return (await response.json()).cards.filter((c) => c.source_type === 'GRAMMAR_ERROR')
}

test('submit an essay, see the correction, save it as a flashcard', async ({ page, request }) => {
  await page.goto('/english/writing')
  await page.getByRole('group', { name: 'Task type' }).getByRole('button', { name: 'Tech Daily Standup' }).click()
  await page.getByLabel('Your essay').fill(ESSAY)
  const evaluate = page.getByRole('button', { name: 'Evaluate with AI' })
  await expect(evaluate).toBeEnabled()
  await evaluate.click()

  await expect(page.getByLabel(REAL ? /^Overall band \d/ : `Overall band ${FAKE_BAND}`)).toBeVisible()
  const panel = page.getByRole('tabpanel')
  if (!REAL) await expect(panel).toContainText(ESSAY_FIRST_SENTENCE)
  if (!REAL) await expect(panel).toContainText('Corrected:')

  await panel.getByRole('button', { name: '+ Save to Flashcards' }).first().click()
  await expect(panel.getByRole('button', { name: 'Saved to Flashcards' }).first()).toBeVisible()
  const cards = await grammarCards(request)
  if (REAL) expect(cards.length).toBeGreaterThan(0)
  else expect(cards.some((c) => c.front_content === ESSAY_FIRST_SENTENCE && c.back_content.startsWith('Corrected:'))).toBe(true)
})
