import { backend } from './backend'

const previews = new Map<string, string>()

// Shows an image made on this device without downloading it back from the server.
export function rememberPreview(bucket: 'outfits' | 'item-crops', path: string, url: string) {
  previews.set(`${bucket}/${path}`, url)
}

export async function createSignedUrl(path: string, expiresSeconds = 3600, bucketHint?: 'outfits' | 'item-crops') {
  const bucket = bucketHint ?? 'outfits'
  const preview = previews.get(`${bucket}/${path}`)
  if (preview) return preview
  const { data, error } = await backend.storage
    .from(bucket)
    .createSignedUrl(path, expiresSeconds)
  if (error) throw error
  return data.signedUrl
}
