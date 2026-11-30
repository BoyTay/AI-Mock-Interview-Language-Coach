import { useCallback, useEffect, useRef, useState } from 'react'
import { describeFlashcardError, fetchDueFlashcards, reviewFlashcard } from '@/api/flashcards'
import { GRADES } from '@/utils/flashcardView'

const LOADING = {
  status: 'loading',
  loadError: null,
  queue: [],
  total: 0,
  remainingDue: 0,
  cleared: 0,
  againCount: 0,
  step: 0,
}

// The server only counts the first rating of a due card in a day; a second one answers 409 CARD_NOT_DUE.
function wasSaved(error) {
  const response = error.response
  return response?.status === 409 && response.data?.error?.code === 'CARD_NOT_DUE'
}

// Moves the queue on after a rating. outcome is 'rated' or 'gone' (the card was deleted meanwhile).
function advance(session, name, outcome) {
  const [head, ...rest] = session.queue
  let { cleared, againCount } = session
  let queue = rest
  if (outcome === 'gone') {
    cleared += 1
  } else if (name === 'again') {
    // Back to the end as practice; only the first Again of a card is counted.
    queue = [...rest, { card: head.card, repeat: true }]
    if (!head.repeat) againCount += 1
  } else {
    cleared += 1
  }
  return {
    ...session,
    queue,
    cleared,
    againCount,
    step: session.step + 1,
    status: queue.length > 0 ? 'reviewing' : 'complete',
  }
}

// Reviews one batch of due cards. A card's first rating is sent and waited for; a card rated Again
// comes back at the end of the queue, and rating it again is practice that is never sent.
export function useReviewSession({ limit = 20 } = {}) {
  const [session, setSession] = useState(LOADING)
  const [flipped, setFlipped] = useState(false)
  const [sending, setSending] = useState(false)
  const [rateError, setRateError] = useState(null)
  const sendingRef = useRef(false) // blocks a second rate in the same tick, before state updates land
  const loadId = useRef(0) // results from an older load or batch are dropped
  // Moves so far, bumped at once on each move: a rate from a render before the move (a key
  // handler that has not re-rendered yet) sees an older step and is dropped, so it cannot rate the next card.
  const stepRef = useRef(0)

  const reload = useCallback(async () => {
    const id = ++loadId.current
    sendingRef.current = false
    stepRef.current = 0
    setSession(LOADING)
    setFlipped(false)
    setSending(false)
    setRateError(null)
    try {
      const { cards, total_due: totalDue } = await fetchDueFlashcards(limit)
      if (id !== loadId.current) return
      setSession({
        ...LOADING,
        status: cards.length > 0 ? 'reviewing' : 'empty',
        queue: cards.map((card) => ({ card, repeat: false })),
        total: cards.length,
        remainingDue: Math.max(0, totalDue - cards.length),
      })
    } catch (error) {
      if (id !== loadId.current) return
      setSession({ ...LOADING, status: 'error', loadError: describeFlashcardError(error) })
    }
  }, [limit])

  useEffect(() => {
    reload()
    return () => {
      loadId.current += 1
    }
  }, [reload])

  const move = (name, outcome) => {
    stepRef.current += 1
    setSession((s) => advance(s, name, outcome))
    setFlipped(false)
    setRateError(null)
  }

  const rate = async (name) => {
    if (session.status !== 'reviewing' || !flipped || sendingRef.current) return
    if (session.step !== stepRef.current) return
    const entry = session.queue[0]
    if (entry.repeat) {
      move(name, 'rated')
      return
    }

    const id = loadId.current
    sendingRef.current = true
    setSending(true)
    let outcome = 'rated'
    try {
      await reviewFlashcard(entry.card.id, GRADES[name])
    } catch (error) {
      if (error.response?.status === 404) {
        outcome = 'gone'
      } else if (!wasSaved(error)) {
        outcome = null
        if (id === loadId.current) setRateError(describeFlashcardError(error))
      }
    }
    if (id !== loadId.current) return
    sendingRef.current = false
    setSending(false)
    if (outcome) move(name, outcome)
  }

  const { status, loadError, queue, total, cleared, againCount, remainingDue, step } = session
  const front = status === 'reviewing' ? queue[0] : null
  return {
    status,
    loadError,
    reload,
    card: front?.card ?? null,
    repeat: front?.repeat ?? false,
    flipped,
    flip: () => setFlipped((f) => !f),
    rate,
    sending,
    rateError,
    position: Math.min(cleared + 1, total),
    total,
    cleared,
    progressPct: total > 0 ? Math.round((cleared / total) * 100) : 0,
    againCount,
    remainingDue,
    step,
  }
}
