// How a flashcard from the API is shown on the review screen.

// Button name -> SM-2 grade q sent to PATCH /flashcards/{id}/review.
export const GRADES = { again: 0, hard: 1, good: 3, easy: 5 }
// Order of the rating buttons on screen; keys 1-4 follow it.
export const RATING_ORDER = ['again', 'hard', 'good', 'easy']

const VIEWS = {
  GRAMMAR_ERROR: { tag: 'Grammar Mistake', tone: 'r', frontCap: 'Find and fix the mistake', backCap: 'Correction' },
  VOCABULARY: { tag: 'Vocabulary Upgrade', tone: 's', frontCap: 'Upgrade the phrase', backCap: 'Upgrade' },
  TECH_CONCEPT: { tag: 'Tech Concept', tone: 'i', frontCap: 'Technical question', backCap: 'Answer' },
}
const PLAIN = { tag: 'Flashcard', tone: 'i', frontCap: 'Question', backCap: 'Answer' }

export function cardView(sourceType) {
  return VIEWS[sourceType] ?? PLAIN
}

// Days until the next review, short enough for a button: 6d, 2mo, 1.5y.
export function formatInterval(days) {
  if (days < 30) return `${days}d`
  if (days < 365) return `${Math.round(days / 30)}mo`
  return `${Number((days / 365).toFixed(1))}y`
}

// Long card text gets a smaller font so it fits the fixed-height card.
export function textSize(text) {
  if (text.length <= 120) return 'lg'
  if (text.length <= 300) return 'md'
  return 'sm'
}
