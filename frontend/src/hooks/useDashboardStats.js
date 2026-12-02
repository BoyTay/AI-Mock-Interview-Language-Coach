import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { fetchDashboardStats } from '@/api/dashboard'

// Loads the dashboard stats, and again on every page change so the numbers follow new practice.
// A refetch keeps the previous data on screen; the error state is only for when there is nothing to show.
export function useDashboardStats(fetcher = fetchDashboardStats) {
  const { pathname } = useLocation()
  const [state, setState] = useState({ data: null, error: null })
  const latest = useRef(0)

  const load = useCallback(async () => {
    const request = ++latest.current
    // With nothing on screen, a retry goes back to loading so the user sees it running.
    setState((s) => (s.data == null && s.error ? { data: null, error: null } : s))
    try {
      const data = await fetcher()
      if (request === latest.current) setState({ data, error: null })
    } catch (error) {
      if (request === latest.current) setState((s) => ({ data: s.data, error }))
    }
  }, [fetcher])

  useEffect(() => {
    load()
  }, [load, pathname])

  // Ignore anything still in flight once the component is gone.
  useEffect(() => () => {
    latest.current += 1
  }, [])

  const { data, error } = state
  let status = 'ready'
  if (data == null) status = error ? 'error' : 'loading'
  return { status, data, error: data == null ? error : null, refetch: load }
}
