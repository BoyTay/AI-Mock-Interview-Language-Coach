import { Inbox } from 'lucide-react'
import { forwardRef } from 'react'
import { Link } from 'react-router-dom'
import Card from '@/components/common/Card'
import { primaryAction } from './SessionComplete'

const NoCardsDue = forwardRef(function NoCardsDue(_props, headingRef) {
  return (
    <Card className="flex flex-col items-center gap-4 px-8 py-12 text-center">
      <div className="flex size-14 items-center justify-center rounded-full bg-indigo-500/[.14]">
        <Inbox className="size-7 text-indigo-300" strokeWidth={2} aria-hidden="true" />
      </div>
      <h2 ref={headingRef} tabIndex={-1} className="m-0 text-[22px] font-bold text-slate-50 outline-none">
        No cards due today
      </h2>
      <p className="m-0 max-w-[440px] text-sm leading-[1.6] text-slate-400">
        Cards you save from interview reports and Writing or Speaking feedback show up here when they&apos;re due.
      </p>
      <Link to="/" className={primaryAction}>
        Back to Dashboard
      </Link>
    </Card>
  )
})

export default NoCardsDue
