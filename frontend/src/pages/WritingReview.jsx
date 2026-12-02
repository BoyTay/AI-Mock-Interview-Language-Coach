import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { fetchWritingSubmission } from '@/api/writing'
import Card from '@/components/common/Card'
import BandSummary from '@/components/writing/BandSummary'
import FeedbackTabs from '@/components/writing/FeedbackTabs'
import { formatSessionDate } from '@/utils/dashboard'
import { WRITING_TASK_LABELS, toGrading } from '@/utils/grading'

const linkClass = 'text-sm font-medium text-indigo-300 hover:text-indigo-200'
const Bar = ({ className }) => <div className={`animate-pulse rounded bg-slate-800 motion-reduce:animate-none ${className}`} />

function Skeleton() {
  return (
    <div aria-hidden="true" className="flex flex-wrap items-start gap-5">
      <Card className="flex min-w-0 flex-[1_1_460px] flex-col gap-3 p-6">
        <Bar className="h-4 w-48" />
        <Bar className="h-4 w-full" />
        <Bar className="h-[320px] w-full" />
      </Card>
      <Card className="flex min-w-0 flex-[1_1_460px] flex-col gap-3 p-6">
        <Bar className="h-24 w-24" />
        <Bar className="h-[260px] w-full" />
      </Card>
    </div>
  )
}

function Essay({ submission }) {
  const paragraphs = submission.user_essay.split(/\n\s*\n/).filter(Boolean)
  return (
    <section aria-label="Submitted essay" className="flex min-w-0 flex-[1_1_460px] flex-col">
      <Card className="flex flex-col gap-4 p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="font-mono text-xs font-medium uppercase tracking-[.08em] text-indigo-300">
            {WRITING_TASK_LABELS[submission.task_type] ?? submission.task_type}
          </span>
          <span className="font-mono text-xs text-slate-400">{formatSessionDate(submission.created_at)}</span>
        </div>
        <div className="flex flex-col gap-1">
          <h2 className="m-0 text-sm font-semibold text-slate-400">Prompt topic</h2>
          <p className="m-0 text-pretty text-[15px] leading-[1.6] text-slate-200">{submission.prompt_topic}</p>
        </div>
        <div className="flex flex-col gap-3 border-t border-slate-800 pt-4">
          <h2 className="m-0 text-sm font-semibold text-slate-400">Your essay</h2>
          {paragraphs.map((p, i) => (
            <p key={i} className="m-0 whitespace-pre-line text-base leading-[1.85] text-slate-200">
              {p}
            </p>
          ))}
          <span className="font-mono text-xs text-slate-400">{submission.word_count} words</span>
        </div>
      </Card>
    </section>
  )
}

// A past Writing submission, read-only. It never touches the Writing Coach's saved draft.
export default function WritingReview() {
  const { submissionId } = useParams()
  const [state, setState] = useState({ status: 'loading', submission: null })

  const load = useCallback(async () => {
    setState({ status: 'loading', submission: null })
    try {
      setState({ status: 'ready', submission: await fetchWritingSubmission(submissionId) })
    } catch (error) {
      setState({ status: error?.response?.status === 404 ? 'not-found' : 'error', submission: null })
    }
  }, [submissionId])

  useEffect(() => {
    load()
  }, [load])

  const { status, submission } = state
  const grading = submission && toGrading(submission, submission.user_essay)

  return (
    <div aria-busy={status === 'loading'} className="flex w-full max-w-[1440px] flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="m-0 text-[26px] font-bold tracking-tight text-slate-50">Writing feedback</h1>
        <Link to="/english/writing" className={linkClass}>
          Write a new essay →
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
          <Link to="/english/writing" className={linkClass}>
            Back to Writing Coach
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
          <Essay submission={submission} />
          <section aria-label="AI grading" className="flex min-w-0 flex-[1_1_460px] flex-col gap-4">
            <BandSummary overall={grading.overall} criteria={grading.criteria} />
            <FeedbackTabs
              segments={grading.segments}
              unplaced={grading.unplaced}
              vocab={grading.vocab}
              submissionId={grading.id}
            />
          </section>
        </div>
      )}
    </div>
  )
}
