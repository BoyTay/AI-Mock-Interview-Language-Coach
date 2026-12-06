import { useRef, useState } from 'react'
import { Outlet } from 'react-router-dom'
import useViewportBand from '@/hooks/useViewportBand'
import { cn } from '@/lib/utils'
import { DashboardStatsProvider } from './DashboardStatsContext'
import Header from './Header'
import Sidebar from './Sidebar'

const skipLink =
  'sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-lg focus:bg-indigo-600 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white'

// Below 768 px the sidebar becomes a row of icons on top; from 768 to 1023 px it is the icon rail;
// from 1024 px it follows the user's collapse choice, which the band never changes.
function sidebarVariant(band, collapsed) {
  if (band === 'narrow') return 'top'
  if (band === 'medium' || collapsed) return 'rail'
  return 'full'
}

export default function AppShell() {
  const [collapsed, setCollapsed] = useState(false)
  const band = useViewportBand()
  const mainRef = useRef(null)
  const variant = sidebarVariant(band, collapsed)

  return (
    <DashboardStatsProvider>
      <a
        href="#main"
        className={skipLink}
        onClick={(event) => {
          event.preventDefault()
          mainRef.current?.focus()
        }}
      >
        Skip to main content
      </a>
      <div className={cn('flex min-h-screen bg-background text-foreground', variant === 'top' ? 'flex-col' : 'flex-wrap')}>
        <Sidebar variant={variant} />
        <div className="flex min-w-0 flex-[999_1_560px] flex-col">
          <Header
            collapsed={variant !== 'full'}
            canToggle={band === 'wide'}
            onToggleSidebar={() => setCollapsed((c) => !c)}
          />
          <main id="main" ref={mainRef} tabIndex={-1} className="p-4 focus:outline-none md:p-8">
            <Outlet />
          </main>
        </div>
      </div>
    </DashboardStatsProvider>
  )
}
