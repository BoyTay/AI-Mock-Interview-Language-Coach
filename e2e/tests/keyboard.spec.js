import { expect, test } from '@playwright/test'

// End Session is an alertdialog; Preparing is a dialog.
const DIALOG = '[role="dialog"], [role="alertdialog"]'
import { expectVisibleFocus, holdRequest } from './a11y-helpers.js'
import { ESSAY, seedDueCard } from './helpers.js'

// The sidebar's links, as named in frontend/src/components/layout/navItems.js.
const NAV = ['Dashboard', 'Tech Mock Interview', 'English Writing & Speaking', 'Mistake Flashcards', 'CV & JD Profile']

// Presses Tab until `target` has focus, checking every stop shows a focus ring.
async function tabTo(page, target, max = 60) {
  for (let i = 0; i < max; i += 1) {
    await page.keyboard.press('Tab')
    await expectVisibleFocus(page)
    if (await target.evaluate((el) => el === document.activeElement)) return
  }
  throw new Error(`could not reach ${target} with ${max} Tab presses`)
}

const focusedName = (page) =>
  page.evaluate(() => {
    const el = document.activeElement
    return (el?.getAttribute('aria-label') || el?.textContent || '').trim()
  })

const focusInside = (page, selector) => page.evaluate((s) => Boolean(document.activeElement?.closest(s)), selector)

async function startLiveRoom(page) {
  await page.goto('/interview')
  await page.getByLabel('Target role').fill('Java Backend Developer')
  await page.getByRole('radiogroup', { name: 'Number of questions' }).getByRole('radio', { name: '4' }).click()
  await page.getByRole('button', { name: 'Start session' }).click()
  await expect(page.getByText('Question 1 of 4')).toBeVisible()
}

for (const width of [1440, 360]) {
  test.describe(`at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } })

    test('skip link moves focus to main', async ({ page }) => {
      await page.goto('/')
      await page.keyboard.press('Tab')
      expect(await focusedName(page)).toBe('Skip to main content')
      await expectVisibleFocus(page)
      await page.keyboard.press('Enter')
      expect(await focusInside(page, 'main#main')).toBe(true)
    })

    test('sidebar links are reachable by keyboard', async ({ page }) => {
      await page.goto('/')
      const seen = new Set()
      for (let i = 0; i < 40 && NAV.some((n) => !seen.has(n)); i += 1) {
        await page.keyboard.press('Tab')
        await expectVisibleFocus(page)
        seen.add(await focusedName(page))
      }
      expect(NAV.filter((n) => !seen.has(n))).toEqual([])
    })
  })
}

test.describe('flows at 1440px', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('writing flow by keyboard', async ({ page }) => {
    await page.goto('/english/writing')
    await tabTo(page, page.getByRole('button', { name: 'Tech Daily Standup' }))
    await page.keyboard.press('Space')
    await expect(page.getByRole('button', { name: 'Tech Daily Standup' })).toHaveAttribute('aria-pressed', 'true')
    await tabTo(page, page.getByLabel('Your essay'))
    await page.keyboard.type(ESSAY)
    await tabTo(page, page.getByRole('button', { name: 'Evaluate with AI' }))
    await page.keyboard.press('Enter')
    await expect(page.getByLabel(/^Overall band /)).toBeVisible()

    const tabs = page.getByRole('tablist', { name: 'Feedback views' }).getByRole('tab')
    await tabTo(page, tabs.first())
    await page.keyboard.press('ArrowRight')
    await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true')
    expect(await tabs.nth(1).evaluate((el) => el === document.activeElement)).toBe(true)
  })

  test('flashcard review by keyboard', async ({ page, request }) => {
    await seedDueCard(request)
    await page.goto('/flashcards')
    await expect(page.getByRole('button', { name: /Press to flip/ })).toBeVisible()
    const progress = page.getByRole('progressbar', { name: 'Review progress' })
    const cleared = Number(await progress.getAttribute('aria-valuenow'))
    await page.keyboard.press('Space')
    await expect(page.getByText('How well did you remember it?')).toBeVisible()
    await page.keyboard.press('3')
    await expect(
      page
        .locator(`[role="progressbar"][aria-label="Review progress"][aria-valuenow="${cleared + 1}"]`)
        .or(page.getByRole('heading', { name: 'Session complete' }))
        .first(),
    ).toBeVisible()
  })

  test('end session dialog traps and returns focus', async ({ page }) => {
    await startLiveRoom(page)
    const endSession = page.getByRole('button', { name: 'End Session' })
    await tabTo(page, endSession)
    await page.keyboard.press('Enter')
    await expect(page.locator(DIALOG)).toBeVisible()
    expect(await focusInside(page, DIALOG)).toBe(true)
    for (let i = 0; i < 6; i += 1) {
      await page.keyboard.press('Tab')
      expect(await focusInside(page, DIALOG)).toBe(true)
    }
    await page.keyboard.press('Escape')
    await expect(page.locator(DIALOG)).toHaveCount(0)
    expect(await endSession.evaluate((el) => el === document.activeElement)).toBe(true)
  })

  test('preparing dialog cancels on Escape', async ({ page }) => {
    const release = await holdRequest(page, '**/interviews/start')
    await page.goto('/interview')
    await page.getByLabel('Target role').fill('Java Backend Developer')
    const start = page.getByRole('button', { name: 'Start session' })
    await tabTo(page, start)
    await page.keyboard.press('Enter')
    await expect(page.locator(DIALOG)).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator(DIALOG)).toHaveCount(0)
    await expect(page).toHaveURL(/\/interview$/)
    expect(await start.evaluate((el) => el === document.activeElement)).toBe(true)
    await release()
  })
})
