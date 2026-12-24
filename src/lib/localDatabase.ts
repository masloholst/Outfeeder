import { getLocalProjectId, localDatabaseName } from './projects'

export type Table = 'categories' | 'outfits' | 'items'
export type StoreName = Table | 'files'
export type Row = Record<string, unknown> & { id: string }

export const TABLES: Table[] = ['categories', 'outfits', 'items']

// Renaming the database or a store would make existing users' photos disappear from the app.
// Other projects get databases of their own; the main project keeps 'outfeeder'.
const DATABASE_NAME = localDatabaseName(getLocalProjectId())
const DATABASE_VERSION = 1

let connection: Promise<IDBDatabase> | null = null

function openDatabase() {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)
    request.onupgradeneeded = () => {
      for (const table of TABLES) request.result.createObjectStore(table, { keyPath: 'id' })
      // Image files, keyed by "bucket/path".
      request.result.createObjectStore('files')
    }
    request.onsuccess = () => {
      const database = request.result
      // Mobile browsers may drop the connection in the background: reopen on the next call.
      database.onclose = () => { connection = null }
      database.onversionchange = () => { database.close(); connection = null }
      resolve(database)
    }
    request.onerror = () => { connection = null; reject(request.error) }
  })
  return connection
}

export function asPromise<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

// Resolves only after the browser has committed the changes, so "saved" really means saved.
export async function runTransaction<T>(
  stores: StoreName[],
  mode: IDBTransactionMode,
  work: (transaction: IDBTransaction) => Promise<T>,
): Promise<T> {
  const database = await openDatabase()
  const transaction = database.transaction(stores, mode, { durability: 'strict' })
  const committed = new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error ?? new Error('Saving was interrupted'))
  })
  committed.catch(() => undefined)
  try {
    const result = await work(transaction)
    await committed
    return result
  } catch (error) {
    try { transaction.abort() } catch { /* already finished */ }
    throw error
  }
}
