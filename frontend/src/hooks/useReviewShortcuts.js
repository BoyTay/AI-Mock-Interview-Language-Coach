import { useEffect, useRef } from 'react'
import { RATING_ORDER } from '@/utils/flashcardView'

function isTyping(target) {
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName) || Boolean(target?.isContentEditable)
}

// Space flips the card and 1-4 rate it (Again, Hard, Good, Easy) while enabled.
export function useReviewShortcuts({ enabled, onFlip, onRate }) {
  // Handlers change every render; the listener reads the latest ones without re-binding.
  const handlers = useRef({ onFlip, onRate })
  handlers.current = { onFlip, onRate }

  useEffect(() => {
    if (!enabled) return undefined
    const onKeyDown = (e) => {
      if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || isTyping(e.target)) return
      if (e.key === ' ') {
        // On a focused button the browser already turns Space into a click; flipping here too would undo it.
        if (e.target?.tagName === 'BUTTON') return
        e.preventDefault()
        handlers.current.onFlip()
        return
      }
      const index = ['1', '2', '3', '4'].indexOf(e.key)
      if (index >= 0) handlers.current.onRate(RATING_ORDER[index])
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [enabled])
}
