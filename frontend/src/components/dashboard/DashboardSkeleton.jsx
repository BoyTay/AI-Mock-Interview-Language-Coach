import Card from '@/components/common/Card'
import { cn } from '@/lib/utils'

const Bar = ({ className }) => (
  <div className={cn('animate-pulse rounded bg-slate-800 motion-reduce:animate-none', className)} />
)

// Same layout as the loaded dashboard, so nothing jumps when the numbers arrive.
export default function DashboardSkeleton() {
  return (
    <>
      <span role="status" className="sr-only">
        Loading dashboard
      </span>
      <div
        aria-hidden="true"
        className="grid gap-4"
        style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(230px, 100%), 1fr))' }}
      >
        {[0, 1, 2, 3].map((i) => (
          <Card key={i} className="flex flex-col gap-3.5 p-5">
            <Bar className="h-4 w-32" />
            <Bar className="h-9 w-20" />
            <Bar className="h-3 w-40" />
          </Card>
        ))}
      </div>
      <div aria-hidden="true" className="flex flex-wrap gap-4">
        <Card className="flex min-w-0 flex-[1_1_360px] flex-col gap-3 p-5">
          <Bar className="h-4 w-40" />
          <Bar className="h-[262px] w-full" />
        </Card>
        <Card className="flex min-w-0 flex-[1.6_1_460px] flex-col gap-3 p-5">
          <Bar className="h-4 w-48" />
          <Bar className="h-[240px] w-full" />
        </Card>
      </div>
      <Card aria-hidden="true" className="flex flex-col gap-3 p-5">
        <Bar className="h-4 w-56" />
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Bar key={i} className="h-9 w-full" />
        ))}
      </Card>
    </>
  )
}
