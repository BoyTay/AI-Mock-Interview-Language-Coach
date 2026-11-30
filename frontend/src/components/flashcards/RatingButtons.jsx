import { cn } from '@/lib/utils'
import { RATING_ORDER, formatInterval } from '@/utils/flashcardView'

const RATINGS = {
  again: { label: 'Again', style: 'border-rose-500/50 text-rose-400 enabled:hover:bg-rose-500/[.14]' },
  hard: { label: 'Hard', style: 'border-amber-500/50 text-amber-400 enabled:hover:bg-amber-500/[.14]' },
  good: { label: 'Good', style: 'border-indigo-500/60 text-indigo-300 enabled:hover:bg-indigo-500/20' },
  easy: { label: 'Easy', style: 'border-emerald-500/50 text-emerald-400 enabled:hover:bg-emerald-500/[.14]' },
}

function prompt(disabled, repeat) {
  if (disabled) return 'Flip the card to rate your recall'
  if (repeat) return 'Practice round: already scheduled for tomorrow'
  return 'How well did you remember it?'
}

// intervals are the server's days per button; a repeated card is already scheduled, so it shows none.
export default function RatingButtons({ disabled, intervals, repeat, sending, error, onRate }) {
  return (
    <div className="flex flex-col gap-2.5">
      <span className="text-center text-[13px] text-slate-400">{prompt(disabled, repeat)}</span>
      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(150px, 100%), 1fr))' }}>
        {RATING_ORDER.map((name) => (
          <button
            key={name}
            type="button"
            disabled={disabled || sending}
            onClick={() => onRate(name)}
            className={cn(
              'flex h-[68px] flex-col items-center justify-center gap-1 rounded-xl border bg-slate-900 text-[15px] font-semibold disabled:cursor-not-allowed disabled:opacity-40',
              RATINGS[name].style,
            )}
          >
            {RATINGS[name].label}
            {/* The space keeps the accessible name "Again 1d"; flex layout hides it on screen. */}
            {!repeat && intervals && (
              <>
                {' '}
                <span className="font-mono text-xs font-medium">{formatInterval(intervals[name])}</span>
              </>
            )}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="m-0 text-center text-[13px] text-rose-400">
          {error}
        </p>
      )}
      <span className="text-center font-mono text-xs text-slate-500">Space to flip · 1–4 to rate</span>
    </div>
  )
}
