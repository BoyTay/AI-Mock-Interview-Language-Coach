// Responses of GET /dashboard/stats used across the dashboard tests.
// STATS copies the example in docs/superpowers/specs/2026-12-01-dashboard-stats-design.md.

const WEEKS = ['2026-10-12', '2026-10-19', '2026-10-26', '2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30']

export const STATS = {
  sessions: { total: 48, this_week: 9, last_week: 3, delta: 6 },
  tech_score: { average: 76.0, delta: 4.2, count: 31 },
  english_band: { band: 6.5, percent: 72, target: 7.0, sample_size: 5 },
  due_cards: 23,
  streak: { days: 14, week: [true, true, true, true, true, true, false] },
  radar: {
    labels: ['Backend Architecture', 'Database & SQL', 'Problem Solving', 'English Fluency', 'Grammar/Vocab'],
    current: [72, 85, 68, 74, null],
    target: 80,
  },
  weekly: {
    weeks: WEEKS,
    tech: [58.0, 62.0, null, 64.0, 70.0, 74.0, 76.0, 81.0],
    english: [52.0, 55.0, 58.0, null, 62.0, 67.0, 70.0, 72.0],
  },
  recent: [
    { kind: 'INTERVIEW', id: 41, title: 'Tech Interview', topic: 'Java Backend Developer', score: 84.0, scale: 'POINTS', created_at: '2026-11-30T09:12:00' },
    { kind: 'WRITING', id: 7, title: 'IELTS Task 2', topic: 'Technology and education', score: 6.5, scale: 'BAND', created_at: '2026-11-29T10:52:02' },
    { kind: 'SPEAKING', id: 3, title: 'Speaking', topic: 'Describe a project you are proud of', score: 7.0, scale: 'BAND', created_at: '2026-11-28T08:00:00' },
    { kind: 'INTERVIEW', id: 40, title: 'Tech Interview', topic: 'Python Developer', score: 62.0, scale: 'POINTS', created_at: '2026-11-27T15:30:00' },
    { kind: 'WRITING', id: 6, title: 'Tech Standup', topic: 'Sprint update', score: 5.5, scale: 'BAND', created_at: '2026-11-26T11:00:00' },
    { kind: 'SPEAKING', id: 2, title: 'Speaking', topic: 'Talk about remote work', score: 6.0, scale: 'BAND', created_at: '2026-11-25T19:45:00' },
  ],
}

export const EMPTY_STATS = {
  sessions: { total: 0, this_week: 0, last_week: 0, delta: 0 },
  tech_score: { average: null, delta: null, count: 0 },
  english_band: { band: null, percent: null, target: 7.0, sample_size: 0 },
  due_cards: 3,
  streak: { days: 0, week: [false, false, false, false, false, false, false] },
  radar: { labels: STATS.radar.labels, current: [null, null, null, null, null], target: 80 },
  weekly: { weeks: WEEKS, tech: Array(8).fill(null), english: Array(8).fill(null) },
  recent: [],
}
