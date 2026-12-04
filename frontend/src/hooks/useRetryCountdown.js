import { useCallback, useEffect, useRef, useState } from 'react'

// Longest wait worth showing as a ticking countdown; longer waits (a daily limit) are shown as text only.
const MAX_COUNTDOWN_S = 300

// Counts down the seconds the server asked us to wait, so a retry button can stay disabled until then.
export function useRetryCountdown() {
  const [secondsLeft, setSecondsLeft] = useState(0)
  const [finished, setFinished] = useState(false)
  const timer = useRef(null)

  const clear = useCallback(() => {
    if (timer.current !== null) {
      clearInterval(timer.current)
      timer.current = null
    }
    setSecondsLeft(0)
    setFinished(false)
  }, [])

  const start = useCallback(
    (seconds) => {
      clear()
      if (!(seconds > 0 && seconds <= MAX_COUNTDOWN_S)) return
      setSecondsLeft(seconds)
      timer.current = setInterval(() => {
        setSecondsLeft((left) => {
          if (left <= 1) {
            clearInterval(timer.current)
            timer.current = null
            setFinished(true)
            return 0
          }
          return left - 1
        })
      }, 1000)
    },
    [clear],
  )

  useEffect(() => () => timer.current !== null && clearInterval(timer.current), [])

  // What to pass to a described error's text(): the live seconds, 0 once the wait is over, else nothing.
  const remaining = finished ? 0 : secondsLeft || undefined

  return { secondsLeft, finished, remaining, start, clear }
}
