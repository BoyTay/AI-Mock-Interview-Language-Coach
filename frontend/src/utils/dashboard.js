import { bandTone, scoreTone } from './tone'

const MINUS = '−'
const NONE = '—'
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

// One decimal at most, with a trailing ".0" dropped: 76 -> "76", 76.4 -> "76.4".
export function formatNumber(n) {
  return String(Number(n.toFixed(1)))
}

const formatBand = (band) => band.toFixed(1)

function trendOf(delta) {
  if (delta > 0) return 'up'
  if (delta < 0) return 'down'
  return 'flat'
}

// "+6", "−2": the sign is always shown, with a real minus sign.
function signed(delta) {
  return `${delta < 0 ? MINUS : '+'}${formatNumber(Math.abs(delta))}`
}

function sessionsCard({ total, delta }) {
  const noun = Math.abs(delta) === 1 ? 'session' : 'sessions'
  return {
    key: 'sessions',
    title: 'Total Mock Sessions',
    value: String(total),
    sub: delta === 0 ? 'Same as last week' : `${signed(delta)} ${noun} vs last week`,
    trend: trendOf(delta),
  }
}

function techCard({ average, delta }) {
  const base = { key: 'tech', title: 'Avg Technical Score', unit: '/ 100' }
  if (average == null) return { ...base, value: NONE, sub: 'No interviews yet', trend: 'flat' }
  let sub
  if (delta == null) sub = 'No data from last week'
  else if (delta === 0) sub = 'Same as last week'
  else sub = `${signed(delta)} pts vs last week`
  return { ...base, value: formatNumber(average), sub, trend: delta == null ? 'flat' : trendOf(delta) }
}

function bandCard({ band, percent, target }) {
  const base = { key: 'band', title: 'Estimated English Band', unit: 'IELTS' }
  if (band == null) return { ...base, value: NONE, progress: 0, sub: 'No English practice yet' }
  return {
    ...base,
    value: formatBand(band),
    progress: percent ?? 0,
    sub: target == null ? 'No target set' : `Target band ${formatBand(target)}`,
  }
}

export function toMetrics(stats) {
  return [
    sessionsCard(stats.sessions),
    techCard(stats.tech_score),
    bandCard(stats.english_band),
    {
      key: 'due',
      title: 'Due Flashcards Today',
      value: String(stats.due_cards),
      unit: 'cards',
      link: { to: '/flashcards', label: 'Start review →' },
    },
  ]
}

const HREF = {
  INTERVIEW: (id) => `/interview/${id}/report`,
  WRITING: (id) => `/english/writing/${id}`,
  SPEAKING: (id) => `/english/speaking/${id}`,
}

export function toRecentRows(recent) {
  return recent.map((s) => {
    const points = s.scale === 'POINTS'
    return {
      key: `${s.kind}-${s.id}`,
      kind: s.kind,
      type: s.title,
      topic: s.topic,
      score: points ? `${formatNumber(s.score)} / 100` : `Band ${formatBand(s.score)}`,
      tone: points ? scoreTone(s.score) : bandTone(s.score),
      date: formatSessionDate(s.created_at),
      href: HREF[s.kind]?.(s.id) ?? null,
    }
  })
}

// A row whose date is missing shows a dash; new Date(null) would claim Jan 1, 1970.
export function formatSessionDate(iso) {
  if (!iso) return NONE
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

// Built from the parts: new Date('2026-10-12') is UTC midnight, the previous day west of UTC.
export function formatWeek(isoDate) {
  const [, month, day] = isoDate.split('-').map(Number)
  return `${MONTHS[month - 1]} ${day}`
}

// The y-axis starts at 40 as in the design, lower only when a value would fall below it.
export function chartFloor(values) {
  const present = values.filter((v) => v != null)
  if (present.length === 0) return 40
  return Math.min(40, Math.floor(Math.min(...present) / 20) * 20)
}

// Text alternative for one weekly series, measured from its first to its last week with data.
export function describeSeries(values, weeks) {
  const first = values.findIndex((v) => v != null)
  if (first === -1) return `has no scores in the last ${weeks.length} weeks`
  const last = values.findLastIndex((v) => v != null)
  if (first === last) return `was ${formatNumber(values[first])} in the week of ${formatWeek(weeks[first])}`
  return `went from ${formatNumber(values[first])} to ${formatNumber(values[last])} over ${last - first + 1} weeks`
}

export function describeRadar(labels, current) {
  const parts = labels.map((label, i) => `${label} ${current[i] == null ? 'no data yet' : formatNumber(current[i])}`)
  return `Radar chart. ${parts.join(', ')}, out of 100.`
}

// A missing axis is drawn at 0 so the shape closes, and flagged so its label can say there is no data.
export function toRadarData(labels, current, target) {
  return labels.map((label, i) => ({
    subject: label,
    current: current[i] ?? 0,
    target,
    missing: current[i] == null,
  }))
}

// One point per week, labelled by its Monday; null stays null so the line shows a gap.
export function toLineData(weeks, tech, english) {
  return weeks.map((week, i) => ({ week: formatWeek(week), tech: tech[i], english: english[i] }))
}
