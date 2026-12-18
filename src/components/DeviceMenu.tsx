import { useRef, useState } from 'react'
import { downloadBackup, getLastBackup, InvalidBackupError, restoreBackup } from '../lib/backup'
import HeaderMenu from './HeaderMenu'

const BUTTON_CLASS = 'mt-2 w-full rounded-md border border-neutral-300 px-3 py-2 hover:bg-neutral-100 disabled:opacity-50'

function DeviceMenuContent({ onSignIn }: { onSignIn?: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lastBackup, setLastBackup] = useState(getLastBackup)
  const fileInputRef = useRef<HTMLInputElement>(null)

  async function run(action: () => Promise<void>, fallback: string) {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (cause) {
      console.error(fallback, cause)
      setError(cause instanceof InvalidBackupError ? cause.message : fallback)
    } finally {
      setBusy(false)
    }
  }

  function save() {
    void run(async () => {
      await downloadBackup()
      setLastBackup(getLastBackup())
    }, 'Couldn’t create the backup. Please try again.')
  }

  function restore(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    void run(async () => {
      await restoreBackup(file)
      window.location.reload()
    }, 'Couldn’t restore the backup. There may not be enough space on this device.')
  }

  return (
    <>
      <p className="font-medium">Saved on this device</p>
      <p className="mt-1 text-neutral-600">
        Your photos and items stay in this browser. Clearing its data or losing the device deletes them, so save a
        backup from time to time.
      </p>
      <p className="mt-3 text-xs text-neutral-500">
        Last backup: {lastBackup ? lastBackup.toLocaleDateString('en-GB', { dateStyle: 'medium' }) : 'never'}
      </p>
      <button type="button" disabled={busy} onClick={save} className={BUTTON_CLASS}>Save backup</button>
      <button type="button" disabled={busy} onClick={() => fileInputRef.current?.click()} className={BUTTON_CLASS}>
        Restore from backup
      </button>
      <input ref={fileInputRef} type="file" hidden onChange={restore} />
      {error && <p role="alert" className="mt-2 text-red-700">{error}</p>}
      {onSignIn && (
        <button type="button" onClick={onSignIn} className="mt-4 text-xs text-neutral-500 underline underline-offset-4">
          Owner sign in
        </button>
      )}
    </>
  )
}

export default function DeviceMenu({ onSignIn }: { onSignIn?: () => void }) {
  return (
    <HeaderMenu label="Your data">
      <DeviceMenuContent onSignIn={onSignIn} />
    </HeaderMenu>
  )
}
