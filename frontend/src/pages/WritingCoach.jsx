import { useState } from 'react'
import { describeError, evaluateEssay } from '@/api/writing'
import EnglishSwitch from '@/components/english/EnglishSwitch'
import BandSummary from '@/components/writing/BandSummary'
import EditorPanel from '@/components/writing/EditorPanel'
import FeedbackTabs from '@/components/writing/FeedbackTabs'
import GradingPlaceholder from '@/components/writing/GradingPlaceholder'
import { useDraft } from '@/hooks/useDraft'
import { useRetryCountdown } from '@/hooks/useRetryCountdown'
import { usePrompt } from '@/hooks/usePrompt'
import { toGrading } from '@/utils/grading'

// Remounted per task (see the key below) so each task gets its own prompt, timer and draft.
function WritingSession({ task, onTaskChange }) {
  const promptState = usePrompt(task)
  const draft = useDraft(`writing-draft:${task}`)
  const [grading, setGrading] = useState(null)
  const [evaluating, setEvaluating] = useState(false)
  const [error, setError] = useState(null)
  const countdown = useRetryCountdown()

  async function evaluate() {
    const essay = draft.value
    setEvaluating(true)
    setError(null)
    countdown.clear()
    try {
      const result = await evaluateEssay({ task, promptTopic: promptState.prompt.prompt, essay })
      setGrading(toGrading(result, essay))
    } catch (e) {
      const described = describeError(e)
      setError(described)
      countdown.start(described.retryAfter)
    } finally {
      setEvaluating(false)
    }
  }

  return (
    <div className="flex w-full max-w-[1440px] flex-col gap-5">
      <h1 className="sr-only">English Writing Coach</h1>
      <EnglishSwitch />
      <div className="flex flex-wrap items-start gap-5">
        <EditorPanel
          task={task}
          onTaskChange={onTaskChange}
          essay={draft.value}
          onEssayChange={draft.setValue}
          draftSaved={draft.saved}
          promptState={promptState}
          onEvaluate={evaluate}
          evaluating={evaluating}
          evaluateError={error?.text(countdown.secondsLeft || undefined)}
          retryIn={countdown.secondsLeft}
        />
        <section aria-label="AI grading" className="flex min-w-0 flex-[1_1_460px] flex-col gap-4">
          {grading ? (
            <>
              <BandSummary overall={grading.overall} criteria={grading.criteria} />
              <FeedbackTabs
                key={grading.id}
                segments={grading.segments}
                unplaced={grading.unplaced}
                vocab={grading.vocab}
                submissionId={grading.id}
              />
            </>
          ) : (
            <GradingPlaceholder />
          )}
        </section>
      </div>
    </div>
  )
}

export default function WritingCoach() {
  const [task, setTask] = useState('ielts')
  return <WritingSession key={task} task={task} onTaskChange={setTask} />
}
