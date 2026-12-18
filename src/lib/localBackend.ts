import { asPromise, runTransaction } from './localDatabase'
import type { Row, Table } from './localDatabase'

// Keeps everything in this browser's IndexedDB behind the part of the Supabase client API the app uses.
export const LOCAL_USER_ID = 'local'

interface Result {
  data: unknown
  error: Error | null
  count?: number
}

function toError(error: unknown) {
  return error instanceof Error ? error : new Error(String(error))
}

class LocalQuery implements PromiseLike<Result> {
  private action: 'select' | 'insert' | 'update' | 'delete' = 'select'
  private values: Record<string, unknown> = {}
  private filters: [string, unknown][] = []
  private sortColumn: string | null = null
  private isSingle = false
  private table: Table

  constructor(table: Table) {
    this.table = table
  }

  // Column lists are ignored: whole rows are returned.
  select() { return this }
  insert(values: Record<string, unknown>) { this.action = 'insert'; this.values = values; return this }
  update(values: Record<string, unknown>) { this.action = 'update'; this.values = values; return this }
  delete() { this.action = 'delete'; return this }
  eq(column: string, value: unknown) { this.filters.push([column, value]); return this }
  // Always ascending: the app never asks for another direction.
  order(column: string) { this.sortColumn = column; return this }
  single() { this.isSingle = true; return this }

  then<A = Result, B = never>(
    onFulfilled?: ((value: Result) => A | PromiseLike<A>) | null,
    onRejected?: ((reason: unknown) => B | PromiseLike<B>) | null,
  ): Promise<A | B> {
    return this.run().then(onFulfilled, onRejected)
  }

  private async run(): Promise<Result> {
    try {
      const rows = await runTransaction(
        [this.table],
        this.action === 'select' ? 'readonly' : 'readwrite',
        (transaction) => this.execute(transaction.objectStore(this.table)),
      )
      if (!this.isSingle) return { data: rows, error: null, count: rows.length }
      return rows.length === 1
        ? { data: rows[0], error: null }
        : { data: null, error: new Error('Record not found') }
    } catch (error) {
      return { data: null, error: toError(error) }
    }
  }

  private async execute(store: IDBObjectStore): Promise<Row[]> {
    if (this.action === 'insert') {
      const row: Row = {
        id: crypto.randomUUID(),
        created_at: new Date().toISOString(),
        ...(this.table === 'outfits' ? { archived: false } : {}),
        ...this.values,
      }
      await asPromise(store.add(row))
      return [row]
    }

    const id = this.filters.find(([column]) => column === 'id')?.[1]
    const candidates: (Row | undefined)[] = typeof id === 'string'
      ? [await asPromise(store.get(id))]
      : await asPromise(store.getAll())
    let rows = candidates.filter((row): row is Row =>
      row !== undefined && this.filters.every(([column, value]) => row[column] === value)
    )
    if (this.action === 'update') {
      rows = rows.map((row) => ({ ...row, ...this.values }))
      await Promise.all(rows.map((row) => asPromise(store.put(row))))
    }
    if (this.action === 'delete') await Promise.all(rows.map((row) => asPromise(store.delete(row.id))))
    const column = this.sortColumn
    if (column) rows.sort((a, b) => Number(a[column]) - Number(b[column]))
    return rows
  }
}

const imageUrls = new Map<string, string>()

// Asks the browser not to clear the photos when the device runs low on space.
async function requestPersistence() {
  try {
    if (!(await navigator.storage.persisted())) await navigator.storage.persist()
  } catch { /* not supported: the photos are still saved */ }
}

function localBucket(bucket: string) {
  const keyOf = (path: string) => `${bucket}/${path}`
  return {
    async upload(path: string, file: Blob) {
      try {
        void requestPersistence()
        // Copy the bytes: a picked file may be only a reference to the phone's gallery.
        const copy = new Blob([await file.arrayBuffer()], { type: file.type })
        await runTransaction(['files'], 'readwrite', (transaction) =>
          asPromise(transaction.objectStore('files').add(copy, keyOf(path)))
        )
        return { data: { path }, error: null }
      } catch (error) {
        return { data: null, error: toError(error) }
      }
    },
    async remove(paths: string[]) {
      try {
        await runTransaction(['files'], 'readwrite', (transaction) =>
          Promise.all(paths.map((path) => asPromise(transaction.objectStore('files').delete(keyOf(path)))))
        )
        for (const path of paths) {
          const url = imageUrls.get(keyOf(path))
          if (url) URL.revokeObjectURL(url)
          imageUrls.delete(keyOf(path))
        }
        return { data: paths, error: null }
      } catch (error) {
        return { data: null, error: toError(error) }
      }
    },
    async createSignedUrl(path: string) {
      const key = keyOf(path)
      try {
        if (!imageUrls.has(key)) {
          const file: unknown = await runTransaction(['files'], 'readonly', (transaction) =>
            asPromise(transaction.objectStore('files').get(key))
          )
          if (!(file instanceof Blob)) throw new Error('Photo not found on this device')
          if (!imageUrls.has(key)) imageUrls.set(key, URL.createObjectURL(file))
        }
        return { data: { signedUrl: imageUrls.get(key)! }, error: null }
      } catch (error) {
        return { data: null, error: toError(error) }
      }
    },
  }
}

export const localBackend = {
  auth: {
    getUser: async () => ({ data: { user: { id: LOCAL_USER_ID } }, error: null }),
  },
  from: (table: Table) => new LocalQuery(table),
  storage: { from: localBucket },
}
