import Card from '@/components/common/Card'
import CompetencyRadar from '@/components/dashboard/CompetencyRadar'
import DashboardEmpty from '@/components/dashboard/DashboardEmpty'
import DashboardSkeleton from '@/components/dashboard/DashboardSkeleton'
import MetricCards from '@/components/dashboard/MetricCards'
import RecentSessions from '@/components/dashboard/RecentSessions'
import ScoreProgression from '@/components/dashboard/ScoreProgression'
import { useDashboardStatsContext } from '@/components/layout/DashboardStatsContext'
import PageHeader from '@/components/PageHeader'
import { toMetrics, toRecentRows } from '@/utils/dashboard'

function LoadError({ onRetry }) {
  return (
    <Card className="flex flex-col items-start gap-3 p-5">
      <p className="m-0 text-base font-semibold text-slate-50">Couldn&apos;t load your dashboard.</p>
      <p className="m-0 text-sm text-slate-400">Check that the server is running, then try again.</p>
      <button
        type="button"
        onClick={onRetry}
        className="h-9 rounded-lg border border-slate-700 px-3.5 text-[13px] font-medium text-slate-200 hover:bg-slate-800"
      >
        Try again
      </button>
    </Card>
  )
}

function Stats({ data }) {
  const { radar, weekly } = data
  return (
    <>
      <MetricCards metrics={toMetrics(data)} />
      {data.sessions.total === 0 ? (
        <DashboardEmpty />
      ) : (
        <>
          <section aria-label="Progress charts" className="flex flex-wrap gap-4">
            <CompetencyRadar labels={radar.labels} current={radar.current} target={radar.target} />
            <ScoreProgression weeks={weekly.weeks} tech={weekly.tech} english={weekly.english} />
          </section>
          <RecentSessions rows={toRecentRows(data.recent)} />
        </>
      )}
    </>
  )
}

export default function Dashboard() {
  const { status, data, refetch } = useDashboardStatsContext()
  return (
    <div aria-busy={status === 'loading'} className="flex w-full max-w-[1280px] flex-col gap-6">
      <PageHeader title="Dashboard" description="Your technical interview and English progress at a glance." />
      {status === 'loading' && <DashboardSkeleton />}
      {status === 'error' && <LoadError onRetry={refetch} />}
      {status === 'ready' && <Stats data={data} />}
    </div>
  )
}
