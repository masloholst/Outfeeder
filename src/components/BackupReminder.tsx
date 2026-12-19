import { useEffect, useState } from 'react'
import { Save } from 'lucide-react'
import { BACKUP_SAVED_EVENT, downloadBackup, isBackupDue, snoozeBackupReminder } from '../lib/backup'

// Shown when the app is opened a week or more after the last backup.
export default function BackupReminder({ firstSavedAt }: { firstSavedAt: string }) {
  const [visible, setVisible] = useState(() => isBackupDue(firstSavedAt))
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const hide = () => setVisible(false)
    window.addEventListener(BACKUP_SAVED_EVENT, hide)
    return () => window.removeEventListener(BACKUP_SAVED_EVENT, hide)
  }, [])

  if (!visible) return null
  return (
    <div role="status" className="mx-3 mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm md:mx-6">
      <p className="min-w-48 flex-1">
        {failed
          ? 'Couldn’t save the backup. Please try again.'
          : 'Time for your weekly backup. Save your data so you don’t lose it.'}
      </p>
      <button
        type="button"
        onClick={() => { downloadBackup().catch((error) => { console.error('Backup failed', error); setFailed(true) }) }}
        className="flex items-center gap-2 rounded-md bg-emerald-700 px-3 py-2 text-white hover:bg-emerald-800"
      >
        <Save size={18} /> Save backup
      </button>
      <button type="button" onClick={() => { snoozeBackupReminder(); setVisible(false) }} className="px-1 py-2 underline underline-offset-4">
        Later
      </button>
    </div>
  )
}
