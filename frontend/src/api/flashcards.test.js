import { api } from './client'
import { createFlashcard, describeFlashcardError, fetchDueFlashcards, reviewFlashcard } from './flashcards'

afterEach(() => vi.restoreAllMocks())

test('createFlashcard posts the card and returns the saved one', async () => {
  const saved = { id: 3, source_type: 'VOCABULARY' }
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: saved })
  const card = { source_type: 'VOCABULARY', front_content: 'good', back_content: 'C1: superb', explanation: null }

  expect(await createFlashcard(card)).toEqual(saved)
  expect(post).toHaveBeenCalledWith('/flashcards', card)
})

test('fetchDueFlashcards gets the due batch with the limit', async () => {
  const batch = { cards: [{ id: 1 }], total_due: 1 }
  const get = vi.spyOn(api, 'get').mockResolvedValue({ data: batch })

  expect(await fetchDueFlashcards()).toEqual(batch)
  expect(get).toHaveBeenCalledWith('/flashcards/due', { params: { limit: 20 } })
})

test('reviewFlashcard patches the grade', async () => {
  const updated = { id: 7, interval_days: 6 }
  const patch = vi.spyOn(api, 'patch').mockResolvedValue({ data: updated })

  expect(await reviewFlashcard(7, 3)).toEqual(updated)
  expect(patch).toHaveBeenCalledWith('/flashcards/7/review', { q: 3 })
})

test('describeFlashcardError covers network, server message and fallback', () => {
  expect(describeFlashcardError(new Error('Network Error'))).toBe(
    "Can't connect to the server. Check your connection and try again.",
  )
  expect(
    describeFlashcardError({ response: { status: 500, data: { error: { code: 'X', message: 'Database is down.' } } } }),
  ).toBe('Database is down.')
  expect(describeFlashcardError({ response: { status: 502, data: '<html>' } })).toBe(
    'Something went wrong. Please try again.',
  )
})
