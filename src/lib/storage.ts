import { backend } from './backend'

export async function createSignedUrl(path: string, expiresSeconds = 3600, bucketHint?: 'outfits' | 'item-crops') {
  const bucket = bucketHint ?? 'outfits'
  const normalized = path
  const { data, error } = await backend.storage
    .from(bucket)
    .createSignedUrl(normalized, expiresSeconds)
  if (error) throw error
  return data.signedUrl
}
