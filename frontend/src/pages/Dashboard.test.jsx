import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { DashboardStatsContext } from '@/components/layout/DashboardStatsContext'
import { EMPTY_STATS, STATS } from '@/test/fixtures/dashboardStats'
import Dashboard from './Dashboard'

function renderWith(value) {
  const { container } = render(
    <MemoryRouter>
      <DashboardStatsContext.Provider value={{ error: null, refetch: () => {}, ...value }}>
        <Dashboard />
      </DashboardStatsContext.Provider>
    </MemoryRouter>,
  )
  return container.firstChild
}

test('loading shows a skeleton and a busy status', () => {
  const page = renderWith({ status: 'loading', data: null })
  expect(screen.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('Loading dashboard')
  expect(page).toHaveAttribute('aria-busy', 'true')
  expect(screen.queryByText('Competency radar')).not.toBeInTheDocument()
})

test('an error offers to try again', async () => {
  const user = userEvent.setup()
  const refetch = vi.fn()
  renderWith({ status: 'error', data: null, refetch })
  expect(screen.getByText("Couldn't load your dashboard.")).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  expect(refetch).toHaveBeenCalledTimes(1)
})

test('a new user sees the empty state with real due cards and no fake scores', () => {
  renderWith({ status: 'ready', data: EMPTY_STATS })
  expect(screen.getByRole('heading', { name: 'No practice yet' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Start a mock interview' })).toHaveAttribute('href', '/interview')
  expect(screen.getByRole('link', { name: 'Write an essay' })).toHaveAttribute('href', '/english/writing')
  expect(screen.getByText('3')).toBeInTheDocument()
  expect(screen.getAllByText('—')).toHaveLength(2)
  expect(screen.queryByText('Competency radar')).not.toBeInTheDocument()
  expect(screen.queryByText('Recent Practice Sessions')).not.toBeInTheDocument()
})

test('ready shows the charts and the recent sessions', () => {
  const page = renderWith({ status: 'ready', data: STATS })
  expect(screen.getByText('Competency radar')).toBeInTheDocument()
  expect(screen.getByText('Weekly score progression')).toBeInTheDocument()
  expect(screen.getByText('Recent Practice Sessions')).toBeInTheDocument()
  expect(page).not.toHaveAttribute('aria-busy', 'true')
})
