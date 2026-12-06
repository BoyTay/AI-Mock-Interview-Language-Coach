import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { fetchDashboardStats } from '@/api/dashboard'
import { routes } from '@/routes'
import { setViewportWidth } from '@/test/viewport'

function renderShell(path = '/') {
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<RouterProvider router={router} />)
}

const toggle = () => screen.getByRole('button', { name: 'Collapse or expand sidebar' })
const sidebar = () => screen.getByRole('complementary')

test('the toggle collapses and expands the sidebar', async () => {
  const user = userEvent.setup()
  renderShell()
  expect(sidebar()).toHaveAttribute('data-collapsed', 'false')
  expect(toggle()).toHaveAttribute('aria-expanded', 'true')

  await user.click(toggle())
  expect(sidebar()).toHaveAttribute('data-collapsed', 'true')
  expect(toggle()).toHaveAttribute('aria-expanded', 'false')

  await user.click(toggle())
  expect(sidebar()).toHaveAttribute('data-collapsed', 'false')
})

test('a collapsed sidebar shows no text labels but every link keeps its name', async () => {
  const user = userEvent.setup()
  renderShell()
  await user.click(toggle())
  expect(screen.queryByText('Mistake Flashcards')).not.toBeInTheDocument()
  for (const name of [
    'Dashboard',
    'Tech Mock Interview',
    'English Writing & Speaking',
    'Mistake Flashcards',
    'CV & JD Profile',
  ]) {
    expect(screen.getByRole('link', { name })).toBeInTheDocument()
  }
})

test('the toggle works from the keyboard with Enter and Space', async () => {
  const user = userEvent.setup()
  renderShell()
  toggle().focus()
  await user.keyboard('{Enter}')
  expect(sidebar()).toHaveAttribute('data-collapsed', 'true')
  await user.keyboard(' ')
  expect(sidebar()).toHaveAttribute('data-collapsed', 'false')
})

test('the header has notifications and the account avatar', () => {
  renderShell()
  expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument()
  expect(screen.getByLabelText('Account: BoyTay')).toHaveTextContent('BT')
})

const queryToggle = () => screen.queryByRole('button', { name: 'Collapse or expand sidebar' })

test('renders the top bar when narrow and hides the collapse toggle', () => {
  setViewportWidth(360)
  renderShell()
  expect(sidebar()).toHaveAttribute('data-variant', 'top')
  expect(queryToggle()).not.toBeInTheDocument()
  expect(screen.queryByText('Mistake Flashcards')).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Mistake Flashcards' })).toBeInTheDocument()
})

test('renders the rail when medium whatever the toggle says', () => {
  setViewportWidth(800)
  renderShell()
  expect(sidebar()).toHaveAttribute('data-variant', 'rail')
  expect(queryToggle()).not.toBeInTheDocument()
})

test("keeps the user's collapse choice when returning to wide", async () => {
  const user = userEvent.setup()
  renderShell()
  expect(sidebar()).toHaveAttribute('data-variant', 'full')

  act(() => setViewportWidth(800))
  expect(sidebar()).toHaveAttribute('data-variant', 'rail')
  act(() => setViewportWidth(1440))
  expect(sidebar()).toHaveAttribute('data-variant', 'full')

  await user.click(toggle())
  act(() => setViewportWidth(360))
  expect(sidebar()).toHaveAttribute('data-variant', 'top')
  act(() => setViewportWidth(1440))
  expect(sidebar()).toHaveAttribute('data-variant', 'rail')
  expect(toggle()).toHaveAttribute('aria-expanded', 'false')
})

test('skip link is the first focusable and targets main', async () => {
  const user = userEvent.setup()
  renderShell()
  await user.tab()
  const skip = screen.getByRole('link', { name: 'Skip to main content' })
  expect(skip).toHaveFocus()
  expect(skip).toHaveAttribute('href', '#main')
  await user.keyboard('{Enter}')
  const main = screen.getByRole('main')
  expect(main).toHaveAttribute('id', 'main')
  expect(main).toHaveFocus()
})

test('header shows the empty streak and stays usable when the stats fail', async () => {
  fetchDashboardStats.mockRejectedValueOnce(new Error('offline'))
  const user = userEvent.setup()
  renderShell('/profile')
  await act(async () => {})
  expect(screen.getByText('– Day Streak')).toBeInTheDocument()
  await user.click(toggle())
  expect(sidebar()).toHaveAttribute('data-variant', 'rail')
  expect(screen.getByRole('link', { name: 'Mistake Flashcards' })).toBeInTheDocument()
})
