import { useState } from 'react'
import { MIN_PASSWORD_LENGTH } from '../lib/auth'
import { supabase } from '../lib/supabase'
import HeaderMenu from './HeaderMenu'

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
      <p className="text-xs text-neutral-500">Signed in as</p>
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
    </>
  )
}

export default function AccountMenu({ email }: { email: string }) {
  return (
    <HeaderMenu label="Account">
      <AccountMenuContent email={email} />
    </HeaderMenu>
  )
}
