import { Check } from 'lucide-react'
import { useRef, useState } from 'react'
import { updateProfile } from '@/api/profile'
import Card from '@/components/common/Card'
import useTablistKeys from '@/hooks/useTablistKeys'
import { cn } from '@/lib/utils'
import { ROLE_SUGGESTIONS, goalOptions } from '@/utils/profile'

const fieldClass =
  'h-11 w-full rounded-lg border border-slate-500 bg-slate-950 px-3.5 text-sm text-slate-200 placeholder:text-slate-400 hover:border-slate-400 focus:border-indigo-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400'
const labelClass = 'text-[13px] font-semibold text-slate-200'
const helpClass = 'text-xs leading-normal text-slate-400'
const errorClass = 'text-xs font-medium leading-normal text-rose-400'

const savedValues = (profile) => ({
  name: profile.full_name ?? '',
  role: profile.target_role ?? '',
  goal: profile.english_target ?? '',
})

const goalId = (options, goal) => `goal-${options.indexOf(goal)}`

// profile: the GET /profile shape. onSaved(profile) gets the saved reply.
export default function DetailsCard({ profile, onSaved }) {
  const [saved, setSaved] = useState(() => savedValues(profile))
  const [form, setForm] = useState(saved)
  const [edited, setEdited] = useState({ name: false, role: false })
  const [status, setStatus] = useState('clean') // 'clean' | 'saving' | 'saved' | 'error'
  // A state flag only blocks after the next render; the ref stops a second click in the same tick.
  const inFlight = useRef(false)

  const options = goalOptions(saved.goal)
  const goalKeys = useTablistKeys(
    options,
    form.goal,
    (goal) => change('goal', goal),
    (goal) => goalId(options, goal),
    {
      upDown: true,
    },
  )

  const trimmed = {
    name: form.name.trim(),
    role: form.role.trim(),
    goal: form.goal,
  }
  const dirty = trimmed.name !== saved.name || trimmed.role !== saved.role || trimmed.goal !== saved.goal
  const nameBlank = trimmed.name === ''
  const roleBlank = trimmed.role === ''
  const canSave = dirty && !nameBlank && !roleBlank && status !== 'saving'

  function change(field, value) {
    setForm((f) => ({ ...f, [field]: value }))
    if (field in edited) setEdited((e) => ({ ...e, [field]: true }))
    if (status === 'saved' || status === 'error') setStatus('clean')
  }

  async function save(event) {
    event.preventDefault()
    if (inFlight.current || !canSave) return
    inFlight.current = true
    setStatus('saving')
    try {
      const reply = await updateProfile({
        fullName: trimmed.name,
        targetRole: trimmed.role,
        englishTarget: trimmed.goal,
      })
      const next = savedValues(reply)
      setSaved(next)
      setForm(next)
      setStatus('saved')
      onSaved(reply)
    } catch {
      setStatus('error')
    } finally {
      inFlight.current = false
    }
  }

  let indicator = { text: 'All changes saved', className: 'text-emerald-400' }
  if (dirty) indicator = { text: 'Unsaved changes', className: 'text-amber-400' }
  else if (status === 'saved') indicator = { text: 'Saved just now', className: 'text-emerald-400' }
  const goalIsKnown = options.includes(form.goal)

  return (
    <section aria-labelledby="details-heading" className="flex min-w-0 flex-[1_1_340px] flex-col">
      <Card className="p-6">
        <form onSubmit={save} noValidate className="flex flex-col gap-[22px]">
          <h2 id="details-heading" className="m-0 text-base font-semibold text-slate-50">
            Your details
          </h2>

          <div className="flex flex-col gap-2">
            <label htmlFor="profile-name" className={labelClass}>
              Full name
            </label>
            <input
              id="profile-name"
              type="text"
              autoComplete="name"
              maxLength={100}
              value={form.name}
              aria-invalid={edited.name && nameBlank}
              aria-describedby={edited.name && nameBlank ? 'profile-name-error' : undefined}
              onChange={(e) => change('name', e.target.value)}
              className={cn(fieldClass, edited.name && nameBlank && 'border-rose-500')}
            />
            {edited.name && nameBlank && (
              <span id="profile-name-error" className={errorClass}>
                Enter your name so reports can address you.
              </span>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <label htmlFor="profile-role" className={labelClass}>
              Target role
            </label>
            <input
              id="profile-role"
              type="text"
              maxLength={100}
              value={form.role}
              aria-invalid={edited.role && roleBlank}
              aria-describedby={edited.role && roleBlank ? 'profile-role-error profile-role-help' : 'profile-role-help'}
              onChange={(e) => change('role', e.target.value)}
              className={cn(fieldClass, edited.role && roleBlank && 'border-rose-500')}
            />
            {edited.role && roleBlank && (
              <span id="profile-role-error" className={errorClass}>
                Enter the role you are preparing for.
              </span>
            )}
            <div role="group" aria-label="Role suggestions" className="flex flex-wrap gap-2">
              {ROLE_SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => change('role', suggestion)}
                  className="h-8 rounded-full border border-slate-600 px-3 text-xs font-medium text-slate-300 hover:border-slate-400 hover:bg-slate-800 hover:text-slate-50"
                >
                  {suggestion}
                </button>
              ))}
            </div>
            <span id="profile-role-help" className={helpClass}>
              Sets the question bank and the level of follow-ups.
            </span>
          </div>

          <div className="flex flex-col gap-2">
            <span id="goal-label" className={labelClass}>
              English goal
            </span>
            <div
              role="radiogroup"
              aria-labelledby="goal-label"
              aria-describedby="goal-help"
              onKeyDown={goalKeys.onKeyDown}
              className="grid grid-cols-2 gap-2"
            >
              {options.map((goal, i) => {
                const checked = form.goal === goal
                return (
                  <button
                    key={goal}
                    type="button"
                    role="radio"
                    id={`goal-${i}`}
                    aria-checked={checked}
                    tabIndex={goalIsKnown ? goalKeys.tabIndexFor(goal) : i === 0 ? 0 : -1}
                    onClick={() => change('goal', goal)}
                    className={cn(
                      'flex h-11 items-center justify-center whitespace-nowrap rounded-lg border px-3 font-mono text-[13px] font-medium',
                      checked
                        ? 'border-indigo-500 bg-indigo-600/[.18] text-white'
                        : 'border-slate-500 bg-slate-950 text-slate-300 hover:border-slate-400 hover:text-white',
                    )}
                  >
                    {goal}
                  </button>
                )
              })}
            </div>
            <span id="goal-help" className={helpClass}>
              Used to grade your writing and speaking against a band target.
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="submit"
              disabled={!canSave}
              className="inline-flex h-11 items-center justify-center rounded-lg bg-indigo-600 px-5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-400"
            >
              {status === 'saving' ? 'Saving…' : 'Save changes'}
            </button>
            <span className={cn('flex items-center gap-1.5 text-xs', indicator.className)}>
              <Check className="size-3.5" aria-hidden="true" />
              {indicator.text}
            </span>
          </div>
          {status === 'error' && (
            <p role="alert" className="m-0 text-[13px] text-rose-300">
              Couldn&apos;t save your changes. Try again.
            </p>
          )}
        </form>
      </Card>
    </section>
  )
}
