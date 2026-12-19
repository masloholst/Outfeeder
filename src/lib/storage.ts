import { backend } from './backend'
import { LOCAL_USER_ID } from './localBackend'

export type PictureBucket = 'outfits' | 'item-crops'

// Account pictures are downloaded once and then kept in the browser. A picture never changes
// under the same path, so a saved copy is always up to date.
const CACHE_NAME = 'outfeeder-pictures'
const LINK_LIFETIME_SECONDS = 3600
const openPictures = new Map<string, Promise<string>>()

const keyOf = (bucket: PictureBucket, path: string) => `${bucket}/${path}`
const cacheUrlOf = (key: string) => new URL(`/pictures/${key}`, window.location.origin).href
const isOnDevice = (path: string) => path.startsWith(`${LOCAL_USER_ID}/`)

// The saved copy only makes things faster, so a full or blocked storage is not an error.
async function withPictureCache<T>(action: (cache: Cache) => Promise<T>): Promise<T | undefined> {
  if (!('caches' in window)) return undefined
  try {
    return await action(await caches.open(CACHE_NAME))
  } catch (error) {
    console.warn('Picture cache is unavailable', error)
    return undefined
  }
}

function savePicture(key: string, blob: Blob) {
  return withPictureCache((cache) => cache.put(cacheUrlOf(key), new Response(blob, {
    headers: { 'Content-Type': blob.type },
  })))
}

async function createSignedUrl(bucket: PictureBucket, path: string) {
  const { data, error } = await backend.storage.from(bucket).createSignedUrl(path, LINK_LIFETIME_SECONDS)
  if (error) throw error
  return data.signedUrl
}

async function openAccountPicture(bucket: PictureBucket, path: string) {
  const key = keyOf(bucket, path)
  const saved = await withPictureCache(async (cache) => (await cache.match(cacheUrlOf(key)))?.blob())
  if (saved) return URL.createObjectURL(saved)
  const response = await fetch(await createSignedUrl(bucket, path))
  if (!response.ok) throw new Error(`Could not download the picture (${response.status})`)
  const blob = await response.blob()
  void savePicture(key, blob)
  return URL.createObjectURL(blob)
}

export function getPictureUrl(bucket: PictureBucket, path: string): Promise<string> {
  const key = keyOf(bucket, path)
  const open = openPictures.get(key)
  if (open) return open
  // The device backend reads pictures from its own database and keeps their links itself.
  if (isOnDevice(path)) return createSignedUrl(bucket, path)
  const opening = openAccountPicture(bucket, path)
  openPictures.set(key, opening)
  opening.catch(() => openPictures.delete(key))
  return opening
}

/** Shows a picture made on this device at once, even while it is still being saved. */
export function rememberPicture(bucket: PictureBucket, path: string, blob: Blob) {
  const key = keyOf(bucket, path)
  openPictures.set(key, Promise.resolve(URL.createObjectURL(blob)))
  if (!isOnDevice(path)) void savePicture(key, blob)
}

/** Frees the space taken by pictures that were deleted, here or on another device. */
export function forgetOtherPictures(current: { bucket: PictureBucket; path: string }[]) {
  const keep = new Set(current.map(({ bucket, path }) => cacheUrlOf(keyOf(bucket, path))))
  return withPictureCache(async (cache) => {
    for (const request of await cache.keys()) {
      if (!keep.has(request.url)) await cache.delete(request)
    }
  })
}

/** Removes the account's pictures from this browser after signing out. */
export async function forgetAllPictures() {
  openPictures.clear()
  if ('caches' in window) await caches.delete(CACHE_NAME).catch(() => false)
}
