import { useRef, useState } from 'react'
import { FileUp, Save } from 'lucide-react'
import { downloadBackup, getLastBackup, isBackupFresh, InvalidBackupError, restoreBackup } from '../lib/backup'
import { listLocalProjects } from '../lib/projects'
import HeaderMenu from './HeaderMenu'
import StatusRow from './StatusRow'

const BUTTON_CLASS = 'flex w-full items-center justify-center gap-2.5 rounded-lg px-3 py-3 disabled:opacity-50'

const SAFETY: { action: string; kept: boolean }[] = [
  { action: 'Close or reopen the app', kept: true },
  { action: 'Use offline', kept: true },
  { action: 'Clear browsing history only', kept: true },
  { action: 'Clear cookies & site data', kept: false },
  { action: 'Uninstall the browser', kept: false },
  { action: 'Lose this phone', kept: false },
]

function DeviceMenuContent() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [backup, setBackup] = useState(() => ({ date: getLastBackup(), isFresh: isBackupFresh() }))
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
      setBackup({ date: getLastBackup(), isFresh: isBackupFresh() })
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
      <h2 className="text-xl font-bold leading-tight">Your data is stored only on this device.</h2>
      <p className="mt-2 leading-snug text-neutral-600">
        Do not clear cookies or site data, or uninstall your browser, to avoid losing it. Use a backup to keep your data
        safe and transfer it to another device.
      </p>
      <ul className="mt-4 divide-y divide-neutral-200 rounded-lg border border-neutral-200 px-3">
        <StatusRow tone="good" label="On this device" value="Saved" />
        <StatusRow
          tone={backup.isFresh ? 'good' : 'warning'}
          label="Backup"
          value={backup.date ? backup.date.toLocaleDateString('en-GB', { dateStyle: 'medium' }) : 'Not saved yet'}
        />
      </ul>
      <button
        type="button"
        disabled={busy}
        onClick={save}
        className={`${BUTTON_CLASS} mt-4 bg-emerald-700 text-white hover:bg-emerald-800`}
      >
        <Save size={20} /> <span className="text-base font-semibold">Save backup</span>
      </button>
      <p className="my-2.5 text-center text-xs text-neutral-600">
        Save weekly. Keep the file off this phone.
        {listLocalProjects().length > 0 && <> Each project is saved separately: this saves the open one.</>}
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={() => fileInputRef.current?.click()}
        className={`${BUTTON_CLASS} border border-neutral-400 hover:bg-neutral-100`}
      >
        <FileUp size={20} /> <span className="text-base font-semibold">Restore from backup</span>
      </button>
      <input ref={fileInputRef} type="file" hidden onChange={restore} />
      {error && <p role="alert" className="mt-2 text-red-700">{error}</p>}
      <h2 className="mt-6 text-xl font-bold leading-tight">When is my data safe?</h2>
      <ul className="mt-3 divide-y divide-neutral-200 rounded-lg border border-neutral-200 px-3">
        {SAFETY.map(({ action, kept }) => (
          <StatusRow key={action} tone={kept ? 'good' : 'bad'} label={action} value={kept ? 'Kept' : 'Lost'} />
        ))}
      </ul>
      <p className="mt-4 text-xs leading-relaxed text-neutral-600">
        This app has no sign-up, for the legal safety of its owner. The owner does not store your data and is not
        responsible for it.
      </p>
    </>
  )
}

export default function DeviceMenu() {
  return (
    <HeaderMenu>
      <DeviceMenuContent />
    </HeaderMenu>
  )
}
