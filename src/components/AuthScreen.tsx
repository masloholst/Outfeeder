import { useState } from 'react'
import { supabase } from '../lib/supabase'

const INPUT_CLASS = 'mt-1 w-full border-0 border-b border-neutral-400 bg-transparent py-3 text-base outline-none focus:border-neutral-900'

interface Status {
  text: string
  isError: boolean
}

export default function AuthScreen({ onCancel }: { onCancel: () => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<Status | null>(null)
  const redirectTo = new URL(import.meta.env.BASE_URL, window.location.origin).toString()

  async function run(action: () => Promise<Status | null>) {
    setBusy(true)
    setStatus(null)
    try {
      setStatus(await action())
    } catch (error) {
      console.error('Authentication failed', error)
      setStatus({ text: 'Something went wrong. Please try again.', isError: true })
    } finally {
      setBusy(false)
    }
  }

  // After a successful sign-in the session listener in App replaces this screen.
  function signInWithPassword(event: React.FormEvent) {
    event.preventDefault()
    void run(async () => {
      if (!supabase) return null
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      return error ? { text: error.message, isError: true } : null
    })
  }

  function sendLink(event: React.MouseEvent<HTMLButtonElement>) {
    const emailInput = event.currentTarget.form?.elements.namedItem('email')
    if (emailInput instanceof HTMLInputElement && !emailInput.reportValidity()) return
    void run(async () => {
      if (!supabase) return null
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: { emailRedirectTo: redirectTo, shouldCreateUser: false },
      })
      return error
        ? { text: error.message, isError: true }
        : { text: 'Sign-in link sent. Check your email.', isError: false }
    })
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f7f7f5] p-6">
      <div className="w-full max-w-sm">
        <h1 className="text-3xl font-bold tracking-tight">outfeeder</h1>
        <p className="mt-2 text-sm text-neutral-600">Sign in to the owner’s account.</p>
        <form onSubmit={signInWithPassword} className="mt-8 text-sm text-neutral-600">
          <label className="block">
            Email
            <input
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className={INPUT_CLASS}
            />
          </label>
          <label className="mt-5 block">
            Password
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className={INPUT_CLASS}
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="mt-6 w-full rounded-md bg-emerald-700 px-4 py-3 text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            {busy ? 'Please wait…' : 'Sign in'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={sendLink}
            className="mt-4 underline underline-offset-4 hover:text-neutral-900"
          >
            Forgot password? Email me a sign-in link
          </button>
        </form>
        {status && (
          <p role={status.isError ? 'alert' : 'status'} className={`mt-4 text-sm ${status.isError ? 'text-red-700' : 'text-neutral-700'}`}>
            {status.text}
          </p>
        )}
        <button
          type="button"
          onClick={onCancel}
          className="mt-8 text-sm text-neutral-600 underline underline-offset-4 hover:text-neutral-900"
        >
          Use without an account
        </button>
      </div>
    </main>
  )
}
