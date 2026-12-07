import { STATS } from '@/test/fixtures/dashboardStats'
import { chartFloor, formatNumber, formatSessionDate, formatWeek, toMetrics, toRecentRows } from './dashboard'

const card = (key, override) => toMetrics({ ...STATS, ...override }).find((m) => m.key === key)
const subOf = (override) => {
  const { sub, trend } = card('sessions', override)
  return { text: sub, trend }
}
const tech = (tech_score) => card('tech', { tech_score: { count: 1, ...tech_score } })
const band = (english_band) => card('band', { english_band: { sample_size: 1, ...english_band } })
const due = (due_cards) => card('due', { due_cards })

test('toMetrics returns the four cards in design order', () => {
  expect(toMetrics(STATS).map((m) => [m.key, m.title])).toEqual([
    ['sessions', 'Total Mock Sessions'],
    ['tech', 'Avg Technical Score'],
    ['band', 'Estimated English Band'],
    ['due', 'Due Flashcards Today'],
  ])
  expect(card('sessions').value).toBe('48')
})

test('sessions sub-line follows the weekly delta', () => {
  expect(subOf({ sessions: { total: 48, delta: 6 } })).toEqual({ text: '+6 sessions vs last week', trend: 'up' })
  expect(subOf({ sessions: { total: 48, delta: 1 } })).toEqual({ text: '+1 session vs last week', trend: 'up' })
  expect(subOf({ sessions: { total: 48, delta: -2 } })).toEqual({ text: '−2 sessions vs last week', trend: 'down' })
  expect(subOf({ sessions: { total: 48, delta: 0 } })).toEqual({ text: 'Same as last week', trend: 'flat' })
})

test('tech card shows the average and its change', () => {
  expect(tech({ average: 76.0, delta: 4.2 })).toMatchObject({
    value: '76',
    unit: '/ 100',
    sub: '+4.2 pts vs last week',
    trend: 'up',
  })
  expect(tech({ average: 76.4, delta: -1.5 })).toMatchObject({ value: '76.4', sub: '−1.5 pts vs last week', trend: 'down' })
  expect(tech({ average: 70, delta: null })).toMatchObject({ sub: 'No data from last week', trend: 'flat' })
  expect(tech({ average: null, delta: null })).toMatchObject({ value: '—', sub: 'No interviews yet', trend: 'flat' })
})

test('a tech average of 0 shows 0, not a dash', () => {
  expect(tech({ average: 0, delta: 0 })).toMatchObject({ value: '0', sub: 'Same as last week' })
})

test('band card shows the band, progress and target', () => {
  expect(band({ band: 6.5, percent: 72, target: 7.0 })).toMatchObject({
    value: '6.5',
    unit: 'IELTS',
    progress: 72,
    sub: 'Target band 7.0',
  })
  expect(band({ band: 6, percent: 67, target: null })).toMatchObject({ value: '6.0', sub: 'No target set' })
  expect(band({ band: null, percent: null, target: 7 })).toMatchObject({
    value: '—',
    progress: 0,
    sub: 'No English practice yet',
  })
})

test('due card shows zero cards and links to the review', () => {
  expect(due(0)).toMatchObject({ value: '0', unit: 'cards', link: { to: '/flashcards', label: 'Start review →' } })
})

test('toRecentRows formats an interview row', () => {
  expect(
    toRecentRows([
      { kind: 'INTERVIEW', id: 41, title: 'Tech Interview', topic: 'Java', score: 84.5, scale: 'POINTS', created_at: '2026-11-30T09:12:00' },
    ]),
  ).toEqual([
    {
      key: 'INTERVIEW-41',
      kind: 'INTERVIEW',
      type: 'Tech Interview',
      topic: 'Java',
      score: '84.5 / 100',
      tone: 'g',
      date: 'Nov 30, 2026',
      href: '/interview/41/report',
    },
  ])
})

test('toRecentRows formats writing and speaking rows', () => {
  const [writing, speaking] = toRecentRows([
    { kind: 'WRITING', id: 7, title: 'IELTS Task 2', topic: 'T', score: 6, scale: 'BAND', created_at: '2026-11-29T10:52:02' },
    { kind: 'SPEAKING', id: 3, title: 'Speaking', topic: 'S', score: 5.5, scale: 'BAND', created_at: '2026-11-28T08:00:00' },
  ])
  expect(writing).toMatchObject({ score: 'Band 6.0', tone: 'a', href: '/english/writing/7' })
  expect(speaking).toMatchObject({ score: 'Band 5.5', tone: 'r', href: '/english/speaking/3' })
})

test('formatNumber drops a trailing .0', () => {
  expect(formatNumber(76)).toBe('76')
  expect(formatNumber(76.0)).toBe('76')
  expect(formatNumber(76.4)).toBe('76.4')
})

test('dates read as short US dates without a time-zone shift', () => {
  expect(formatWeek('2026-10-12')).toBe('Oct 12')
  expect(formatSessionDate('2026-10-17T09:12:00')).toBe('Oct 17, 2026')
})

test('chartFloor stays at 40 unless a value is lower', () => {
  expect(chartFloor([58, null, 81])).toBe(40)
  expect(chartFloor([35, 70])).toBe(20)
  expect(chartFloor([null, null])).toBe(40)
  expect(chartFloor([0])).toBe(0)
})

test('a session without a date shows a dash, not 1970', () => {
  expect(formatSessionDate(null)).toBe('—')
  const [row] = toRecentRows([{ kind: 'WRITING', id: 1, title: 'T', topic: 'x', score: 6, scale: 'BAND', created_at: null }])
  expect(row.date).toBe('—')
})
