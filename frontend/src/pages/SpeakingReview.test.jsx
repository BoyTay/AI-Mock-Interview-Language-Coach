import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { fetchSpeakingSubmission } from '@/api/speaking'
import { routes } from '@/routes'

vi.mock('@/api/speaking', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchSpeakingSubmission: vi.fn(),
}))

const TRANSCRIPT = 'Yesterday I, um, fixed the issue. The tests is passing.'
const at = (word) => {
  const start = TRANSCRIPT.indexOf(word)
  return { start, end: start + word.length }
}

const SUBMISSION = {
  id: 3,
  prompt_text: 'Give your daily standup update.',
  transcript: TRANSCRIPT,
  duration_seconds: 84,
  words_per_minute: 129,
  overall_band: 7.0,
  band_delta: 0.5,
  summary: 'Clear update and a steady pace.',
  criteria: {
    fluency: { score: 7.5, feedback: 'Steady pace.' },
    pronunciation: { score: 6.5, feedback: 'Word stress slips.' },
    vocabulary: { score: 7.0, feedback: 'Clear technical words.' },
    grammar: { score: 7.0, feedback: 'Agreement slips.' },
  },
  marks: [
    { kind: 'filler', text: 'um', ...at('um'), respelling: null, note: null },
    { kind: 'pronunciation', text: 'issue', ...at('issue'), respelling: 'ISH-oo', note: 'One clear sh sound.' },
  ],
  grammar_corrections: [{ original: 'The tests is', corrected: 'The tests are', explanation: 'Tests is plural.' }],
  vocabulary_upgrades: [],
  filler_count: 1,
  created_at: '2026-11-28T08:00:00',
}

function renderReview() {
  const router = createMemoryRouter(routes, { initialEntries: ['/english/speaking/3'] })
  render(<RouterProvider router={router} />)
}

beforeEach(() => {
  fetchSpeakingSubmission.mockReset().mockResolvedValue(SUBMISSION)
})

test('shows the prompt, transcript, bands and feedback, read-only', async () => {
  renderReview()
  expect(screen.getByRole('heading', { level: 1, name: 'Speaking feedback' })).toBeInTheDocument()
  const prompt = within(await screen.findByRole('region', { name: 'Speaking prompt' }))
  expect(prompt.getByText('Give your daily standup update.')).toBeInTheDocument()
  expect(prompt.getByText('Nov 28, 2026')).toBeInTheDocument()

  expect(screen.getByRole('img', { name: 'Overall band 7.0' })).toBeInTheDocument()
  expect(screen.getByText('Clear update and a steady pace.')).toBeInTheDocument()
  expect(screen.getByText('+0.5 vs your last recording')).toBeInTheDocument()
  const criteria = within(screen.getByRole('list', { name: 'Criteria scores' }))
  expect(criteria.getByText('Steady pace.')).toBeInTheDocument()

  expect(screen.getByRole('tab', { name: 'Transcript' })).toHaveAttribute('aria-selected', 'true')
  expect(screen.getByRole('tabpanel')).toHaveTextContent('Yesterday I,')
  expect(screen.getByRole('button', { name: 'Pronunciation: issue' })).toBeInTheDocument()

  expect(screen.getByRole('link', { name: 'Record a new answer →' })).toHaveAttribute('href', '/english/speaking')
  expect(fetchSpeakingSubmission).toHaveBeenCalledWith('3')
  expect(screen.queryByRole('button', { name: /record|evaluate/i })).not.toBeInTheDocument()
})

test('the Mistakes tab lists the grammar correction', async () => {
  const user = userEvent.setup()
  renderReview()
  await user.click(await screen.findByRole('tab', { name: /Mistakes/ }))
  expect(screen.getByRole('tabpanel')).toHaveTextContent('The tests are')
})

test('SpeakingReview shows loading', () => {
  fetchSpeakingSubmission.mockReturnValue(new Promise(() => {}))
  renderReview()
  expect(screen.getByRole('status')).toHaveTextContent('Loading submission')
})

test('a missing submission says so and links back', async () => {
  fetchSpeakingSubmission.mockReset().mockRejectedValue({ response: { status: 404 } })
  renderReview()
  expect(await screen.findByText("We couldn't find this submission")).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Back to Speaking Coach' })).toHaveAttribute('href', '/english/speaking')
})

test('another error offers to try again', async () => {
  const user = userEvent.setup()
  fetchSpeakingSubmission.mockReset().mockRejectedValueOnce({}).mockResolvedValueOnce(SUBMISSION)
  renderReview()
  expect(await screen.findByText("Couldn't load this submission. Check your connection and try again.")).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByRole('region', { name: 'Speaking prompt' })).toHaveTextContent('Give your daily standup update.')
})
