import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import Card from '@/components/common/Card'
import { chartFloor, describeSeries, toLineData } from '@/utils/dashboard'

const AXIS = { fill: '#94a3b8', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }

// tech and english hold one value per week, null for a week without data (drawn as a gap).
export default function ScoreProgression({ weeks, tech, english }) {
  const alt = `Line chart of weekly scores. Technical interviews ${describeSeries(tech, weeks)}. English writing ${describeSeries(english, weeks)}.`
  const data = toLineData(weeks, tech, english)
  const floor = chartFloor([...tech, ...english])
  const ticks = []
  for (let t = floor; t <= 100; t += 20) ticks.push(t)

  return (
    <Card className="flex min-w-0 flex-[1.6_1_460px] flex-col gap-3 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-base font-semibold text-slate-50">Weekly score progression</h2>
          <span className="text-[13px] text-slate-400">Average score per week, last 8 weeks</span>
        </div>
        <div className="flex flex-wrap gap-4 text-xs text-slate-300">
          <span className="flex items-center gap-1.5">
            <span className="block size-2.5 rounded-full bg-indigo-400" />
            Technical Interviews
          </span>
          <span className="flex items-center gap-1.5">
            <span className="block size-2.5 rounded-full bg-emerald-400" />
            English Writing
          </span>
        </div>
      </div>
      <div role="img" aria-label={alt} className="h-[240px] w-full">
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 580, height: 240 }}>
          <LineChart data={data} margin={{ top: 12, right: 28, bottom: 0, left: -8 }}>
            <CartesianGrid vertical={false} stroke="#1e293b" />
            <XAxis dataKey="week" tick={AXIS} tickLine={false} axisLine={{ stroke: '#334155' }} />
            <YAxis domain={[floor, 100]} ticks={ticks} tick={AXIS} tickLine={false} axisLine={false} />
            <Tooltip
              contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 8, fontSize: 12 }}
              labelStyle={{ color: '#cbd5e1' }}
            />
            <Line
              type="linear"
              dataKey="english"
              name="English Writing"
              stroke="#34d399"
              strokeWidth={2.5}
              dot={{ r: 4, fill: '#34d399', strokeWidth: 0 }}
              isAnimationActive={false}
            />
            <Line
              type="linear"
              dataKey="tech"
              name="Technical Interviews"
              stroke="#818cf8"
              strokeWidth={2.5}
              dot={{ r: 4, fill: '#818cf8', strokeWidth: 0 }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </Card>
  )
}
