import { AlertCircle, Check, FileText, Upload } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { uploadCv } from '@/api/profile'
import Card from '@/components/common/Card'
import { cn } from '@/lib/utils'
import { checkCvFile, describeCvError, formatCharCount } from '@/utils/profile'

const primaryClass =
  'inline-flex h-11 items-center justify-center rounded-lg bg-indigo-600 px-5 text-sm font-semibold text-white hover:bg-indigo-700'
const ghostClass =
  'inline-flex h-10 items-center rounded-lg border border-slate-600 px-3.5 text-[13px] font-medium text-slate-200 hover:border-slate-500 hover:bg-slate-800'
const helpClass = 'text-xs leading-normal text-slate-400'
const fileRowClass =
  'flex flex-wrap items-center gap-3.5 rounded-[10px] border border-slate-800 bg-[#0b1224] px-4 py-3.5'
const SKELETON_WIDTHS = ['w-[42%]', 'w-[92%]', 'w-[86%]', 'w-[64%]', 'w-[30%] mt-2.5', 'w-[88%]', 'w-[78%]', 'w-[52%]']

function IconTile({ tone, children }) {
  const tones = {
    indigo: 'bg-indigo-500/[.14] text-indigo-300',
    emerald: 'bg-emerald-500/[.12] text-emerald-400',
    rose: 'bg-rose-500/[.14] text-rose-400',
  }
  return (
    <span className={cn('flex flex-none items-center justify-center rounded-[10px]', tones[tone])}>{children}</span>
  )
}

// The dashed area of the empty and error views. The whole card takes a dropped file; `over` highlights it.
function DropZone({ bad = false, over = false, children }) {
  return (
    <div
      className={cn(
        'flex flex-col items-center gap-3.5 rounded-xl border-[1.5px] border-dashed px-6 py-10 text-center',
        bad ? 'border-rose-500/60 bg-rose-500/[.06]' : 'border-slate-500 bg-[#0b1224]',
        over && 'border-indigo-400 bg-indigo-500/[.08]',
      )}
    >
      {children}
    </div>
  )
}

// cvText: the stored text, or null. onUploaded() reloads the profile and resolves to its full cv_text.
export default function CvCard({ cvText, onUploaded }) {
  const [view, setView] = useState(cvText ? 'filled' : 'empty') // 'empty' | 'uploading' | 'error' | 'filled'
  const [stored, setStored] = useState(cvText ? { text: cvText, count: cvText.length } : null)
  const [uploadedName, setUploadedName] = useState(null)
  const [pending, setPending] = useState(null) // the file being read, or the one that failed
  const [error, setError] = useState(null)
  const [announcement, setAnnouncement] = useState('')
  const [over, setOver] = useState(false)
  const input = useRef(null)
  const busy = useRef(false)
  const uploadingRef = useRef(null)
  const alertRef = useRef(null)
  const textRef = useRef(null)
  const mounted = useRef(false)

  // The button that was clicked is gone after a view change, so focus moves to what the new view is about.
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true
      return
    }
    const target = { uploading: uploadingRef, error: alertRef, filled: textRef }[view]
    target?.current?.focus()
  }, [view])

  const choose = () => input.current?.click()

  async function upload(file) {
    if (busy.current) return
    setPending(file)
    const refused = checkCvFile(file)
    if (refused) {
      setError(describeCvError(refused))
      setView('error')
      return
    }
    busy.current = true
    setAnnouncement('')
    setView('uploading')
    try {
      const reply = await uploadCv(file)
      // The reply has only the start of the text; the profile has all of it.
      const full = await onUploaded().catch(() => null)
      const next = full ? { text: full, count: full.length } : { text: reply.preview, count: reply.char_count }
      setStored(next)
      setUploadedName(file.name)
      setAnnouncement(`CV uploaded. ${formatCharCount(next.count)}.`)
      setView('filled')
    } catch (e) {
      setError(describeCvError(e))
      setView('error')
    } finally {
      busy.current = false
    }
  }

  function onPick(event) {
    const file = event.target.files?.[0]
    // Cleared so that picking the same file again still fires a change.
    event.target.value = ''
    if (file) upload(file)
  }

  function onDrop(event) {
    // Always cancelled: a file dropped anywhere on the card must not open in the browser and leave the app.
    event.preventDefault()
    setOver(false)
    const file = event.dataTransfer?.files?.[0]
    if (file) upload(file)
  }

  return (
    <section
      aria-labelledby="cv-heading"
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
      className="flex min-w-0 flex-[2_1_480px] flex-col"
    >
      <Card className="flex flex-col gap-5 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <h2 id="cv-heading" className="m-0 text-base font-semibold text-slate-50">
            Your CV
          </h2>
          <span className={helpClass}>PDF only. Up to 5 MB and 20 pages.</span>
        </div>
        <input
          ref={input}
          type="file"
          accept="application/pdf,.pdf"
          aria-label="Choose PDF file"
          tabIndex={-1}
          className="hidden"
          onChange={onPick}
        />
        <span role="status" className="sr-only">
          {view === 'uploading' ? 'Reading your CV. This takes a few seconds.' : announcement}
        </span>

        {view === 'empty' && (
          <DropZone over={over}>
            <IconTile tone="indigo">
              <span className="flex size-12 items-center justify-center">
                <Upload className="size-[22px]" aria-hidden="true" />
              </span>
            </IconTile>
            <div className="flex flex-col gap-1.5">
              <span className="text-base font-semibold text-slate-50">Drop your CV here</span>
              <span className="max-w-[44ch] text-[13px] leading-relaxed text-slate-400">
                We read the text, show it to you here, and use it to shape your interview questions.
              </span>
            </div>
            <button type="button" onClick={choose} className={primaryClass}>
              Choose PDF
            </button>
          </DropZone>
        )}

        {view === 'uploading' && (
          <div ref={uploadingRef} tabIndex={-1} className="flex flex-col gap-5 focus-visible:outline-none">
            <div className={fileRowClass}>
              <IconTile tone="indigo">
                <span className="flex size-10 items-center justify-center">
                  <FileText className="size-5" aria-hidden="true" />
                </span>
              </IconTile>
              <div className="flex min-w-0 flex-[1_1_0] flex-col gap-2">
                <span className="truncate font-mono text-sm font-medium text-slate-50">{pending?.name}</span>
                <div
                  role="progressbar"
                  aria-label="Reading your CV"
                  className="relative h-1.5 overflow-hidden rounded-[3px] bg-slate-800"
                >
                  <span className="absolute inset-y-0 left-0 w-[38%] rounded-[3px] bg-indigo-500 motion-safe:animate-[indeterminate_1.3s_cubic-bezier(.4,.2,.2,1)_infinite]" />
                </div>
              </div>
            </div>
            <span className="text-[13px] text-slate-400">Reading your CV. This takes a few seconds.</span>
            <div
              aria-hidden="true"
              className="flex flex-col gap-3 rounded-lg border border-slate-800 bg-slate-950 px-5 py-[18px]"
            >
              {SKELETON_WIDTHS.map((w) => (
                <span key={w} className={cn('h-3 rounded-md bg-slate-800 motion-safe:animate-pulse', w)} />
              ))}
            </div>
          </div>
        )}

        {view === 'error' && error && (
          <DropZone bad over={over}>
            <IconTile tone="rose">
              <span className="flex size-12 items-center justify-center">
                <AlertCircle className="size-[22px]" aria-hidden="true" />
              </span>
            </IconTile>
            <div ref={alertRef} tabIndex={-1} role="alert" className="flex flex-col gap-1.5 focus-visible:outline-none">
              <span className="text-base font-semibold text-slate-50">{error.title}</span>
              <span className="max-w-[48ch] text-[13px] leading-relaxed text-slate-300">{error.message}</span>
            </div>
            <div className="flex flex-wrap justify-center gap-2.5">
              {error.canRetry && pending && (
                <button type="button" onClick={() => upload(pending)} className={primaryClass}>
                  Try again
                </button>
              )}
              <button type="button" onClick={choose} className={error.canRetry ? ghostClass : primaryClass}>
                Choose another PDF
              </button>
              {stored && (
                <button type="button" onClick={() => setView('filled')} className={ghostClass}>
                  Keep current CV
                </button>
              )}
            </div>
          </DropZone>
        )}

        {view === 'filled' && stored && (
          <div className="flex flex-col gap-5">
            <div className={fileRowClass}>
              <IconTile tone="emerald">
                <span className="flex size-10 items-center justify-center">
                  <FileText className="size-5" aria-hidden="true" />
                </span>
              </IconTile>
              <div className="flex min-w-0 flex-[1_1_200px] flex-col gap-1">
                <span className="truncate font-mono text-sm font-medium text-slate-50">
                  {uploadedName ?? 'Your CV'}
                </span>
                <span className="font-mono text-xs text-slate-400">{formatCharCount(stored.count)}</span>
              </div>
              <span className="inline-flex h-[26px] items-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-500/30 bg-emerald-500/[.12] px-2.5 font-mono text-xs font-medium text-emerald-400">
                <Check className="size-3" aria-hidden="true" />
                Text extracted
              </span>
              <button type="button" onClick={choose} className={ghostClass}>
                Replace
              </button>
            </div>
            <div className="flex flex-col gap-2.5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-mono text-[11px] font-medium uppercase tracking-[.08em] text-slate-400">
                  Extracted text
                </span>
                <span className={helpClass}>This is exactly what the interviewer reads.</span>
              </div>
              <pre
                ref={textRef}
                tabIndex={0}
                aria-label="Extracted CV text, scrollable"
                className="m-0 max-h-[340px] overflow-auto whitespace-pre-wrap break-words rounded-lg border border-slate-800 bg-slate-950 px-5 py-[18px] font-mono text-[13px] leading-[1.75] text-slate-300"
              >
                {stored.text}
              </pre>
              <span className={helpClass}>
                Only the text is stored. The PDF file itself is not kept. If the text looks wrong, the PDF may be a
                scan: export it again from your editor.
              </span>
            </div>
          </div>
        )}
      </Card>
    </section>
  )
}
