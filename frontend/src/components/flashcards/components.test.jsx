import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import FlipCard from './FlipCard'
import NoCardsDue from './NoCardsDue'
import RatingButtons from './RatingButtons'
import SessionComplete from './SessionComplete'

const grammar = {
  id: 1,
  source_type: 'GRAMMAR_ERROR',
  front_content: 'Many learners spends hours scrolling.',
  back_content: 'Many learners spend hours scrolling.',
  explanation: 'Subject-verb agreement.',
  source_label: 'IELTS Task 2 · Oct 18',
  next_intervals: { again: 1, hard: 1, good: 6, easy: 6 },
}

const INTERVALS = { again: 1, hard: 1, good: 6, easy: 45 }
const ratingProps = { disabled: false, intervals: INTERVALS, repeat: false, sending: false, error: null, onRate: () => {} }

test('FlipCard shows the captions and label for the source type', () => {
  render(<FlipCard card={grammar} flipped={false} onFlip={() => {}} />)
  expect(screen.getByText('Find and fix the mistake')).toBeInTheDocument()
  expect(screen.getByText('IELTS Task 2 · Oct 18')).toBeInTheDocument()
  expect(screen.getByText('Many learners spends hours scrolling.')).toBeInTheDocument()
  expect(screen.getByText('Correction')).toBeInTheDocument()
  expect(screen.getByText('Grammar Mistake')).toBeInTheDocument()
  expect(screen.getByText('Subject-verb agreement.')).toBeInTheDocument()
})

test('FlipCard leaves out a missing label and explanation', () => {
  const { container } = render(
    <FlipCard card={{ ...grammar, source_label: null, explanation: null }} flipped onFlip={() => {}} />,
  )
  expect(container.querySelector('[data-source-label]')).toBeNull()
  expect(container.querySelector('[data-explanation]')).toBeNull()
  expect(screen.queryByText('Subject-verb agreement.')).not.toBeInTheDocument()
})

test('FlipCard keeps line breaks on the back', () => {
  const vocab = { ...grammar, source_type: 'VOCABULARY', back_content: 'C1: superb\nC2: sublime' }
  render(<FlipCard card={vocab} flipped onFlip={() => {}} />)
  expect(screen.getByText(/C1: superb/)).toHaveClass('whitespace-pre-line')
  expect(screen.getByText('Upgrade the phrase')).toBeInTheDocument()
})

test('FlipCard shrinks long text', () => {
  render(<FlipCard card={{ ...grammar, front_content: 'x'.repeat(400) }} flipped={false} onFlip={() => {}} />)
  expect(screen.getByText('x'.repeat(400))).toHaveClass('text-base')
})

test('RatingButtons shows the server intervals', () => {
  render(<RatingButtons {...ratingProps} />)
  expect(screen.getByRole('button', { name: 'Again 1d' })).toBeEnabled()
  expect(screen.getByRole('button', { name: 'Hard 1d' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Good 6d' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Easy 2mo' })).toBeInTheDocument()
  expect(screen.getByText('How well did you remember it?')).toBeInTheDocument()
  expect(screen.getByText('Space to flip · 1–4 to rate')).toBeInTheDocument()
})

test('RatingButtons before the flip asks to flip', () => {
  render(<RatingButtons {...ratingProps} disabled />)
  expect(screen.getByText('Flip the card to rate your recall')).toBeInTheDocument()
  for (const name of ['Again 1d', 'Hard 1d', 'Good 6d', 'Easy 2mo']) {
    expect(screen.getByRole('button', { name })).toBeDisabled()
  }
})

test('RatingButtons on a repeat shows no intervals and the practice prompt', () => {
  render(<RatingButtons {...ratingProps} repeat />)
  for (const name of ['Again', 'Hard', 'Good', 'Easy']) {
    expect(screen.getByRole('button', { name })).toBeEnabled()
  }
  expect(screen.getByText('Practice round: already scheduled for tomorrow')).toBeInTheDocument()
})

test('RatingButtons locks while sending and shows the error', () => {
  render(<RatingButtons {...ratingProps} sending error="Database is down." />)
  for (const name of [/^Again/, /^Hard/, /^Good/, /^Easy/]) {
    expect(screen.getByRole('button', { name })).toBeDisabled()
  }
  expect(screen.getByRole('alert')).toHaveTextContent('Database is down.')
})

test('RatingButtons calls onRate with the button name', async () => {
  const onRate = vi.fn()
  render(<RatingButtons {...ratingProps} onRate={onRate} />)
  await userEvent.setup().click(screen.getByRole('button', { name: /^Hard/ }))
  expect(onRate).toHaveBeenCalledWith('hard')
})

test('SessionComplete with Again cards and more due', async () => {
  const onNextBatch = vi.fn()
  render(<SessionComplete total={3} againCount={2} remainingDue={22} onNextBatch={onNextBatch} />, {
    wrapper: MemoryRouter,
  })
  expect(screen.getByRole('heading', { name: 'Session complete' })).toBeInTheDocument()
  expect(screen.getByText('You reviewed all 3 cards due today.')).toBeInTheDocument()
  expect(screen.getByText('2 cards you rated Again are due again tomorrow.')).toBeInTheDocument()
  expect(screen.queryByRole('link', { name: 'Back to Dashboard' })).not.toBeInTheDocument()
  await userEvent.setup().click(screen.getByRole('button', { name: 'Review next batch (22 due)' }))
  expect(onNextBatch).toHaveBeenCalled()
})

test('SessionComplete singular and nothing left', () => {
  render(<SessionComplete total={1} againCount={1} remainingDue={0} onNextBatch={() => {}} />, {
    wrapper: MemoryRouter,
  })
  expect(screen.getByText('You reviewed all 1 card due today.')).toBeInTheDocument()
  expect(screen.getByText('1 card you rated Again is due again tomorrow.')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Back to Dashboard' })).toHaveAttribute('href', '/')
  expect(screen.queryByRole('button', { name: /Review next batch/ })).not.toBeInTheDocument()
})

test('SessionComplete without Again', () => {
  render(<SessionComplete total={2} againCount={0} remainingDue={0} onNextBatch={() => {}} />, {
    wrapper: MemoryRouter,
  })
  expect(screen.queryByText(/rated Again/)).not.toBeInTheDocument()
})

test('NoCardsDue shows the copy and the dashboard link', () => {
  render(<NoCardsDue />, { wrapper: MemoryRouter })
  expect(screen.getByRole('heading', { name: 'No cards due today' })).toBeInTheDocument()
  expect(
    screen.getByText(
      "Cards you save from interview reports and Writing or Speaking feedback show up here when they're due.",
    ),
  ).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Back to Dashboard' })).toHaveAttribute('href', '/')
})
