import { backend } from './backend'
import { LOCAL_USER_ID } from './localBackend'
import { makeThumbnail } from './thumbnails'

export type PictureBucket = 'outfits' | 'item-crops'

// Account pictures are downloaded once and then kept in the browser. A picture never changes
// under the same path, so a saved copy is always up to date.
const CACHE_NAME = 'outfeeder-pictures'
const LINK_LIFETIME_SECONDS = 3600
const MAX_DOWNLOADS = 6
const openPictures = new Map<string, Promise<string>>()
const openThumbnails = new Map<string, Promise<string>>()
// Changes when the account signs out, so that unfinished work doesn't save its pictures again.
let session = 0

const keyOf = (bucket: PictureBucket, path: string) => `${bucket}/${path}`
const cacheUrlOf = (key: string) => new URL(`/pictures/${key}`, window.location.origin).href
const thumbnailKeyOf = (key: string) => `small/${key}`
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

const linkRequests = new Map<PictureBucket, { paths: Set<string>; links: Promise<Map<string, string>> }>()

// Pictures that open together get their links in one request instead of one request each.
async function createSharedSignedUrl(bucket: PictureBucket, path: string) {
  let request = linkRequests.get(bucket)
  if (!request) {
    const paths = new Set<string>()
    const links = new Promise((resolve) => window.setTimeout(resolve, 10)).then(async () => {
      linkRequests.delete(bucket)
      const { data, error } = await backend.storage.from(bucket).createSignedUrls([...paths], LINK_LIFETIME_SECONDS)
      if (error) throw error
      return new Map(data.flatMap((entry) => entry.path && entry.signedUrl ? [[entry.path, entry.signedUrl] as const] : []))
    })
    request = { paths, links }
    linkRequests.set(bucket, request)
  }
  request.paths.add(path)
  const link = (await request.links).get(path)
  if (!link) throw new Error('The picture was not found')
  return link
}

// A few downloads at a time, in the order of the gallery: the pictures at the top appear first.
const waitingDownloads: { key: string; start: () => void }[] = []
let activeDownloads = 0

function startNextDownload() {
  if (activeDownloads < MAX_DOWNLOADS) waitingDownloads.shift()?.start()
}

async function download(key: string, url: string) {
  await new Promise<void>((resolve) => {
    waitingDownloads.push({ key, start: () => { activeDownloads++; resolve() } })
    startNextDownload()
  })
  try {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`Could not download the picture (${response.status})`)
    return await response.blob()
  } finally {
    activeDownloads--
    startNextDownload()
  }
}

function skipDownloadQueue(key: string) {
  const index = waitingDownloads.findIndex((entry) => entry.key === key)
  if (index >= 0) waitingDownloads.splice(index, 1)[0].start()
}

async function openSavedPicture(key: string) {
  const saved = await withPictureCache(async (cache) => (await cache.match(cacheUrlOf(key)))?.blob())
  return saved && URL.createObjectURL(saved)
}

async function openAccountPicture(bucket: PictureBucket, path: string) {
  const key = keyOf(bucket, path)
  const saved = await openSavedPicture(key)
  if (saved) return saved
  const startedIn = session
  const blob = await download(key, await createSharedSignedUrl(bucket, path))
  if (startedIn === session) void savePicture(key, blob)
  return URL.createObjectURL(blob)
}

function openPicture(bucket: PictureBucket, path: string): Promise<string> {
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

/** The full picture. Goes ahead of the gallery pictures that are still waiting to download. */
export function getPictureUrl(bucket: PictureBucket, path: string) {
  skipDownloadQueue(keyOf(bucket, path))
  return openPicture(bucket, path)
}

/**
 * A light copy for galleries. The first time it is the full picture,
 * while the light copy is made in the background for later.
 */
export function getThumbnailUrl(bucket: PictureBucket, path: string): Promise<string> {
  const key = keyOf(bucket, path)
  const open = openThumbnails.get(key)
  if (open) return open
  const opening = openSavedPicture(thumbnailKeyOf(key)).then(async (saved) => {
    if (saved) return saved
    const url = await openPicture(bucket, path)
    void saveThumbnail(key, url)
    return url
  })
  openThumbnails.set(key, opening)
  opening.catch(() => openThumbnails.delete(key))
  return opening
}

async function saveThumbnail(key: string, url: string) {
  const startedIn = session
  try {
    const blob = await makeThumbnail(url)
    if (startedIn !== session) return
    openThumbnails.set(key, Promise.resolve(URL.createObjectURL(blob)))
    await savePicture(thumbnailKeyOf(key), blob)
  } catch (error) {
    // The gallery keeps showing the full picture.
    console.warn('Could not make a light copy of the picture', error)
  }
}

/** Shows a picture made on this device at once, even while it is still being saved. */
export function rememberPicture(bucket: PictureBucket, path: string, picture: Blob | Promise<Blob>) {
  const key = keyOf(bucket, path)
  const opening = Promise.resolve(picture).then((blob) => {
    if (!isOnDevice(path)) void savePicture(key, blob)
    return URL.createObjectURL(blob)
  })
  openPictures.set(key, opening)
  opening.catch(() => openPictures.delete(key))
}

/** Frees the space taken by pictures that were deleted, here or on another device. */
export function forgetOtherPictures(userId: string, current: { bucket: PictureBucket; path: string }[]) {
  const keep = new Set(current.flatMap(({ bucket, path }) => {
    const key = keyOf(bucket, path)
    return [cacheUrlOf(key), cacheUrlOf(thumbnailKeyOf(key))]
  }))
  return withPictureCache(async (cache) => {
    for (const request of await cache.keys()) {
      // Visual pictures are not in these lists: they are kept, so Visual and Compare open at once.
      if (request.url.includes(`/${userId}/`) && !request.url.includes(`/${userId}/visual-`) && !keep.has(request.url)) await cache.delete(request)
    }
  })
}

/** Removes the account's pictures from this browser after signing out. */
export async function forgetAllPictures() {
  session++
  openPictures.clear()
  openThumbnails.clear()
  if ('caches' in window) await caches.delete(CACHE_NAME).catch(() => false)
}
