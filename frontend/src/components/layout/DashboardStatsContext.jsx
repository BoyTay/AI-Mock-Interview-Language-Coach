import { createContext, useContext } from 'react'
import { useDashboardStats } from '@/hooks/useDashboardStats'

// Without a provider, components show their loading look.
export const DashboardStatsContext = createContext({ status: 'loading', data: null, error: null, refetch: () => {} })

export function DashboardStatsProvider({ children }) {
  const value = useDashboardStats()
  return <DashboardStatsContext.Provider value={value}>{children}</DashboardStatsContext.Provider>
}

export function useDashboardStatsContext() {
  return useContext(DashboardStatsContext)
}
