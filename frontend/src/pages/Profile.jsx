import { useCallback, useEffect, useState } from 'react'
import { fetchProfile } from '@/api/profile'
import Card from '@/components/common/Card'
import CvCard from '@/components/profile/CvCard'
import DetailsCard from '@/components/profile/DetailsCard'

const Bar = ({ className }) => <div className={`animate-pulse rounded bg-slate-800 motion-reduce:animate-none ${className}`} />

function Skeleton() {
  return (
    <div aria-hidden="true" className="flex flex-wrap items-start gap-6">
      <Card className="flex min-w-0 flex-[1_1_340px] flex-col gap-5 p-6">
        <Bar className="h-4 w-32" />
        <Bar className="h-11 w-full" />
        <Bar className="h-11 w-full" />
        <Bar className="h-24 w-full" />
      </Card>
      <Card className="flex min-w-0 flex-[2_1_480px] flex-col gap-5 p-6">
        <Bar className="h-4 w-24" />
        <Bar className="h-[220px] w-full" />
      </Card>
    </div>
  )
}

export default function Profile() {
  const [state, setState] = useState({ status: 'loading', profile: null })

  const load = useCallback(async () => {
    setState({ status: 'loading', profile: null })
    try {
      setState({ status: 'ready', profile: await fetchProfile() })
    } catch {
      setState({ status: 'error', profile: null })
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  // After an upload the reply holds only the start of the text, so the profile is read again for all of it.
  const reloadAfterUpload = useCallback(async () => {
    const profile = await fetchProfile()
    setState({ status: 'ready', profile })
    return profile.cv_text
  }, [])

  const { status, profile } = state

  return (
    <div aria-busy={status === 'loading'} className="flex w-full max-w-[1200px] flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <h1 className="m-0 text-[26px] font-bold tracking-tight text-slate-50">CV &amp; JD Profile</h1>
        <p className="m-0 max-w-[62ch] text-sm leading-relaxed text-slate-400">
          The interviewer reads your CV and target role before it writes each question. Keep both current.
        </p>
      </div>

      {status === 'loading' && (
        <>
          <span role="status" className="sr-only">
            Loading profile
          </span>
          <Skeleton />
        </>
      )}

      {status === 'error' && (
        <Card className="flex flex-col items-start gap-3 p-5">
          <p role="alert" className="m-0 text-sm text-amber-300">
            Couldn&apos;t load your profile. Check your connection and try again.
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
        <div className="flex flex-wrap items-start gap-6">
          <DetailsCard profile={profile} onSaved={(saved) => setState({ status: 'ready', profile: saved })} />
          <CvCard cvText={profile.cv_text} onUploaded={reloadAfterUpload} />
        </div>
      )}
    </div>
  )
}
