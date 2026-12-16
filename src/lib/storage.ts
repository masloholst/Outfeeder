import { supabase } from './supabase'

export async function createSignedUrl(path: string, expiresSeconds = 3600, bucketHint?: 'outfits' | 'item-crops') {
  if (path.startsWith('blob:') || path.startsWith('data:')) return path
  if (!supabase) return null
  const bucket = bucketHint ?? 'outfits'
  const normalized = path
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(normalized, expiresSeconds)
  if (error) throw error
  return data.signedUrl
}
