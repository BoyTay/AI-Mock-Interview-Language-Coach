import { expect, test } from '@playwright/test'

// End Session is an alertdialog; Preparing is a dialog.
const DIALOG = '[role="dialog"], [role="alertdialog"]'
import {
  WIDTHS,
  checkAxe,
  checkFieldBorders,
  checkNoRunningMotion,
  checkNoSideScroll,
  failRequest,
  holdRequest,
} from './a11y-helpers.js'
import { CV_PDF, ESSAY, seedDueCard, seedFinishedInterview, seedSpeakingSubmission, seedWritingSubmission } from './helpers.js'

// Waits until the page has drawn its content and nothing is marked busy.
async function settle(page) {
  await expect(page.locator('main')).toBeVisible()
  await page.waitForLoadState('networkidle')
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0)
}

// Speaking unlocks Evaluate after MIN_SECONDS (30 s) of recording; the fake microphone loops answer.wav.
async function startLiveRoom(page) {
  await page.goto('/interview')
  await page.getByLabel('Target role').fill('Java Backend Developer')
  await page.getByRole('radiogroup', { name: 'Number of questions' }).getByRole('radio', { name: '4' }).click()
  await page.getByRole('button', { name: 'Start session' }).click()
  await expect(page.getByText('Question 1 of 4')).toBeVisible()
}

// Each route opens itself; some need data made through the API first.
const ROUTES = [
  { name: 'dashboard', open: (page) => page.goto('/') },
  { name: 'interview setup', open: (page) => page.goto('/interview') },
  { name: 'interview room', open: (page) => startLiveRoom(page) },
  {
    name: 'interview report',
    open: async (page, request) => {
      const { sessionId } = await seedFinishedInterview(request)
      await page.goto(`/interview/${sessionId}/report`)
    },
  },
  { name: 'writing coach', open: (page) => page.goto('/english/writing') },
  {
    name: 'writing review',
    open: async (page, request) => {
      const { submissionId } = await seedWritingSubmission(request)
      await page.goto(`/english/writing/${submissionId}`)
    },
  },
  { name: 'speaking coach', open: (page) => page.goto('/english/speaking') },
  {
    name: 'speaking review',
    open: async (page, request) => {
      const { submissionId } = await seedSpeakingSubmission(request)
      await page.goto(`/english/speaking/${submissionId}`)
    },
  },
  {
    name: 'flashcards',
    open: async (page, request) => {
      await seedDueCard(request)
      await page.goto('/flashcards')
    },
  },
  { name: 'profile', open: (page) => page.goto('/profile') },
  { name: 'not found', open: (page) => page.goto('/no-such-page') },
]

for (const width of WIDTHS) {
  test.describe(`at ${width}px`, () => {
    test.use({ viewport: { width, height: 900 } })

    for (const route of ROUTES) {
      test(`${route.name} passes axe, fits, and has visible field borders`, async ({ page, request }) => {
        await route.open(page, request)
        await settle(page)
        const label = `${route.name} @${width}`
        await checkAxe(page, label)
        await checkNoSideScroll(page, label)
        await checkFieldBorders(page, label)
      })
    }
  })
}

test.describe('interactive states at 1440', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('End Session dialog open', async ({ page }) => {
    await startLiveRoom(page)
    await page.getByLabel('Type your answer').fill('An index lets the database find rows quickly.')
    await page.getByRole('button', { name: 'Send answer' }).click()
    await expect(page.getByText('Question 2 of 4')).toBeVisible()
    await page.getByRole('button', { name: 'End Session' }).click()
    await expect(page.locator(DIALOG)).toBeVisible()
    await checkAxe(page, 'end session dialog')
  })

  test('report accordion open', async ({ page, request }) => {
    const { sessionId } = await seedFinishedInterview(request)
    await page.goto(`/interview/${sessionId}/report`)
    const header = page.getByRole('region', { name: 'Question breakdown' }).locator('button[aria-expanded]').first()
    if ((await header.getAttribute('aria-expanded')) !== 'true') await header.click()
    await expect(header).toHaveAttribute('aria-expanded', 'true')
    await checkAxe(page, 'report accordion open')
  })

  test('flashcard flipped', async ({ page, request }) => {
    await seedDueCard(request)
    await page.goto('/flashcards')
    await page.getByRole('button', { name: /Press to flip/ }).click()
    await expect(page.getByText('How well did you remember it?')).toBeVisible()
    await checkAxe(page, 'flashcard flipped')
  })

  test('writing feedback on the vocabulary tab', async ({ page, request }) => {
    const { submissionId } = await seedWritingSubmission(request)
    await page.goto(`/english/writing/${submissionId}`)
    const tabs = page.getByRole('tab')
    await tabs.nth(1).click()
    await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true')
    await checkAxe(page, 'writing vocabulary tab')
  })

  test('profile with a CV uploaded', async ({ page }) => {
    await page.goto('/profile')
    await page.getByLabel('Choose PDF file').setInputFiles(CV_PDF)
    await expect(page.getByLabel('Extracted CV text, scrollable')).toContainText('Java Backend Developer')
    await checkAxe(page, 'profile cv uploaded')
  })

  test('recording in progress', async ({ page }) => {
    await startLiveRoom(page)
    await page.getByRole('button', { name: 'Voice' }).click()
    await page.getByRole('button', { name: 'Start recording' }).click()
    await expect(page.getByRole('timer', { name: 'Recording duration' })).toHaveText(/0:0[1-9]/)
    await checkAxe(page, 'recording')
  })

  test('graded speaking result, both tabs', async ({ page }) => {
    await page.goto('/english/speaking')
    await page.getByRole('button', { name: 'Start recording' }).click()
    await expect(page.getByRole('timer', { name: 'Recording time' })).toHaveText(/0:3[1-9]/, { timeout: 45_000 })
    await page.getByRole('button', { name: 'Stop recording' }).click()
    await page.getByRole('button', { name: 'Evaluate' }).click()
    const tabs = page.getByRole('tab', { name: /Transcript|Mistakes/ })
    await expect(tabs.first()).toBeVisible()
    await checkAxe(page, 'speaking transcript tab')
    await tabs.nth(1).click()
    await checkAxe(page, 'speaking mistakes tab')
  })
})

test.describe('held states at 1440', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('preparing dialog', async ({ page }) => {
    const release = await holdRequest(page, '**/interviews/start')
    await page.goto('/interview')
    await page.getByLabel('Target role').fill('Java Backend Developer')
    await page.getByRole('button', { name: 'Start session' }).click()
    await expect(page.locator(DIALOG)).toBeVisible()
    await checkAxe(page, 'preparing dialog')
    await release()
  })

  test('AI thinking in the room', async ({ page }) => {
    await startLiveRoom(page)
    const release = await holdRequest(page, '**/interviews/*/answer')
    await page.getByLabel('Type your answer').fill('An index lets the database find rows quickly.')
    await page.getByRole('button', { name: 'Send answer' }).click()
    await expect(page.getByRole('log', { name: 'Live transcript' }).getByRole('status')).toBeVisible()
    await checkAxe(page, 'AI thinking')
    await release()
  })

  test('dashboard loading, then its error', async ({ page }) => {
    const release = await holdRequest(page, '**/dashboard/stats')
    await page.goto('/')
    await expect(page.getByText('Loading dashboard')).toBeAttached()
    await checkAxe(page, 'dashboard loading')
    await release()
    await page.unroute('**/dashboard/stats')
    await failRequest(page, '**/dashboard/stats')
    await page.reload()
    await expect(page.getByText("Couldn't load your dashboard.")).toBeVisible()
    await checkAxe(page, 'dashboard error')
  })

  test('report loading, then its error', async ({ page, request }) => {
    const { sessionId } = await seedFinishedInterview(request)
    const release = await holdRequest(page, '**/interviews/*/report')
    await page.goto(`/interview/${sessionId}/report`)
    await expect(page.getByText('Loading your report…')).toBeAttached()
    await checkAxe(page, 'report loading')
    await release()
    await page.unroute('**/interviews/*/report')
    await failRequest(page, '**/interviews/*/report')
    await page.reload()
    await expect(page.getByRole('alert')).toBeVisible()
    await checkAxe(page, 'report error')
  })

  test('writing prompt loading, then its error', async ({ page }) => {
    const release = await holdRequest(page, '**/english/writing/prompts*')
    await page.goto('/english/writing')
    await expect(page.getByText('Loading prompt...')).toBeVisible()
    await checkAxe(page, 'writing prompt loading')
    await release()
    await page.unroute('**/english/writing/prompts*')
    await failRequest(page, '**/english/writing/prompts*')
    await page.reload()
    await expect(page.getByText("Couldn't load a prompt.")).toBeVisible()
    await checkAxe(page, 'writing prompt error')
  })

  test('speaking grading', async ({ page }) => {
    const release = await holdRequest(page, '**/english/speaking/evaluate')
    await page.goto('/english/speaking')
    await page.getByRole('button', { name: 'Start recording' }).click()
    await expect(page.getByRole('timer', { name: 'Recording time' })).toHaveText(/0:3[1-9]/, { timeout: 45_000 })
    await page.getByRole('button', { name: 'Stop recording' }).click()
    await page.getByRole('button', { name: 'Evaluate' }).click()
    await expect(page.getByRole('button', { name: 'Evaluating...' })).toBeVisible()
    await checkAxe(page, 'speaking grading')
    await release()
  })
})

test.describe('dialogs fit at 360', () => {
  test.use({ viewport: { width: 360, height: 760 } })

  async function expectInside(page) {
    const box = await page.locator(DIALOG).boundingBox()
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(360)
  }

  test('preparing dialog fits', async ({ page }) => {
    const release = await holdRequest(page, '**/interviews/start')
    await page.goto('/interview')
    await page.getByLabel('Target role').fill('Java Backend Developer')
    await page.getByRole('button', { name: 'Start session' }).click()
    await expect(page.locator(DIALOG)).toBeVisible()
    await expectInside(page)
    await release()
  })

  test('end session dialog fits', async ({ page }) => {
    await startLiveRoom(page)
    await page.getByRole('button', { name: 'End Session' }).click()
    await expect(page.locator(DIALOG)).toBeVisible()
    await expectInside(page)
  })
})

test.describe('reduced motion', () => {
  test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })

  for (const route of ROUTES) {
    test(`${route.name} holds still`, async ({ page, request }) => {
      await route.open(page, request)
      await settle(page)
      await checkNoRunningMotion(page, route.name)
    })
  }

  test('recording holds still', async ({ page }) => {
    await startLiveRoom(page)
    await page.getByRole('button', { name: 'Voice' }).click()
    await page.getByRole('button', { name: 'Start recording' }).click()
    await expect(page.getByRole('timer', { name: 'Recording duration' })).toHaveText(/0:0[1-9]/)
    await checkNoRunningMotion(page, 'recording')
  })

  test('preparing dialog holds still', async ({ page }) => {
    const release = await holdRequest(page, '**/interviews/start')
    await page.goto('/interview')
    await page.getByLabel('Target role').fill('Java Backend Developer')
    await page.getByRole('button', { name: 'Start session' }).click()
    await expect(page.locator(DIALOG)).toBeVisible()
    await checkNoRunningMotion(page, 'preparing dialog')
    await release()
  })

  test('AI thinking holds still', async ({ page }) => {
    await startLiveRoom(page)
    const release = await holdRequest(page, '**/interviews/*/answer')
    await page.getByLabel('Type your answer').fill(ESSAY.slice(0, 80))
    await page.getByRole('button', { name: 'Send answer' }).click()
    await expect(page.getByRole('log', { name: 'Live transcript' }).getByRole('status')).toBeVisible()
    await checkNoRunningMotion(page, 'AI thinking')
    await release()
  })
})
