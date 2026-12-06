import '@testing-library/jest-dom/vitest'

// jsdom has no ResizeObserver; Recharts' ResponsiveContainer needs one.
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
}

// The app shell loads dashboard stats on every page. Tests that need them set a resolved value;
// the default never settles, so no test makes a real request or updates state after it ends.
vi.mock('@/api/dashboard', () => ({ fetchDashboardStats: vi.fn(() => new Promise(() => {})) }))

// jsdom has no matchMedia. This one is driven by setViewportWidth() from '@/test/viewport'.
import { installMatchMedia, resetViewport } from './viewport'

installMatchMedia()
afterEach(() => resetViewport())
