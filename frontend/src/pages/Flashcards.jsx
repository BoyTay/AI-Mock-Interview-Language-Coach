import { Loader2 } from 'lucide-react'
import { useEffect, useRef } from 'react'
import Badge from '@/components/common/Badge'
import FlipCard from '@/components/flashcards/FlipCard'
import NoCardsDue from '@/components/flashcards/NoCardsDue'
import RatingButtons from '@/components/flashcards/RatingButtons'
import SessionComplete from '@/components/flashcards/SessionComplete'
import { useReviewSession } from '@/hooks/useReviewSession'
import { useReviewShortcuts } from '@/hooks/useReviewShortcuts'
import { cardView } from '@/utils/flashcardView'

function Progress({ s }) {
  const finished = s.status === 'complete'
  const view = s.card ? cardView(s.card.source_type) : null
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <span className="text-[15px] font-semibold text-slate-50">
          {finished ? `${s.total} of ${s.total} reviewed` : `Card ${s.position} of ${s.total} due today`}
        </span>
        {view && (
          <span className="flex flex-wrap items-center gap-2">
            {s.repeat && <Badge tone="a">Review again</Badge>}
            <Badge tone={view.tone}>{view.tag}</Badge>
          </span>
        )}
      </div>
      <div
        role="progressbar"
        aria-label="Review progress"
        aria-valuemin={0}
        aria-valuemax={s.total}
        aria-valuenow={s.cleared}
        className="h-2 overflow-hidden rounded bg-slate-800"
      >
        <div className="h-full rounded bg-indigo-500" style={{ width: `${s.progressPct}%` }} />
      </div>
    </div>
  )
}

export default function Flashcards() {
  const s = useReviewSession()
  const cardRef = useRef(null)
  const doneRef = useRef(null)
  const lastStep = useRef(s.step)

  useReviewShortcuts({ enabled: s.status === 'reviewing', onFlip: s.flip, onRate: s.rate })

  // Keep keyboard focus on something useful when the focused rating button is disabled or removed.
  useEffect(() => {
    if (lastStep.current === s.step) return
    lastStep.current = s.step
    ;(s.status === 'complete' ? doneRef : cardRef).current?.focus()
  }, [s.step, s.status])

  let body
  if (s.status === 'loading') {
    body = (
      <div className="flex items-center gap-2.5 text-sm text-slate-400">
        <Loader2 className="size-4 motion-safe:animate-spin" aria-hidden="true" />
        Loading your cards…
      </div>
    )
  } else if (s.status === 'error') {
    body = (
      <div className="flex flex-col items-start gap-3">
        <p className="m-0 text-sm text-rose-400">{s.loadError}</p>
        <button
          type="button"
          onClick={s.reload}
          className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-700 px-4 text-sm font-medium text-slate-200 hover:border-slate-600 hover:bg-slate-800"
        >
          Retry
        </button>
      </div>
    )
  } else if (s.status === 'empty') {
    body = <NoCardsDue />
  } else {
    body = (
      <>
        <Progress s={s} />
        {s.status === 'complete' ? (
          <SessionComplete
            ref={doneRef}
            total={s.total}
            againCount={s.againCount}
            remainingDue={s.remainingDue}
            onNextBatch={s.reload}
          />
        ) : (
          <div className="flex flex-col gap-6">
            {/* A new key per move mounts the next card face-up: no flip-back animation showing its answer,
                and its scroll areas start at the top. */}
            <FlipCard key={s.step} ref={cardRef} card={s.card} flipped={s.flipped} onFlip={s.flip} />
            <RatingButtons
              disabled={!s.flipped}
              intervals={s.card.next_intervals}
              repeat={s.repeat}
              sending={s.sending}
              error={s.rateError}
              onRate={s.rate}
            />
          </div>
        )}
      </>
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-[720px] flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="m-0 text-[15px] font-semibold text-slate-50">Mistake Flashcards</h1>
        <Badge tone="i">Active recall · SM-2</Badge>
      </div>
      {body}
    </div>
  )
}
