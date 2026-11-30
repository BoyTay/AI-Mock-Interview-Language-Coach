import { api } from './client'

export async function createFlashcard(card) {
  const { data } = await api.post('/flashcards', card)
  return data
}

export async function fetchDueFlashcards(limit = 20) {
  const { data } = await api.get('/flashcards/due', { params: { limit } })
  return data
}

export async function reviewFlashcard(id, q) {
  const { data } = await api.patch(`/flashcards/${id}/review`, { q })
  return data
}

export function describeFlashcardError(error) {
  if (!error.response) return "Can't connect to the server. Check your connection and try again."
  return error.response.data?.error?.message ?? 'Something went wrong. Please try again.'
}
