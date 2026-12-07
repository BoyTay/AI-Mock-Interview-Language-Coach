import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { fetchSpeakingSubmission } from '@/api/speaking'
import Card from '@/components/common/Card'
import GradingPanel from '@/components/speaking/GradingPanel'
import { formatSessionDate } from '@/utils/dashboard'

const linkClass = 'text-sm font-medium text-indigo-300 hover:text-indigo-200'
const Bar = ({ className }) => <div className={`animate-pulse rounded bg-slate-800 motion-reduce:animate-none ${className}`} />

function Skeleton() {
  return (
    <div aria-hidden="true" className="flex flex-wrap items-start gap-5">
      <Card className="flex min-w-0 flex-[1_1_380px] flex-col gap-3 p-6">
        <Bar className="h-4 w-40" />
        <Bar className="h-4 w-full" />
        <Bar className="h-4 w-3/4" />
      </Card>
      <Card className="flex min-w-0 flex-[1_1_460px] flex-col gap-3 p-6">
        <Bar className="h-24 w-24" />
        <Bar className="h-[260px] w-full" />
      </Card>
    </div>
  )
}

function Prompt({ submission }) {
  return (
    <section aria-label="Speaking prompt" className="flex min-w-0 flex-[1_1_380px] flex-col">
      <Card className="flex flex-col gap-3 px-5 py-[18px]">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex h-[26px] items-center whitespace-nowrap rounded-full border border-sky-400/[.32] bg-sky-400/[.12] px-2.5 font-mono text-xs font-medium text-sky-300">
            Tech Daily Standup
          </span>
          <span className="font-mono text-xs text-slate-400">{formatSessionDate(submission.created_at)}</span>
        </div>
        <h2 className="m-0 text-sm font-semibold text-slate-400">Prompt</h2>
        <p className="m-0 text-pretty text-base leading-[1.6] text-slate-50">{submission.prompt_text}</p>
      </Card>
    </section>
  )
}

// A past Speaking submission, read-only: the prompt, then the same grading panel the coach shows,
// whose Transcript tab carries the transcript with its marks.
export default function SpeakingReview() {
  const { submissionId } = useParams()
  const [state, setState] = useState({ status: 'loading', submission: null })

  const load = useCallback(async () => {
    setState({ status: 'loading', submission: null })
    try {
      setState({ status: 'ready', submission: await fetchSpeakingSubmission(submissionId) })
    } catch (error) {
      setState({ status: error?.response?.status === 404 ? 'not-found' : 'error', submission: null })
    }
  }, [submissionId])

  useEffect(() => {
    load()
  }, [load])

  const { status, submission } = state

  return (
    <div aria-busy={status === 'loading'} className="flex w-full max-w-[1440px] flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="m-0 text-[26px] font-bold tracking-tight text-slate-50">Speaking feedback</h1>
        <Link to="/english/speaking" className={linkClass}>
          Record a new answer →
        </Link>
      </div>

      {status === 'loading' && (
        <>
          <span role="status" className="sr-only">
            Loading submission
          </span>
          <Skeleton />
        </>
      )}

      {status === 'not-found' && (
        <Card className="flex flex-col items-start gap-3 p-5">
          <p className="m-0 text-base font-semibold text-slate-50">We couldn&apos;t find this submission</p>
          <Link to="/english/speaking" className={linkClass}>
            Back to Speaking Coach
          </Link>
        </Card>
      )}

      {status === 'error' && (
        <Card className="flex flex-col items-start gap-3 p-5">
          <p role="alert" className="m-0 text-sm text-amber-300">
            Couldn&apos;t load this submission. Check your connection and try again.
          </p>
          <button
            type="button"
            onClick={load}
            className="h-9 rounded-lg border border-slate-700 px-3.5 text-[13px] font-medium text-slate-200 hover:bg-slate-800"
          >
            Try again
          </button>
        </Card>
      )}

      {status === 'ready' && (
        <div className="flex flex-wrap items-start gap-5">
          <Prompt submission={submission} />
          <div className="flex min-w-0 flex-[1_1_460px] flex-col">
            <GradingPanel phase="result" result={submission} />
          </div>
        </div>
      )}
    </div>
  )
}
