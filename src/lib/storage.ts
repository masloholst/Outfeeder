import { backend } from './backend'

const previews = new Map<string, string>()
// Reusing a link lets the browser show the picture from its cache instead of downloading it again.
const signedUrls = new Map<string, { url: string; expiresAt: number }>()

// Shows an image made on this device without downloading it back from the server.
export function rememberPreview(bucket: 'outfits' | 'item-crops', path: string, url: string) {
  previews.set(`${bucket}/${path}`, url)
}

export async function createSignedUrl(path: string, expiresSeconds = 3600, bucketHint?: 'outfits' | 'item-crops') {
  const bucket = bucketHint ?? 'outfits'
  const preview = previews.get(`${bucket}/${path}`)
  if (preview) return preview
  const known = signedUrls.get(`${bucket}/${path}`)
  if (known && known.expiresAt > Date.now()) return known.url
  const { data, error } = await backend.storage
    .from(bucket)
    .createSignedUrl(path, expiresSeconds)
  if (error) throw error
  // Links to pictures on this device are kept by the local backend itself.
  if (!data.signedUrl.startsWith('blob:')) {
    signedUrls.set(`${bucket}/${path}`, { url: data.signedUrl, expiresAt: Date.now() + expiresSeconds * 500 })
  }
  return data.signedUrl
}
