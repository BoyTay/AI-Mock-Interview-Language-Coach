import { RefreshCw } from 'lucide-react'
import { forwardRef } from 'react'
import Caption from '@/components/common/Caption'
import { cn } from '@/lib/utils'
import { cardView, textSize } from '@/utils/flashcardView'

const FRONT_SIZES = { lg: 'text-2xl', md: 'text-xl', sm: 'text-base' }
const BACK_SIZES = { lg: 'text-[21px]', md: 'text-lg', sm: 'text-base' }

const FlipCard = forwardRef(function FlipCard({ card, flipped, onFlip }, ref) {
  const view = cardView(card.source_type)
  return (
    <div className="flip-scene w-full">
      <button
        ref={ref}
        type="button"
        aria-pressed={flipped}
        onClick={onFlip}
        className="flip-card relative block h-[360px] w-full cursor-pointer rounded-2xl border-0 bg-transparent p-0 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-400"
      >
        <span className="sr-only">Flashcard. Press to flip between question and answer.</span>
        <span
          aria-hidden={flipped}
          className="flip-face absolute inset-0 flex flex-col gap-4 overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 px-8 py-7"
        >
          <span className="flex items-center justify-between gap-2.5">
            <Caption>{view.frontCap}</Caption>
            {card.source_label && (
              <span data-source-label className="font-mono text-xs text-slate-400">
                {card.source_label}
              </span>
            )}
          </span>
          {/* Long text scrolls inside the card, so the card keeps its height and still flips. */}
          <span className="flex min-h-0 flex-[1_1_auto] items-center overflow-y-auto">
            <span
              className={cn(
                'max-h-full whitespace-pre-line text-pretty font-semibold leading-[1.45] tracking-tight text-slate-50',
                FRONT_SIZES[textSize(card.front_content)],
              )}
            >
              {card.front_content}
            </span>
          </span>
          <span className="flex items-center gap-2 text-xs text-slate-400">
            <RefreshCw className="size-3.5" aria-hidden="true" />
            Click to reveal the answer
          </span>
        </span>
        <span
          aria-hidden={!flipped}
          className="flip-face flip-back absolute inset-0 flex flex-col gap-4 overflow-hidden rounded-2xl border border-emerald-500/40 bg-[#0d1c26] px-8 py-7"
        >
          <span className="flex items-center justify-between gap-2.5">
            <Caption className="text-emerald-300">{view.backCap}</Caption>
            <span className="font-mono text-xs text-slate-400">{view.tag}</span>
          </span>
          <span className="flex min-h-0 flex-col gap-4 overflow-y-auto">
            <span
              className={cn(
                'whitespace-pre-line text-pretty font-semibold leading-[1.45] text-emerald-400',
                BACK_SIZES[textSize(card.back_content)],
              )}
            >
              {card.back_content}
            </span>
            {card.explanation && (
              <span data-explanation className="whitespace-pre-line text-pretty text-sm leading-[1.65] text-slate-300">
                {card.explanation}
              </span>
            )}
          </span>
        </span>
      </button>
    </div>
  )
})

export default FlipCard
