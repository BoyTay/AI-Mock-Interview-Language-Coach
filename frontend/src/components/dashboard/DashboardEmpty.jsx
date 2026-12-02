import { Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import Card from '@/components/common/Card'
import { primaryAction } from '@/components/flashcards/SessionComplete'

const secondaryAction =
  'inline-flex h-11 items-center justify-center whitespace-nowrap rounded-lg border border-slate-700 px-5 text-sm font-semibold text-slate-200 hover:bg-slate-800'

// Shown in place of the charts and the table until the user has finished a session.
export default function DashboardEmpty() {
  return (
    <Card className="flex flex-col items-center gap-4 px-8 py-12 text-center">
      <div className="flex size-14 items-center justify-center rounded-full bg-indigo-500/[.14]">
        <Sparkles className="size-7 text-indigo-300" aria-hidden="true" />
      </div>
      <h2 className="m-0 text-[22px] font-bold text-slate-50">No practice yet</h2>
      <p className="m-0 max-w-[440px] text-sm leading-[1.6] text-slate-400">
        Your charts and recent sessions will appear here after your first session.
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        <Link to="/interview" className={primaryAction}>
          Start a mock interview
        </Link>
        <Link to="/english/writing" className={secondaryAction}>
          Write an essay
        </Link>
      </div>
    </Card>
  )
}
