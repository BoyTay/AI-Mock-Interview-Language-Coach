import { useCallback, useEffect, useRef, useState } from 'react'

// Longest wait worth showing as a ticking countdown; longer waits (a daily limit) are shown as text only.
const MAX_COUNTDOWN_S = 300

// Counts down the seconds the server asked us to wait, so a retry button can stay disabled until then.
export function useRetryCountdown() {
  const [secondsLeft, setSecondsLeft] = useState(0)
  const timer = useRef(null)

  const clear = useCallback(() => {
    if (timer.current !== null) {
      clearInterval(timer.current)
      timer.current = null
    }
    setSecondsLeft(0)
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
            return 0
          }
          return left - 1
        })
      }, 1000)
    },
    [clear],
  )

  useEffect(() => () => timer.current !== null && clearInterval(timer.current), [])

  return { secondsLeft, start, clear }
}
