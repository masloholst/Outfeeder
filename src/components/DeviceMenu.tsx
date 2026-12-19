import { useRef, useState } from 'react'
import { FolderOpen, Save } from 'lucide-react'
import { downloadBackup, getLastBackup, InvalidBackupError, restoreBackup } from '../lib/backup'
import HeaderMenu from './HeaderMenu'

const BUTTON_CLASS = 'mt-2 flex w-full items-center justify-center gap-2 rounded-md px-3 py-3 disabled:opacity-50'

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
      <div className="space-y-3 leading-relaxed text-neutral-700">
        <p>
          This app has no sign-up. This is for the legal safety of the app’s owner, who does not store your data and is
          not responsible for it.
        </p>
        <p>
          All your data is stored on your device. It works without internet and stays here when you close and reopen
          the app. You can only see it on this device.
        </p>
        <div>
          <p>You will lose your data if you:</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            <li>lose, break or reset your phone;</li>
            <li>clear your browser data: in browser settings this is “Clear browsing data” or “Cookies and site data”;</li>
            <li>delete this app or your browser.</li>
          </ul>
        </div>
        <p>
          To keep your data safe, save a backup every week. We will remind you when you open the app. Keep the backup
          file somewhere else too, such as your cloud drive or computer.
        </p>
      </div>
      <p className="mt-4 text-xs text-neutral-500">
        Last backup: {lastBackup ? lastBackup.toLocaleDateString('en-GB', { dateStyle: 'medium' }) : 'never'}
      </p>
      <button type="button" disabled={busy} onClick={save} className={`${BUTTON_CLASS} bg-emerald-700 text-white hover:bg-emerald-800`}>
        <Save size={18} /> Save data
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => fileInputRef.current?.click()}
        className={`${BUTTON_CLASS} border border-neutral-300 hover:bg-neutral-100`}
      >
        <FolderOpen size={18} /> Load data from backup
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
    <HeaderMenu>
      <DeviceMenuContent onSignIn={onSignIn} />
    </HeaderMenu>
  )
}
