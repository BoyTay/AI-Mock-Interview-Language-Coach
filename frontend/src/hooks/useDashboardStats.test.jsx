import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter } from 'react-router-dom'
import { STATS } from '@/test/fixtures/dashboardStats'
import { useDashboardStats } from './useDashboardStats'

function Probe({ fetcher }) {
  const { status, data, refetch } = useDashboardStats(fetcher)
  return (
    <>
      <span data-testid="status">{status}</span>
      <span data-testid="total">{data?.sessions.total ?? ''}</span>
      <button type="button" onClick={refetch}>
        refetch
      </button>
      <Link to="/other">other</Link>
    </>
  )
}

function renderProbe(fetcher) {
  render(
    <MemoryRouter>
      <Probe fetcher={fetcher} />
    </MemoryRouter>,
  )
}

const status = () => screen.getByTestId('status')
const total = () => screen.getByTestId('total')
const withTotal = (n) => ({ ...STATS, sessions: { ...STATS.sessions, total: n } })

function deferred() {
  let resolve
  const promise = new Promise((r) => {
    resolve = r
  })
  return { promise, resolve }
}

test('starts loading, then ready with data', async () => {
  const fetcher = vi.fn().mockResolvedValue(STATS)
  renderProbe(fetcher)
  expect(status()).toHaveTextContent('loading')
  await waitFor(() => expect(status()).toHaveTextContent('ready'))
  expect(total()).toHaveTextContent('48')
})

test('refetches on navigation and keeps the old data meanwhile', async () => {
  const user = userEvent.setup()
  const fetcher = vi.fn().mockResolvedValueOnce(STATS).mockReturnValueOnce(new Promise(() => {}))
  renderProbe(fetcher)
  await waitFor(() => expect(total()).toHaveTextContent('48'))

  await user.click(screen.getByRole('link', { name: 'other' }))
  expect(fetcher).toHaveBeenCalledTimes(2)
  expect(status()).toHaveTextContent('ready')
  expect(total()).toHaveTextContent('48')
})

test('ignores a response that arrives after a newer one', async () => {
  const user = userEvent.setup()
  const slow = deferred()
  const fetcher = vi.fn().mockReturnValueOnce(slow.promise).mockResolvedValueOnce(withTotal(2))
  renderProbe(fetcher)

  await user.click(screen.getByRole('link', { name: 'other' }))
  await waitFor(() => expect(total()).toHaveTextContent('2'))

  slow.resolve(withTotal(1))
  await slow.promise
  await new Promise((r) => setTimeout(r, 0))
  expect(total()).toHaveTextContent('2')
})

test('an error with no data shows the error state, and refetch recovers', async () => {
  const user = userEvent.setup()
  const fetcher = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce(STATS)
  renderProbe(fetcher)
  await waitFor(() => expect(status()).toHaveTextContent('error'))

  await user.click(screen.getByRole('button', { name: 'refetch' }))
  await waitFor(() => expect(status()).toHaveTextContent('ready'))
  expect(total()).toHaveTextContent('48')
})

test('an error after data keeps the data', async () => {
  const user = userEvent.setup()
  const fetcher = vi.fn().mockResolvedValueOnce(STATS).mockRejectedValueOnce(new Error('down'))
  renderProbe(fetcher)
  await waitFor(() => expect(total()).toHaveTextContent('48'))

  await user.click(screen.getByRole('link', { name: 'other' }))
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2))
  await new Promise((r) => setTimeout(r, 0))
  expect(status()).toHaveTextContent('ready')
  expect(total()).toHaveTextContent('48')
})

test('retrying after an error shows loading while the request runs', async () => {
  const user = userEvent.setup()
  const fetcher = vi.fn().mockRejectedValueOnce(new Error('down')).mockReturnValueOnce(new Promise(() => {}))
  renderProbe(fetcher)
  await waitFor(() => expect(status()).toHaveTextContent('error'))

  await user.click(screen.getByRole('button', { name: 'refetch' }))
  expect(status()).toHaveTextContent('loading')
})
