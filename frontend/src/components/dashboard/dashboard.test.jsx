import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { STATS } from '@/test/fixtures/dashboardStats'
import { toMetrics, toRecentRows } from '@/utils/dashboard'
import MetricCards from './MetricCards'
import RecentSessions from './RecentSessions'

function renderCards(stats = STATS) {
  return render(
    <MemoryRouter>
      <MetricCards metrics={toMetrics(stats)} />
    </MemoryRouter>,
  )
}

function renderTable() {
  render(
    <MemoryRouter>
      <RecentSessions rows={toRecentRows(STATS.recent)} />
    </MemoryRouter>,
  )
}

const withDelta = (delta) => ({ ...STATS, sessions: { ...STATS.sessions, delta } })

test('shows the four metric cards with their values', () => {
  renderCards()
  for (const title of ['Total Mock Sessions', 'Avg Technical Score', 'Estimated English Band', 'Due Flashcards Today']) {
    expect(screen.getByText(title)).toBeInTheDocument()
  }
  for (const value of ['48', '76', '6.5', '23']) {
    expect(screen.getByText(value)).toBeInTheDocument()
  }
  expect(screen.getByText('Target band 7.0')).toBeInTheDocument()
})

test('the sessions sub-line is coloured by its trend', () => {
  const { unmount } = renderCards()
  expect(screen.getByText('+6 sessions vs last week')).toHaveClass('text-emerald-400')
  unmount()

  const second = renderCards(withDelta(-2))
  expect(screen.getByText('−2 sessions vs last week')).toHaveClass('text-rose-400')
  second.unmount()

  renderCards(withDelta(0))
  expect(screen.getByText('Same as last week')).toHaveClass('text-slate-400')
})

test('Start review links to the flashcards page', () => {
  renderCards()
  expect(screen.getByRole('link', { name: 'Start review →' })).toHaveAttribute('href', '/flashcards')
})

test('recent sessions table has the design columns and six rows', () => {
  renderTable()
  for (const name of ['Session type', 'Topic / Role', 'Score', 'Date', 'Action']) {
    expect(screen.getByRole('columnheader', { name })).toBeInTheDocument()
  }
  const body = screen.getAllByRole('rowgroup')[1]
  expect(within(body).getAllByRole('row')).toHaveLength(6)
})

test('View Feedback opens the interview report and the writing review', () => {
  renderTable()
  const hrefs = screen.getAllByRole('link', { name: 'View Feedback' }).map((a) => a.getAttribute('href'))
  expect(hrefs).toEqual(['/interview/41/report', '/english/writing/7', '/interview/40/report', '/english/writing/6'])
})

test('View Feedback is disabled for speaking, with a coming-soon note', () => {
  renderTable()
  const buttons = screen.getAllByRole('button', { name: 'View Feedback' })
  expect(buttons).toHaveLength(2)
  for (const button of buttons) {
    expect(button).toBeDisabled()
    expect(button).toHaveAccessibleDescription('Speaking feedback review is coming soon')
  }
})

test('score badges use the tone of the score', () => {
  renderTable()
  expect(screen.getByText('84 / 100').className).toContain('text-emerald-400')
  expect(screen.getByText('62 / 100').className).toContain('text-amber-400')
  expect(screen.getByText('Band 5.5').className).toContain('text-rose-400')
})
