import { backend, currentUserId, isAccount } from './backend'

// A masterpiece used to be kept as a file of its own for each category. It is a Visual picture now;
// one kept the old way is read once and then removed.

const pathOf = (category: string) => {
  const name = [...new TextEncoder().encode(category || 'none')].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${currentUserId}/masterpiece-${name}.png`
}

export async function loadOldMasterpiece(category: string): Promise<Blob | null> {
  if (!isAccount()) return null
  const { data, error } = await backend.storage.from('outfits').download(pathOf(category), {}, { cache: 'no-store' })
  return error ? null : data
}

export async function removeOldMasterpiece(category: string) {
  if (!isAccount()) return
  await backend.storage.from('outfits').remove([pathOf(category)])
}
