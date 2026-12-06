import { Code } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { useDashboardStatsContext } from './DashboardStatsContext'
import ModeSwitch from './ModeSwitch'
import { NAV_ITEMS } from './navItems'
import StreakWidget from './StreakWidget'

const linkTone = (isActive) =>
  isActive ? 'bg-indigo-600/[.18] text-indigo-200' : 'text-slate-400 hover:bg-slate-900 hover:text-slate-200'

function LogoMark() {
  return (
    <div className="flex size-9 flex-none items-center justify-center rounded-[10px] bg-indigo-600">
      <Code className="size-5 text-white" aria-hidden="true" />
    </div>
  )
}

// A row of icon links along the top, for windows under 768 px.
function TopBar({ streak }) {
  return (
    <aside
      data-variant="top"
      data-collapsed="true"
      className="flex w-full flex-none items-center gap-2 border-b border-slate-800 bg-slate-950 px-3 py-2"
    >
      <LogoMark />
      <nav aria-label="Primary" className="flex min-w-0 flex-1 items-center gap-0.5">
        {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            title={label}
            aria-label={label}
            className={({ isActive }) => cn('flex size-10 flex-none items-center justify-center rounded-lg', linkTone(isActive))}
          >
            <Icon className="size-[18px]" aria-hidden="true" />
          </NavLink>
        ))}
      </nav>
      <StreakWidget days={streak.days} week={streak.week} collapsed inline />
    </aside>
  )
}

// variant: 'top' (narrow windows), 'rail' (icons only) or 'full' (icons and names).
export default function Sidebar({ variant = 'full' }) {
  const { data } = useDashboardStatsContext()
  const streak = { days: data?.streak.days ?? null, week: data?.streak.week ?? null }
  if (variant === 'top') return <TopBar streak={streak} />

  const collapsed = variant === 'rail'
  return (
    <aside
      data-variant={variant}
      data-collapsed={collapsed}
      className={cn(
        'flex max-w-full flex-none flex-col gap-5 border-r border-slate-800 bg-slate-950 p-4 transition-[width] duration-200 motion-reduce:transition-none',
        collapsed ? 'w-[76px]' : 'w-[264px]',
      )}
    >
      <div className={cn('flex h-10 items-center gap-2.5', collapsed && 'justify-center')}>
        <LogoMark />
        {!collapsed && (
          <div className="flex flex-col leading-[1.1]">
            <span className="text-base font-bold tracking-tight text-slate-50">DevCoach AI</span>
            <span className="mt-[3px] font-mono text-[11px] text-slate-400">v1.0 · beta</span>
          </div>
        )}
      </div>

      {!collapsed && <ModeSwitch />}

      <nav aria-label="Primary" className="flex flex-col gap-1">
        {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            title={collapsed ? label : undefined}
            aria-label={collapsed ? label : undefined}
            className={({ isActive }) =>
              cn('flex h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium', collapsed && 'justify-center px-0', linkTone(isActive))
            }
          >
            <Icon className="size-[18px] flex-none" aria-hidden="true" />
            {!collapsed && <span>{label}</span>}
          </NavLink>
        ))}
      </nav>

      <div className="mt-auto">
        <StreakWidget days={streak.days} week={streak.week} collapsed={collapsed} />
      </div>
    </aside>
  )
}
