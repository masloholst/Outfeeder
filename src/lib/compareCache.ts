// Keeps what Compare measured on this device, so the page opens at once next time.
// Each entry says which version of the picture it was measured from; a new version is measured again.

export interface CachedRow { id: string; tap: string; row: unknown }

function withStore<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open('outfeeder-compare', 1)
    opening.onupgradeneeded = () => { opening.result.createObjectStore('rows', { keyPath: 'id' }) }
    opening.onerror = () => reject(opening.error)
    opening.onsuccess = () => {
      const database = opening.result
      const transaction = database.transaction('rows', mode)
      const request = work(transaction.objectStore('rows'))
      transaction.oncomplete = () => { database.close(); resolve(request.result) }
      transaction.onabort = () => { database.close(); reject(transaction.error) }
      transaction.onerror = () => { database.close(); reject(transaction.error) }
    }
  })
}

export async function readCachedRows(): Promise<Map<string, CachedRow>> {
  try {
    const all = await withStore<CachedRow[]>('readonly', (store) => store.getAll() as IDBRequest<CachedRow[]>)
    return new Map(all.map((entry) => [entry.id, entry]))
  } catch (error) {
    console.warn('Could not read the saved Compare measures', error)
    return new Map()
  }
}

export function saveCachedRow(entry: CachedRow) {
  void withStore('readwrite', (store) => store.put(entry)).catch((error: unknown) => console.warn('Could not save the Compare measures', error))
}

export function forgetCachedRow(id: string) {
  void withStore('readwrite', (store) => store.delete(id)).catch(() => undefined)
}
