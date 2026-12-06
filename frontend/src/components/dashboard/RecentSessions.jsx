import { Link } from 'react-router-dom'
import Badge from '@/components/common/Badge'
import Card from '@/components/common/Card'
import { cn } from '@/lib/utils'

const DOT = { INTERVIEW: 'bg-indigo-400', WRITING: 'bg-sky-400', SPEAKING: 'bg-violet-400' }
const ACTION =
  'inline-flex h-9 items-center whitespace-nowrap rounded-lg border border-slate-700 px-3.5 text-[13px] font-medium text-slate-200 hover:border-slate-600 hover:bg-slate-800'
const COMING_SOON = 'Speaking feedback review is coming soon'

function FeedbackAction({ row }) {
  if (row.href) {
    return (
      <Link to={row.href} className={ACTION}>
        View Feedback
      </Link>
    )
  }
  const noteId = `feedback-note-${row.key}`
  return (
    <>
      <button
        type="button"
        disabled
        title={COMING_SOON}
        aria-describedby={noteId}
        className={cn(ACTION, 'cursor-not-allowed opacity-50 hover:border-slate-700 hover:bg-transparent')}
      >
        View Feedback
      </button>
      <span id={noteId} className="sr-only">
        {COMING_SOON}
      </span>
    </>
  )
}
const TH =
  'border-y border-slate-800 bg-[#0b1224] px-5 py-2.5 font-mono text-[11px] font-medium uppercase tracking-[.08em] text-slate-400'

// rows: built by toRecentRows in utils/dashboard.
export default function RecentSessions({ rows }) {
  return (
    <Card aria-label="Recent practice sessions" className="flex flex-col overflow-hidden">
      <div className="flex flex-col gap-0.5 p-5">
        <h2 className="text-base font-semibold text-slate-50">Recent Practice Sessions</h2>
        <span className="text-[13px] text-slate-400">Your last six sessions across both modes</span>
      </div>
      {/* relative: the sr-only notes inside are absolutely positioned and would otherwise widen the page. */}
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[760px] border-collapse text-sm">
          <thead>
            <tr>
              <th scope="col" className={cn(TH, 'text-left')}>Session type</th>
              <th scope="col" className={cn(TH, 'text-left')}>Topic / Role</th>
              <th scope="col" className={cn(TH, 'text-left')}>Score</th>
              <th scope="col" className={cn(TH, 'text-left')}>Date</th>
              <th scope="col" className={cn(TH, 'text-right')}>Action</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="hover:bg-[#111c33]">
                <td className="border-b border-slate-800 px-5 py-3.5">
                  <span className="inline-flex items-center gap-2 whitespace-nowrap font-mono text-xs font-medium text-slate-300">
                    <i className={cn('block size-2 rounded-full', DOT[r.kind])} />
                    {r.type}
                  </span>
                </td>
                <td className="border-b border-slate-800 px-5 py-3.5 text-slate-200">{r.topic}</td>
                <td className="border-b border-slate-800 px-5 py-3.5">
                  <Badge tone={r.tone}>{r.score}</Badge>
                </td>
                <td className="whitespace-nowrap border-b border-slate-800 px-5 py-3.5 font-mono text-[13px] text-slate-400">
                  {r.date}
                </td>
                <td className="border-b border-slate-800 px-5 py-3.5 text-right">
                  <FeedbackAction row={r} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}
