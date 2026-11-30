import { act, renderHook, waitFor } from '@testing-library/react'
import { fetchDueFlashcards, reviewFlashcard } from '@/api/flashcards'
import { useReviewSession } from './useReviewSession'

vi.mock('@/api/flashcards', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchDueFlashcards: vi.fn(),
  reviewFlashcard: vi.fn(),
}))

const card = (id) => ({
  id,
  source_type: 'TECH_CONCEPT',
  front_content: `Front ${id}`,
  back_content: `Back ${id}`,
  explanation: null,
  source_label: null,
  next_intervals: { again: 1, hard: 1, good: 6, easy: 6 },
})
const BATCH = { cards: [card(1), card(2), card(3)], total_due: 25 }

const httpError = (status, code, message) => ({ response: { status, data: { error: { code, message } } } })

beforeEach(() => {
  fetchDueFlashcards.mockReset().mockResolvedValue(BATCH)
  reviewFlashcard.mockReset().mockImplementation((id) => Promise.resolve(card(id)))
})

async function setup() {
  const hook = renderHook(() => useReviewSession())
  await waitFor(() => expect(hook.result.current.status).toBe('reviewing'))
  return hook
}

async function flipAndRate(result, name) {
  act(() => result.current.flip())
  await act(() => result.current.rate(name))
}

test('loads the batch and starts at card 1 of 3', async () => {
  const { result } = await setup()
  expect(fetchDueFlashcards).toHaveBeenCalledWith(20)
  expect(result.current.position).toBe(1)
  expect(result.current.total).toBe(3)
  expect(result.current.remainingDue).toBe(22)
  expect(result.current.card.id).toBe(1)
  expect(result.current.repeat).toBe(false)
  expect(result.current.flipped).toBe(false)
  expect(result.current.progressPct).toBe(0)
})

test('an empty batch is the empty state', async () => {
  fetchDueFlashcards.mockResolvedValue({ cards: [], total_due: 0 })
  const { result } = renderHook(() => useReviewSession())
  await waitFor(() => expect(result.current.status).toBe('empty'))
  expect(result.current.card).toBeNull()
})

test('a load failure is the error state and reload recovers', async () => {
  fetchDueFlashcards.mockRejectedValueOnce(new Error('Network Error'))
  const { result } = renderHook(() => useReviewSession())
  await waitFor(() => expect(result.current.status).toBe('error'))
  expect(result.current.loadError).toBe("Can't connect to the server. Check your connection and try again.")

  await act(() => result.current.reload())
  expect(result.current.status).toBe('reviewing')
  expect(result.current.loadError).toBeNull()
})

test('rating before flipping does nothing', async () => {
  const { result } = await setup()
  await act(() => result.current.rate('good'))
  expect(reviewFlashcard).not.toHaveBeenCalled()
  expect(result.current.position).toBe(1)
})

test('a good rating sends q 3 and moves to the next card', async () => {
  const { result } = await setup()
  const step = result.current.step
  await flipAndRate(result, 'good')
  expect(reviewFlashcard).toHaveBeenCalledWith(1, 3)
  expect(result.current.position).toBe(2)
  expect(result.current.card.id).toBe(2)
  expect(result.current.flipped).toBe(false)
  expect(result.current.cleared).toBe(1)
  expect(result.current.progressPct).toBe(33)
  expect(result.current.step).toBe(step + 1)
})

test('again sends q 0 and re-queues the card as a repeat', async () => {
  const { result } = await setup()
  await flipAndRate(result, 'again')
  expect(reviewFlashcard).toHaveBeenLastCalledWith(1, 0)
  expect(result.current.position).toBe(1)
  await flipAndRate(result, 'good')
  await flipAndRate(result, 'good')
  expect(result.current.card.id).toBe(1)
  expect(result.current.repeat).toBe(true)
  expect(result.current.position).toBe(3)
  expect(result.current.againCount).toBe(1)
  expect(result.current.status).toBe('reviewing')
})

test('again on a repeated card re-queues it without sending or recounting', async () => {
  const { result } = await setup()
  await flipAndRate(result, 'again')
  await flipAndRate(result, 'good')
  await flipAndRate(result, 'good')
  const step = result.current.step
  await flipAndRate(result, 'again')
  await flipAndRate(result, 'again')
  expect(reviewFlashcard).toHaveBeenCalledTimes(3)
  expect(result.current.againCount).toBe(1)
  expect(result.current.card.id).toBe(1)
  expect(result.current.repeat).toBe(true)
  expect(result.current.position).toBe(3)
  expect(result.current.step).toBe(step + 2)

  await flipAndRate(result, 'good')
  expect(reviewFlashcard).toHaveBeenCalledTimes(3)
  expect(result.current.status).toBe('complete')
  expect(result.current.cleared).toBe(3)
  expect(result.current.progressPct).toBe(100)
  expect(result.current.card).toBeNull()
})

test('a second rate while sending is ignored', async () => {
  let resolve
  reviewFlashcard.mockImplementationOnce(() => new Promise((r) => (resolve = r)))
  const { result } = await setup()
  act(() => result.current.flip())
  act(() => {
    result.current.rate('good')
    result.current.rate('good')
  })
  act(() => {
    result.current.rate('easy')
  })
  expect(reviewFlashcard).toHaveBeenCalledTimes(1)
  expect(result.current.sending).toBe(true)

  await act(async () => resolve(card(1)))
  expect(result.current.sending).toBe(false)
  expect(result.current.position).toBe(2)
})

test('CARD_NOT_DUE counts as saved', async () => {
  reviewFlashcard.mockRejectedValueOnce(httpError(409, 'CARD_NOT_DUE', 'This card is not due for review yet.'))
  const { result } = await setup()
  await flipAndRate(result, 'good')
  expect(result.current.rateError).toBeNull()
  expect(result.current.card.id).toBe(2)
  expect(result.current.cleared).toBe(1)
})

test('a deleted card is skipped', async () => {
  reviewFlashcard.mockRejectedValueOnce(httpError(404, 'NOT_FOUND', 'Card not found'))
  const { result } = await setup()
  await flipAndRate(result, 'again')
  expect(result.current.rateError).toBeNull()
  expect(result.current.card.id).toBe(2)
  expect(result.current.cleared).toBe(1)
  expect(result.current.againCount).toBe(0)
})

test('after a failed rating a different rating is sent and the card leaves once', async () => {
  reviewFlashcard.mockRejectedValueOnce(httpError(500, 'INTERNAL', 'Database is down.'))
  const { result } = await setup()
  await flipAndRate(result, 'good')
  expect(result.current.rateError).toBe('Database is down.')
  expect(result.current.card.id).toBe(1)
  expect(result.current.flipped).toBe(true)
  expect(result.current.sending).toBe(false)

  await act(() => result.current.rate('hard'))
  expect(reviewFlashcard).toHaveBeenLastCalledWith(1, 1)
  expect(result.current.rateError).toBeNull()
  await flipAndRate(result, 'good')
  await flipAndRate(result, 'good')
  expect(result.current.status).toBe('complete')
  expect(result.current.cleared).toBe(3)
})

test('reload starts a fresh session', async () => {
  const { result } = await setup()
  await flipAndRate(result, 'again')
  await flipAndRate(result, 'good')
  await flipAndRate(result, 'good')
  await flipAndRate(result, 'good')
  expect(result.current.status).toBe('complete')
  expect(result.current.againCount).toBe(1)

  await act(() => result.current.reload())
  expect(fetchDueFlashcards).toHaveBeenCalledTimes(2)
  expect(result.current.status).toBe('reviewing')
  expect(result.current.position).toBe(1)
  expect(result.current.cleared).toBe(0)
  expect(result.current.againCount).toBe(0)
  expect(result.current.card.id).toBe(1)
})

test('a rate from a render before the move cannot rate the next card', async () => {
  const { result } = await setup()
  act(() => result.current.flip())
  const staleRate = result.current.rate // a key handler still holding the render where card 1 was flipped
  await act(() => result.current.rate('good'))
  expect(result.current.card.id).toBe(2)

  await act(() => staleRate('again'))
  expect(reviewFlashcard).toHaveBeenCalledTimes(1)
  expect(result.current.card.id).toBe(2)
  expect(result.current.cleared).toBe(1)
  expect(result.current.againCount).toBe(0)
})
