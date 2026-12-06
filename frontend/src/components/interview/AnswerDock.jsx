import { ArrowRight, Code, Loader2, Mic, Type } from 'lucide-react'
import { useState } from 'react'
import { cn } from '@/lib/utils'
import { composeAnswer } from '@/utils/interview'
import { primaryButton } from './buttonStyles'
import Chip from './Chip'
import VoiceDock from './VoiceDock'
import { useDraft } from '@/hooks/useDraft'

const MODES = [
  { id: 'voice', label: 'Voice', Icon: Mic },
  { id: 'text', label: 'Text & Code', Icon: Type },
]

// `onSend(answer)` resolves true when the answer was accepted; only then is the draft cleared,
// so a failed send leaves the candidate's words where they were.
// `onSendAudio(blob, mimeType)` is optional; without it the Voice tab records but Send answer stays locked.
export default function AnswerDock({
  onSend,
  onSendAudio,
  onRecordStart,
  sending,
  language = 'Code',
  error,
  retryIn = 0,
  draftKey = null,
}) {
  const [mode, setMode] = useState('text')
  // Kept in localStorage per question (see InterviewRoom) until the answer is accepted.
  const textDraft = useDraft(draftKey && `${draftKey}:text`)
  const codeDraft = useDraft(draftKey && `${draftKey}:code`)
  const { value: text, setValue: setText } = textDraft
  const { value: code, setValue: setCode } = codeDraft
  const [codeOn, setCodeOn] = useState(() => code !== '')

  const answer = composeAnswer({ text, code: codeOn ? code : '' })

  async function submit() {
    if (!answer || sending || retryIn > 0) return
    if (await onSend(answer)) {
      textDraft.clear()
      codeDraft.clear()
    }
  }

  return (
    <div className="flex flex-col gap-3 border-t border-slate-800 bg-[#0b1224] px-5 py-4">
      {error && (
        <div
          role="alert"
          className="rounded-lg border border-rose-500/40 bg-rose-500/[.08] px-3.5 py-2.5 text-[13px] leading-normal text-rose-300"
        >
          {error}
        </div>
      )}
      <div
        role="group"
        aria-label="Answer mode"
        className="flex gap-0.5 self-start rounded-[9px] border border-slate-800 bg-slate-900 p-[3px]"
      >
        {MODES.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={mode === id}
            disabled={sending}
            onClick={() => setMode(id)}
            className={cn(
              'flex h-[34px] items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 text-xs font-medium disabled:opacity-60',
              mode === id ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-slate-200',
            )}
          >
            <Icon className="size-3.5" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
      {mode === 'voice' ? (
        <VoiceDock sending={sending} onSendAudio={onSendAudio} onRecordStart={onRecordStart} retryIn={retryIn} />
      ) : (
        <>
          <label htmlFor="answer-text" className="sr-only">
            Type your answer
          </label>
          <textarea
            id="answer-text"
            value={text}
            disabled={sending}
            onChange={(e) => setText(e.target.value)}
            placeholder="Explain your approach in your own words…"
            className="min-h-[84px] w-full resize-y rounded-[10px] border border-slate-500 bg-slate-950 px-3.5 py-3 text-sm leading-normal text-slate-200 placeholder:text-slate-400 focus:border-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 disabled:opacity-60"
          />
          {codeOn && (
            <div className="overflow-hidden rounded-[10px] border border-slate-500">
              <div className="flex items-center justify-between border-b border-slate-700 bg-slate-900 px-3 py-2">
                <Chip className="h-[22px]">{language}</Chip>
                <span className="font-mono text-[11px] text-slate-400">monospace</span>
              </div>
              <label htmlFor="answer-code" className="sr-only">
                Code snippet
              </label>
              <textarea
                id="answer-code"
                value={code}
                disabled={sending}
                spellCheck={false}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Write your code or pseudocode here"
                className="min-h-[120px] w-full resize-y border-0 bg-slate-950 px-3.5 py-3 font-mono text-[13px] leading-relaxed text-indigo-200 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-400 disabled:opacity-60"
              />
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              aria-pressed={codeOn}
              onClick={() => setCodeOn((v) => !v)}
              className={cn(
                'flex h-9 items-center gap-2 rounded-lg border px-3 text-xs font-medium hover:bg-slate-800',
                codeOn ? 'border-indigo-500 bg-indigo-600/[.18] text-indigo-200' : 'border-slate-500 text-slate-300',
              )}
            >
              <Code className="size-4" aria-hidden="true" />
              Code block
            </button>
            <button type="button" disabled={!answer || sending || retryIn > 0} onClick={submit} className={primaryButton}>
              {retryIn > 0 && !sending ? (
                `Thử lại sau ${retryIn}s`
              ) : sending ? (
                <>
                  <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                  Sending…
                </>
              ) : (
                <>
                  Send answer
                  <ArrowRight className="size-4" aria-hidden="true" />
                </>
              )}
            </button>
          </div>
        </>
      )}
    </div>
  )
}
