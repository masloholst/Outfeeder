import { asPromise, runTransaction, TABLES } from './localDatabase'
import type { Row, Table } from './localDatabase'
import { getLocalProjectId, listLocalProjects } from './projects'
import { localVisualsKey, readLocalVisuals, writeLocalVisuals } from './visuals'
import type { Visual } from './visuals'

// File layout: signature, header length (uint32), JSON header, then all images one after another.
const SIGNATURE = 'OUTFEEDER1'
const PREFIX_LENGTH = SIGNATURE.length + 4
// A backup holds the open project only, so each project keeps its own dates. The main one keeps the old keys.
const PROJECT_ID = getLocalProjectId()
const forProject = (key: string) => PROJECT_ID ? `${key}:${PROJECT_ID}` : key
const LAST_BACKUP_KEY = forProject('outfeeder:last-backup')
const SNOOZED_UNTIL_KEY = forProject('outfeeder:backup-reminder-after')
const DAY = 24 * 60 * 60 * 1000

export const BACKUP_SAVED_EVENT = 'outfeeder:backup-saved'

export class InvalidBackupError extends Error {
  constructor() {
    super('This file isn’t an outfeeder backup, or it is damaged.')
  }
}

interface BackupHeader {
  tables: Record<Table, Row[]>
  files: { key: string; type: string; size: number }[]
  /** Pictures of the Visual section. Missing in older backups. */
  visuals?: Visual[]
}

export function getLastBackup() {
  const value = localStorage.getItem(LAST_BACKUP_KEY)
  return value ? new Date(value) : null
}

export function isBackupFresh() {
  const last = getLastBackup()
  return last !== null && Date.now() - last.getTime() < 7 * DAY
}

// Counts a week from the last backup, or from the first photo if there has been none.
export function isBackupDue(firstSavedAt: string) {
  const now = Date.now()
  if (now < Number(localStorage.getItem(SNOOZED_UNTIL_KEY))) return false
  return now - (getLastBackup() ?? new Date(firstSavedAt)).getTime() >= 7 * DAY
}

export function snoozeBackupReminder() {
  localStorage.setItem(SNOOZED_UNTIL_KEY, String(Date.now() + DAY))
}

export async function downloadBackup() {
  const { header, blobs } = await runTransaction([...TABLES, 'files'], 'readonly', async (transaction) => {
    const [categories, outfits, items, keys, blobs] = await Promise.all([
      asPromise<Row[]>(transaction.objectStore('categories').getAll()),
      asPromise<Row[]>(transaction.objectStore('outfits').getAll()),
      asPromise<Row[]>(transaction.objectStore('items').getAll()),
      asPromise(transaction.objectStore('files').getAllKeys()),
      asPromise<Blob[]>(transaction.objectStore('files').getAll()),
    ])
    const header: BackupHeader = {
      tables: { categories, outfits, items },
      files: blobs.map((blob, index) => ({ key: String(keys[index]), type: blob.type, size: blob.size })),
    }
    return { header, blobs }
  })
  header.visuals = readLocalVisuals(localVisualsKey())
  const headerBytes = new TextEncoder().encode(JSON.stringify(header))
  const length = new DataView(new ArrayBuffer(4))
  length.setUint32(0, headerBytes.length)
  const file = new Blob([SIGNATURE, length.buffer, headerBytes, ...blobs], { type: 'application/octet-stream' })

  const now = new Date()
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  const project = listLocalProjects().find((entry) => entry.id === PROJECT_ID)
  const projectPart = project ? `${project.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'project'}-` : ''
  link.download = `outfeeder-${projectPart}${now.toISOString().slice(0, 10)}.backup`
  link.click()
  // The browser reads the file after the click, so release it later.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
  localStorage.setItem(LAST_BACKUP_KEY, now.toISOString())
  window.dispatchEvent(new Event(BACKUP_SAVED_EVENT))
}

async function readHeader(file: File): Promise<{ header: BackupHeader; offset: number }> {
  const prefix = await file.slice(0, PREFIX_LENGTH).arrayBuffer()
  if (
    prefix.byteLength < PREFIX_LENGTH
    || new TextDecoder().decode(prefix.slice(0, SIGNATURE.length)) !== SIGNATURE
  ) throw new InvalidBackupError()
  const offset = PREFIX_LENGTH + new DataView(prefix).getUint32(SIGNATURE.length)
  let header: BackupHeader
  try {
    header = JSON.parse(await file.slice(PREFIX_LENGTH, offset).text()) as BackupHeader
  } catch {
    throw new InvalidBackupError()
  }
  const isComplete = Array.isArray(header.files)
    && TABLES.every((table) => Array.isArray(header.tables?.[table]))
    && offset + header.files.reduce((sum, entry) => sum + entry.size, 0) === file.size
  if (!isComplete) throw new InvalidBackupError()
  return { header, offset }
}

// Adds what is missing on this device. Existing photos and items are never changed or removed.
export async function restoreBackup(file: File) {
  const { header, offset } = await readHeader(file)
  let position = offset
  const files: { key: string; blob: Blob }[] = []
  for (const { key, type, size } of header.files) {
    files.push({ key, blob: new Blob([await file.slice(position, position + size).arrayBuffer()], { type }) })
    position += size
  }

  await runTransaction([...TABLES, 'files'], 'readwrite', async (transaction) => {
    const addMissing = async (store: IDBObjectStore, id: string, value: unknown, key?: string) => {
      if (await asPromise(store.getKey(id)) === undefined) await asPromise(store.add(value, key))
    }
    const categoryStore = transaction.objectStore('categories')
    const existing = await asPromise<Row[]>(categoryStore.getAll())
    const categoryIds = new Map<unknown, string>()
    for (const category of header.tables.categories) {
      // The same category may have been created again on this device under another id.
      const match = existing.find((entry) => entry.id === category.id)
        ?? existing.find((entry) => entry.name === category.name)
      categoryIds.set(category.id, match?.id ?? category.id)
      if (!match) await addMissing(categoryStore, category.id, category)
    }
    for (const outfit of header.tables.outfits) {
      await addMissing(transaction.objectStore('outfits'), outfit.id, outfit)
    }
    for (const item of header.tables.items) {
      await addMissing(transaction.objectStore('items'), item.id, {
        ...item,
        category_id: categoryIds.get(item.category_id) ?? item.category_id,
      })
    }
    for (const { key, blob } of files) await addMissing(transaction.objectStore('files'), key, blob, key)
  })
  if (Array.isArray(header.visuals)) {
    const key = localVisualsKey()
    const current = readLocalVisuals(key)
    const missing = header.visuals.filter((visual) => !current.some((entry) => entry.id === visual.id))
    if (missing.length) writeLocalVisuals([...current, ...missing], key)
  }
}
