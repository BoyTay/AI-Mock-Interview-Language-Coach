import { expect, test } from '@playwright/test'
import { ESSAY, REAL } from './helpers.js'

test.skip(REAL, 'The busy marker only works against the fake Gemini.')

test('a busy AI is shown in Vietnamese and the button unlocks after the wait', async ({ page }) => {
  const essay = `${ESSAY} E2E_FAIL_BUSY`
  await page.goto('/english/writing')
  await page.getByRole('group', { name: 'Task type' }).getByRole('button', { name: 'Tech Daily Standup' }).click()
  await page.getByLabel('Your essay').fill(essay)
  await page.getByRole('button', { name: 'Evaluate with AI' }).click()

  const alert = page.getByRole('alert')
  await expect(alert).toContainText('AI đang quá tải')
  await expect(page.getByRole('button', { name: /Thử lại sau \d+s/ })).toBeDisabled()

  await expect(page.getByRole('button', { name: 'Evaluate with AI' })).toBeEnabled({ timeout: 15_000 })
  await expect(alert).toContainText('Bạn có thể thử lại ngay bây giờ')
  await expect(page.getByLabel('Your essay')).toHaveValue(essay)
})
