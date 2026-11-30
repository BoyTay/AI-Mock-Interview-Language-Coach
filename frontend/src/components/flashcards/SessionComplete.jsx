import { Check } from 'lucide-react'
import { forwardRef } from 'react'
import { Link } from 'react-router-dom'
import Card from '@/components/common/Card'

export const primaryAction =
  'inline-flex h-11 items-center justify-center whitespace-nowrap rounded-lg bg-indigo-600 px-5 text-sm font-semibold text-white hover:bg-indigo-700'

const cards = (n) => (n === 1 ? '1 card' : `${n} cards`)

function againLine(n) {
  return n === 1
    ? '1 card you rated Again is due again tomorrow.'
    : `${n} cards you rated Again are due again tomorrow.`
}

const SessionComplete = forwardRef(function SessionComplete(
  { total, againCount, remainingDue, onNextBatch },
  headingRef,
) {
  return (
    <Card className="flex flex-col items-center gap-4 px-8 py-12 text-center">
      <div className="flex size-14 items-center justify-center rounded-full bg-emerald-500/[.14]">
        <Check className="size-7 text-emerald-400" strokeWidth={2.4} aria-hidden="true" />
      </div>
      <h2 ref={headingRef} tabIndex={-1} className="m-0 text-[22px] font-bold text-slate-50 outline-none">
        Session complete
      </h2>
      <div className="flex flex-col gap-1 text-sm leading-[1.6] text-slate-400">
        <p className="m-0">{`You reviewed all ${cards(total)} due today.`}</p>
        {againCount > 0 && <p className="m-0">{againLine(againCount)}</p>}
      </div>
      {remainingDue > 0 ? (
        <button type="button" onClick={onNextBatch} className={primaryAction}>
          {`Review next batch (${remainingDue} due)`}
        </button>
      ) : (
        <Link to="/" className={primaryAction}>
          Back to Dashboard
        </Link>
      )}
    </Card>
  )
})

export default SessionComplete
