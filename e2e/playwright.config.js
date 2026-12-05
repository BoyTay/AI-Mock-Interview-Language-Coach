import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, devices } from '@playwright/test'

const here = path.dirname(fileURLToPath(import.meta.url))
const real = process.env.E2E_REAL_GEMINI === '1'

export default defineConfig({
  testDir: './tests',
  // One browser at a time: the specs share one database and one default profile.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  // Real Gemini answers in seconds to a minute per call; the fake answers at once.
  timeout: real ? 600_000 : 120_000,
  expect: { timeout: real ? 120_000 : 20_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5174',
    trace: 'retain-on-failure',
    video: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        permissions: ['microphone'],
        launchOptions: {
          args: [
            '--use-fake-ui-for-media-stream',
            '--use-fake-device-for-media-stream',
            // The microphone "hears" this recording of an English answer, on a loop.
            `--use-file-for-fake-audio-capture=${path.join(here, 'fixtures', 'answer.wav')}`,
          ],
        },
      },
    },
  ],
})
