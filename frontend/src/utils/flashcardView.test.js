import { GRADES, RATING_ORDER, cardView, formatInterval, textSize } from './flashcardView'

test('grades and button order follow SM-2 and the screen', () => {
  expect(GRADES).toEqual({ again: 0, hard: 1, good: 3, easy: 5 })
  expect(RATING_ORDER).toEqual(['again', 'hard', 'good', 'easy'])
})

test.each([
  [1, '1d'],
  [29, '29d'],
  [30, '1mo'],
  [45, '2mo'],
  [364, '12mo'],
  [365, '1y'],
  [548, '1.5y'],
  [730, '2y'],
])('formatInterval(%i) is %s', (days, text) => {
  expect(formatInterval(days)).toBe(text)
})

test('cardView maps each known source type', () => {
  expect(cardView('GRAMMAR_ERROR')).toEqual({
    tag: 'Grammar Mistake',
    tone: 'r',
    frontCap: 'Find and fix the mistake',
    backCap: 'Correction',
  })
  expect(cardView('VOCABULARY')).toEqual({
    tag: 'Vocabulary Upgrade',
    tone: 's',
    frontCap: 'Upgrade the phrase',
    backCap: 'Upgrade',
  })
  expect(cardView('TECH_CONCEPT')).toEqual({
    tag: 'Tech Concept',
    tone: 'i',
    frontCap: 'Technical question',
    backCap: 'Answer',
  })
})

test('cardView falls back to a plain flashcard', () => {
  const plain = { tag: 'Flashcard', tone: 'i', frontCap: 'Question', backCap: 'Answer' }
  expect(cardView('SOMETHING')).toEqual(plain)
  expect(cardView(undefined)).toEqual(plain)
})

test('textSize steps down at 120 and 300 characters', () => {
  expect(textSize('a'.repeat(120))).toBe('lg')
  expect(textSize('a'.repeat(121))).toBe('md')
  expect(textSize('a'.repeat(300))).toBe('md')
  expect(textSize('a'.repeat(301))).toBe('sm')
})
