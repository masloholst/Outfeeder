// Keeps an unfinished analysis on this device: every cut-out that is not saved as an item yet.
// It has its own database, so the one with the user's photos never has to change.
export interface CropDraft {
  id: string
  userId: string
  outfitId: string
  blob: Blob
  createdAt: number
  /** Set once a category is chosen, until the item is saved. Used to finish saving after a restart. */
  item?: { id: string; categoryId: string }
}

const LAST_ANALYSIS_KEY = 'outfeeder:last-analysis'

function withStore<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open('outfeeder-drafts', 1)
    opening.onupgradeneeded = () => { opening.result.createObjectStore('crops', { keyPath: 'id' }) }
    opening.onerror = () => reject(opening.error)
    opening.onsuccess = () => {
      const database = opening.result
      const transaction = database.transaction('crops', mode)
      const request = work(transaction.objectStore('crops'))
      transaction.oncomplete = () => { database.close(); resolve(request.result) }
      transaction.onabort = () => { database.close(); reject(transaction.error) }
    }
  })
}

// Changes are written one after another, so a late write can't bring back a deleted draft.
let lastWrite: Promise<unknown> = Promise.resolve()

function write(work: (store: IDBObjectStore) => IDBRequest) {
  lastWrite = lastWrite
    .then(() => withStore('readwrite', work))
    .catch((error: unknown) => console.warn('Could not update the unfinished analysis', error))
}

export function saveDraft(draft: CropDraft) {
  write((store) => store.put(draft))
}

export function deleteDraft(id: string) {
  write((store) => store.delete(id))
}

export async function loadDrafts(userId: string): Promise<CropDraft[]> {
  await lastWrite
  try {
    const drafts = await withStore<CropDraft[]>('readonly', (store) => store.getAll())
    return drafts.filter((draft) => draft.userId === userId).sort((a, b) => a.createdAt - b.createdAt)
  } catch (error) {
    console.warn('Could not read the unfinished analysis', error)
    return []
  }
}

export function getLastAnalysis(userId: string) {
  return localStorage.getItem(`${LAST_ANALYSIS_KEY}:${userId}`)
}

export function setLastAnalysis(userId: string, outfitId: string | null) {
  const key = `${LAST_ANALYSIS_KEY}:${userId}`
  if (outfitId) localStorage.setItem(key, outfitId)
  else localStorage.removeItem(key)
}
