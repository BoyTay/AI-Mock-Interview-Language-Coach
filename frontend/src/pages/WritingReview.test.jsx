import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router-dom'
import { fetchWritingSubmission } from '@/api/writing'
import { routes } from '@/routes'

vi.mock('@/api/writing', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchWritingSubmission: vi.fn(),
}))

const criterion = (score) => ({ score, feedback: `Feedback at ${score}` })

const essay = () => within(screen.getByRole('region', { name: 'Submitted essay' }))

const SUBMISSION = {
  id: 7,
  task_type: 'IELTS_TASK2',
  prompt_topic: 'Some people think technology makes education worse.',
  user_essay: 'Technology change how students learn.\n\nIt help them a lot.',
  word_count: 11,
  overall_band: 6.5,
  band_scores: {
    task_response: criterion(6.5),
    coherence_cohesion: criterion(7),
    lexical_resource: criterion(6),
    grammatical_range: criterion(6.5),
  },
  sentence_corrections: [
    {
      original_sentence: 'Technology change how students learn.',
      corrected_sentence: 'Technology changes how students learn.',
      error_category: 'Subject-Verb Agreement',
      explanation: 'A singular subject takes a singular verb.',
    },
  ],
  upgraded_vocab: [{ basic_word: 'a lot', advanced_alternative: 'considerably', c2_alternative: null, context_example: 'It helps them considerably.' }],
  band_delta: null,
  created_at: '2026-11-29T10:52:02',
}

function renderReview() {
  const router = createMemoryRouter(routes, { initialEntries: ['/english/writing/7'] })
  render(<RouterProvider router={router} />)
}

beforeEach(() => {
  fetchWritingSubmission.mockReset().mockResolvedValue(SUBMISSION)
  localStorage.clear()
})

test('shows the submitted essay and its grading, read-only', async () => {
  renderReview()
  expect(screen.getByRole('heading', { level: 1, name: 'Writing feedback' })).toBeInTheDocument()
  expect(await screen.findByText('Some people think technology makes education worse.')).toBeInTheDocument()
  expect(screen.getByText('IELTS Writing Task 2')).toBeInTheDocument()
  expect(screen.getByText('Nov 29, 2026')).toBeInTheDocument()
  expect(essay().getByText('It help them a lot.')).toBeInTheDocument()
  expect(screen.getByRole('img', { name: 'Overall band 6.5' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Write a new essay →' })).toHaveAttribute('href', '/english/writing')
  expect(fetchWritingSubmission).toHaveBeenCalledWith('7')
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
})

test('leaves the writing draft untouched', async () => {
  localStorage.setItem('writing-draft:ielts', 'my draft')
  renderReview()
  await screen.findByText('Some people think technology makes education worse.')
  expect(localStorage.getItem('writing-draft:ielts')).toBe('my draft')
})

test('WritingReview shows loading', () => {
  fetchWritingSubmission.mockReturnValue(new Promise(() => {}))
  renderReview()
  expect(screen.getByRole('status')).toHaveTextContent('Loading submission')
})

test('a missing submission says so and links back', async () => {
  fetchWritingSubmission.mockReset().mockRejectedValue({ response: { status: 404 } })
  renderReview()
  expect(await screen.findByText("We couldn't find this submission")).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Back to Writing Coach' })).toHaveAttribute('href', '/english/writing')
})

test('another error offers to try again', async () => {
  const user = userEvent.setup()
  fetchWritingSubmission.mockReset().mockRejectedValueOnce({}).mockResolvedValueOnce(SUBMISSION)
  renderReview()
  expect(await screen.findByText("Couldn't load this submission. Check your connection and try again.")).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByRole('region', { name: 'Submitted essay' })).toHaveTextContent('It help them a lot.')
})
