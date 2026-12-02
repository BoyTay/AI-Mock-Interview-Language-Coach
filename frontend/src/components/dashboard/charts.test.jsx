import { render, screen } from '@testing-library/react'
import { STATS } from '@/test/fixtures/dashboardStats'
import { describeSeries, toLineData, toRadarData } from '@/utils/dashboard'
import CompetencyRadar from './CompetencyRadar'
import ScoreProgression from './ScoreProgression'

const { radar, weekly } = STATS

test('radar chart describes a missing axis as no data, not zero', () => {
  render(<CompetencyRadar labels={radar.labels} current={radar.current} target={radar.target} />)
  expect(screen.getByRole('heading', { name: 'Competency radar' })).toBeInTheDocument()
  expect(
    screen.getByRole('img', {
      name: 'Radar chart. Backend Architecture 72, Database & SQL 85, Problem Solving 68, English Fluency 74, Grammar/Vocab no data yet, out of 100.',
    }),
  ).toBeInTheDocument()
  expect(screen.getByText('Current')).toBeInTheDocument()
  expect(screen.getByText('Target (80)')).toBeInTheDocument()
})

test('line chart describes each series across its gaps', () => {
  render(<ScoreProgression weeks={weekly.weeks} tech={weekly.tech} english={weekly.english} />)
  expect(screen.getByRole('heading', { name: 'Weekly score progression' })).toBeInTheDocument()
  expect(
    screen.getByRole('img', {
      name: 'Line chart of weekly scores. Technical interviews went from 58 to 81 over 8 weeks. English writing went from 52 to 72 over 8 weeks.',
    }),
  ).toBeInTheDocument()
  expect(screen.getByText('Technical Interviews')).toBeInTheDocument()
  expect(screen.getByText('English Writing')).toBeInTheDocument()
})

test('describeSeries handles one week, no weeks and inner gaps', () => {
  expect(describeSeries([null, 70, null], weekly.weeks)).toBe('was 70 in the week of Oct 19')
  expect(describeSeries([null, null], weekly.weeks)).toBe('has no scores in the last 8 weeks')
  expect(describeSeries([null, 60, 64, null], weekly.weeks)).toBe('went from 60 to 64 over 2 weeks')
})

test('a line chart with one empty series still renders and describes both', () => {
  render(<ScoreProgression weeks={weekly.weeks} tech={Array(8).fill(null)} english={[50, 60, null, null, null, null, null, null]} />)
  expect(
    screen.getByRole('img', {
      name: 'Line chart of weekly scores. Technical interviews has no scores in the last 8 weeks. English writing went from 50 to 60 over 2 weeks.',
    }),
  ).toBeInTheDocument()
})

// Recharts draws nothing in jsdom (its container has no size), so the data it is given is tested directly.
// The axis label keeps its own width; "(no data)" goes on a second line so long labels are not clipped.
test('radar data plots a missing axis at 0 and marks it missing', () => {
  expect(toRadarData(radar.labels, radar.current, 80).at(-1)).toEqual({
    subject: 'Grammar/Vocab',
    current: 0,
    target: 80,
    missing: true,
  })
  expect(toRadarData(radar.labels, radar.current, 80)[0]).toEqual({
    subject: 'Backend Architecture',
    current: 72,
    target: 80,
    missing: false,
  })
})

test('line data labels each week by its Monday and keeps gaps as null', () => {
  const data = toLineData(weekly.weeks, weekly.tech, weekly.english)
  expect(data).toHaveLength(8)
  expect(data[0]).toEqual({ week: 'Oct 12', tech: 58, english: 52 })
  expect(data[2]).toEqual({ week: 'Oct 26', tech: null, english: 58 })
})

test('text alternatives follow the data instead of fixed copy', () => {
  render(<CompetencyRadar labels={['A', 'B', 'C']} current={[10, 20.5, 30]} target={80} />)
  expect(screen.getByRole('img', { name: 'Radar chart. A 10, B 20.5, C 30, out of 100.' })).toBeInTheDocument()
})
