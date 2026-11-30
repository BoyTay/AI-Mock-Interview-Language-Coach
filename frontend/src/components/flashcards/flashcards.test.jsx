import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { fetchDueFlashcards, reviewFlashcard } from '@/api/flashcards'
import Flashcards from '@/pages/Flashcards'

vi.mock('@/api/flashcards', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchDueFlashcards: vi.fn(),
  reviewFlashcard: vi.fn(),
}))

const TECH = {
  id: 1,
  source_type: 'TECH_CONCEPT',
  front_content: 'Why is counter++ not thread-safe?',
  back_content: 'It is a read-modify-write.',
  explanation: null,
  source_label: 'Mock Interview · Nov 27 · Q3',
  next_intervals: { again: 1, hard: 1, good: 6, easy: 6 },
}
const GRAMMAR = {
  id: 2,
  source_type: 'GRAMMAR_ERROR',
  front_content: 'Many learners spends hours scrolling.',
  back_content: 'Many learners spend hours scrolling.',
  explanation: 'Subject-verb agreement.',
  source_label: null,
  next_intervals: { again: 1, hard: 1, good: 1, easy: 1 },
}

const card = () => screen.getByRole('button', { name: /Flashcard\. Press to flip/ })
const rating = (name) => screen.getByRole('button', { name: new RegExp(`^${name}`) })
const RATINGS = ['Again', 'Hard', 'Good', 'Easy']

beforeEach(() => {
  fetchDueFlashcards.mockReset().mockResolvedValue({ cards: [TECH, GRAMMAR], total_due: 2 })
  reviewFlashcard.mockReset().mockImplementation((id) => Promise.resolve({ id }))
})

const renderPage = () => render(<Flashcards />, { wrapper: MemoryRouter })

async function renderReady() {
  renderPage()
  await screen.findByText('Card 1 of 2 due today')
}

test('shows loading then card 1 of 2 with rating locked', async () => {
  renderPage()
  expect(screen.getByText('Loading your cards…')).toBeInTheDocument()
  expect(await screen.findByText('Card 1 of 2 due today')).toBeInTheDocument()
  expect(screen.getByRole('heading', { level: 1, name: 'Mistake Flashcards' })).toBeInTheDocument()
  expect(screen.getAllByText('Tech Concept').length).toBeGreaterThan(0)
  expect(screen.getByText('Mock Interview · Nov 27 · Q3')).toBeInTheDocument()
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '2')
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0')
  for (const name of RATINGS) expect(rating(name)).toBeDisabled()
})

test('the next card mounts face-up, so its answer never shows during the flip back', async () => {
  const user = userEvent.setup()
  await renderReady()
  await user.click(card())
  const first = card()
  await user.click(rating('Good'))
  await screen.findByText('Card 2 of 2 due today')
  expect(card()).not.toBe(first)
})

test('rating with the mouse sends the grade and moves on', async () => {
  const user = userEvent.setup()
  await renderReady()
  await user.click(card())
  expect(rating('Good')).toHaveAccessibleName('Good 6d')
  await user.click(rating('Good'))
  expect(reviewFlashcard).toHaveBeenCalledWith(1, 3)
  expect(await screen.findByText('Card 2 of 2 due today')).toBeInTheDocument()
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1')
  expect(card()).toHaveAttribute('aria-pressed', 'false')
  expect(card()).toHaveFocus()
})

test('space flips and number keys rate', async () => {
  const user = userEvent.setup()
  await renderReady()
  document.body.focus()
  await user.keyboard(' ')
  expect(card()).toHaveAttribute('aria-pressed', 'true')
  card().blur()
  await user.keyboard('1')
  expect(reviewFlashcard).toHaveBeenCalledWith(1, 0)
  await screen.findByText('Many learners spends hours scrolling.')
  expect(screen.getByText('Card 1 of 2 due today')).toBeInTheDocument()

  card().blur()
  await user.keyboard(' ')
  await user.keyboard('3')
  expect(reviewFlashcard).toHaveBeenLastCalledWith(2, 3)
  expect(await screen.findByText('Review again')).toBeInTheDocument()
  expect(screen.getByText('Card 2 of 2 due today')).toBeInTheDocument()

  card().blur()
  await user.keyboard(' ')
  expect(screen.getByText('Practice round: already scheduled for tomorrow')).toBeInTheDocument()
  await user.keyboard('4')
  expect(reviewFlashcard).toHaveBeenCalledTimes(2)
  expect(await screen.findByText('Session complete')).toBeInTheDocument()
  expect(screen.getByText('1 card you rated Again is due again tomorrow.')).toBeInTheDocument()
})

test('number keys do nothing before the card is flipped', async () => {
  const user = userEvent.setup()
  await renderReady()
  await user.keyboard('3')
  expect(reviewFlashcard).not.toHaveBeenCalled()
})

test('space on a focused button is left to the browser', async () => {
  const user = userEvent.setup()
  await renderReady()
  card().focus()
  await user.keyboard(' ')
  expect(card()).toHaveAttribute('aria-pressed', 'true')
})

test('keys typed in an input are ignored', async () => {
  const user = userEvent.setup()
  await renderReady()
  const input = document.createElement('input')
  document.body.appendChild(input)
  try {
    input.focus()
    await user.keyboard(' 1')
    expect(card()).toHaveAttribute('aria-pressed', 'false')
    expect(reviewFlashcard).not.toHaveBeenCalled()
  } finally {
    input.remove()
  }
})

test('finishing shows Session complete with focus on the heading', async () => {
  const user = userEvent.setup()
  await renderReady()
  await user.click(card())
  await user.click(rating('Good'))
  await screen.findByText('Card 2 of 2 due today')
  await user.click(card())
  await user.click(rating('Good'))
  expect(await screen.findByText('2 of 2 reviewed')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Session complete' })).toHaveFocus()
  expect(screen.getByRole('link', { name: 'Back to Dashboard' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /^Again/ })).not.toBeInTheDocument()
})

test('a failed rating keeps the card and shows the error', async () => {
  reviewFlashcard.mockRejectedValueOnce({ response: { status: 500, data: { error: { message: 'Database is down.' } } } })
  const user = userEvent.setup()
  await renderReady()
  await user.click(card())
  await user.click(rating('Good'))
  expect(await screen.findByRole('alert')).toHaveTextContent('Database is down.')
  expect(screen.getByText('Card 1 of 2 due today')).toBeInTheDocument()
  expect(rating('Good')).toBeEnabled()
})

test('no due cards shows the empty state', async () => {
  fetchDueFlashcards.mockResolvedValue({ cards: [], total_due: 0 })
  renderPage()
  expect(await screen.findByRole('heading', { name: 'No cards due today' })).toBeInTheDocument()
  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
})

test('a load error shows Retry and Retry reloads', async () => {
  fetchDueFlashcards.mockRejectedValueOnce(new Error('Network Error'))
  const user = userEvent.setup()
  renderPage()
  expect(
    await screen.findByText("Can't connect to the server. Check your connection and try again."),
  ).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Retry' }))
  expect(await screen.findByText('Card 1 of 2 due today')).toBeInTheDocument()
  expect(fetchDueFlashcards).toHaveBeenCalledTimes(2)
})

test('more cards due offers the next batch, which reloads', async () => {
  fetchDueFlashcards.mockResolvedValueOnce({ cards: [TECH], total_due: 2 })
  fetchDueFlashcards.mockResolvedValueOnce({ cards: [GRAMMAR], total_due: 1 })
  const user = userEvent.setup()
  renderPage()
  await screen.findByText('Card 1 of 1 due today')
  await user.click(card())
  await user.click(rating('Easy'))
  await user.click(await screen.findByRole('button', { name: 'Review next batch (1 due)' }))
  expect(await screen.findByText('Card 1 of 1 due today')).toBeInTheDocument()
  await waitFor(() => expect(screen.getByText('Many learners spends hours scrolling.')).toBeInTheDocument())
})
