import { useState } from 'react'
import { MIN_PASSWORD_LENGTH } from '../lib/auth'
import { supabase } from '../lib/supabase'
import HeaderMenu from './HeaderMenu'
import StatusRow from './StatusRow'

const SAFETY: { action: string; value: string; kept: boolean }[] = [
  { action: 'Close or reopen the app', value: 'Kept', kept: true },
  { action: 'Clear cookies & site data', value: 'Kept', kept: true },
  { action: 'Uninstall the browser', value: 'Kept', kept: true },
  { action: 'Lose this phone', value: 'Kept', kept: true },
  { action: 'Use offline', value: 'Needs internet', kept: false },
]

function AccountMenuContent({ email }: { email: string }) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<{ text: string; isError: boolean } | null>(null)

  async function savePassword(event: React.FormEvent) {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    setStatus(null)
    const { error } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (!error) setPassword('')
    setStatus(error ? { text: error.message, isError: true } : { text: 'Password saved.', isError: false })
  }

  async function signOut() {
    setBusy(true)
    // Only this device: other phones and browsers stay signed in.
    const { error } = await supabase!.auth.signOut({ scope: 'local' })
    if (error) {
      setBusy(false)
      setStatus({ text: error.message, isError: true })
    }
  }

  return (
    <>
      <p className="mb-3 rounded-md bg-emerald-100 px-3 py-2 text-emerald-900">Owner settings. Only you see this screen.</p>
      <h2 className="text-xl font-bold leading-tight">Your data is stored in your account.</h2>
      <p className="mt-2 leading-snug text-neutral-600">
        You see it on every device where you sign in. Other people can’t see it.
      </p>
      <h2 className="mt-6 text-xl font-bold leading-tight">When is my data safe?</h2>
      <ul className="mt-3 divide-y divide-neutral-200 rounded-lg border border-neutral-200 px-3">
        {SAFETY.map(({ action, value, kept }) => (
          <StatusRow key={action} tone={kept ? 'good' : 'warning'} label={action} value={value} />
        ))}
      </ul>
      <details className="mt-5">
        <summary className="cursor-pointer text-neutral-600 hover:text-neutral-900">My account</summary>
        <p className="mt-3 text-xs text-neutral-500">Signed in as</p>
        <p className="break-all font-medium">{email}</p>
        <form onSubmit={(event) => void savePassword(event)} className="mt-4 border-t border-neutral-200 pt-4">
          <input type="email" autoComplete="username" value={email} readOnly hidden />
          <label className="block text-xs text-neutral-500">
            New password
            <input
              type="password"
              autoComplete="new-password"
              required
              minLength={MIN_PASSWORD_LENGTH}
              value={password}
              placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
              onChange={(event) => setPassword(event.target.value)}
              className="mt-1 w-full rounded-md border border-neutral-300 px-2 py-2 text-base text-neutral-900 outline-none focus:border-neutral-900"
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="mt-2 w-full rounded-md border border-neutral-300 px-3 py-2 hover:bg-neutral-100 disabled:opacity-50"
          >
            Save password
          </button>
        </form>
        {status && (
          <p role={status.isError ? 'alert' : 'status'} className={`mt-2 ${status.isError ? 'text-red-700' : 'text-emerald-700'}`}>
            {status.text}
          </p>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => void signOut()}
          className="mt-4 w-full rounded-md bg-neutral-900 px-3 py-2 text-white hover:bg-neutral-700 disabled:opacity-50"
        >
          Sign out
        </button>
      </details>
    </>
  )
}

export default function AccountMenu({ email }: { email: string }) {
  return (
    <HeaderMenu>
      <AccountMenuContent email={email} />
    </HeaderMenu>
  )
}
