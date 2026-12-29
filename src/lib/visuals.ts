import { backend, currentUserId, inMainProject, isAccount, workKey } from './backend'
import { getLocalProjectId } from './projects'
import { loadCategories, writeCategories } from './visualCategories'

// Pictures kept in the Visual section, apart from Inspo. Their files sit in the outfits bucket.
// On an account they all belong to the main project, whichever project is open for outfits.
export interface Visual {
  id: string
  image_path: string
  created_at: string
}

export class VisualsUnavailableError extends Error {
  constructor() {
    super('Saving pictures in Visual isn’t set up for your account yet. The picture is shown, but not saved.')
  }
}

// On the device the list lives in localStorage, one list per project. The pictures themselves are
// saved with the other photos, so they are also in the backup.
const localKey = (key: string) => `outfeeder:visuals:${key}`

function isVisual(entry: unknown): entry is Visual {
  const value = entry as Visual | null
  return typeof value?.id === 'string' && typeof value.image_path === 'string' && typeof value.created_at === 'string'
}

export function readLocalVisuals(key = workKey()): Visual[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(localKey(key)) ?? '[]')
    return Array.isArray(list) ? list.filter(isVisual) : []
  } catch {
    return []
  }
}

export function writeLocalVisuals(list: Visual[], key = workKey()) {
  localStorage.setItem(localKey(key), JSON.stringify(list))
}

/** The key of the device project that is open, for the backup. */
export function localVisualsKey() {
  const projectId = getLocalProjectId()
  return projectId ? `local:${projectId}` : 'local'
}

const newestFirst = (a: Visual, b: Visual) => b.created_at.localeCompare(a.created_at)

export async function listVisuals(): Promise<Visual[]> {
  if (!isAccount()) return readLocalVisuals().sort(newestFirst)
  await takeInbox()
  const { data, error } = await inMainProject(backend.from('visuals').select('*').eq('user_id', currentUserId))
    .order('created_at', { ascending: false })
  // An account whose database has no place for them yet simply has none.
  if (error) return []
  return (data as Visual[]) ?? []
}

/** Pictures sent from elsewhere (PesaDrama, ComfyUI) wait in the inbox; move them into Visual.
 * Only one move runs at a time: two at once each added the same pictures. */
let taking: Promise<void> | null = null
function takeInbox() {
  taking ??= moveInbox().finally(() => { taking = null })
  return taking
}

async function moveInbox() {
  const { data, error } = await backend.from('visual_inbox').select('id, name, mime, data, category').eq('user_id', currentUserId).order('id')
  if (error || !data) return
  for (const row of data as { id: number; name: string; mime: string; data: string; category?: string }[]) {
    try {
      const bytes = Uint8Array.from(atob(row.data), (char) => char.charCodeAt(0))
      const extension = row.mime === 'image/png' ? 'png' : row.mime === 'image/webp' ? 'webp' : 'jpg'
      const visual = await addVisual(new Blob([bytes], { type: row.mime }), `${row.name || 'picture'}.${extension}`)
      // The sender says its category (PesaDrama: the theme); the picture goes into it, made if new.
      const category = row.category?.trim()
      if (category) {
        const categories = await loadCategories()
        writeCategories({ names: categories.names.includes(category) ? categories.names : [...categories.names, category], of: { ...categories.of, [visual.id]: category } })
      }
      await backend.from('visual_inbox').delete().eq('id', row.id)
    } catch {
      // It stays in the inbox and is tried again next time.
    }
  }
}

// A masterpiece is a Visual picture like the others; its file name says what it is, and each new
// version of it gets a new file, so no device keeps showing an old copy.
const masterpiecePath = (id: string) => `${currentUserId}/visual-${id}-masterpiece-${Date.now()}.png`
export const isMasterpiece = (visual: Visual) => visual.image_path.includes('-masterpiece-')

export function addMasterpiece(file: Blob): Promise<Visual> {
  return addVisual(file, 'masterpiece.png', masterpiecePath)
}

/** Saves a new version of a masterpiece in place of the old one. */
export async function replaceMasterpiece(visual: Visual, file: Blob): Promise<Visual> {
  const next = { ...visual, image_path: masterpiecePath(visual.id) }
  const upload = await backend.storage.from('outfits').upload(next.image_path, file, { contentType: file.type, upsert: false })
  if (upload.error) throw upload.error
  if (isAccount()) {
    const { error } = await backend.from('visuals').update({ image_path: next.image_path }).eq('id', visual.id)
    if (error) {
      await backend.storage.from('outfits').remove([next.image_path])
      throw error
    }
  } else {
    writeLocalVisuals(readLocalVisuals().map((entry) => (entry.id === visual.id ? next : entry)))
  }
  // The old version only takes space, so its removal may fail quietly.
  await backend.storage.from('outfits').remove([visual.image_path])
  return next
}

export async function addVisual(file: Blob, name: string, pathOf?: (id: string) => string): Promise<Visual> {
  const id = crypto.randomUUID()
  const extension = name.split('.').pop()?.toLowerCase() || 'jpg'
  const visual = { id, image_path: pathOf ? pathOf(id) : `${currentUserId}/visual-${id}.${extension}`, created_at: new Date().toISOString() }
  if (isAccount()) {
    // The row first: if the account can't keep Visual pictures, no file is left behind.
    const { error } = await backend.from('visuals').insert({ ...visual, user_id: currentUserId })
    if (error) {
      if (/visuals|schema cache|does not exist/i.test(error.message)) throw new VisualsUnavailableError()
      throw error
    }
    const upload = await backend.storage.from('outfits').upload(visual.image_path, file, { contentType: file.type, upsert: false })
    if (upload.error) {
      await backend.from('visuals').delete().eq('id', id)
      throw upload.error
    }
    return visual
  }
  const upload = await backend.storage.from('outfits').upload(visual.image_path, file, { contentType: file.type, upsert: false })
  if (upload.error) throw upload.error
  writeLocalVisuals([visual, ...readLocalVisuals()])
  return visual
}

/** Only files added to Visual itself are deleted with it: an Inspo picture stays in Inspo. */
const ownsFile = (visual: Visual) => /\/visual-[^/]+$/.test(visual.image_path)

export async function deleteVisual(visual: Visual) {
  if (isAccount()) {
    const { error } = await backend.from('visuals').delete().eq('id', visual.id)
    if (error) throw error
  } else {
    writeLocalVisuals(readLocalVisuals().filter((entry) => entry.id !== visual.id))
  }
  // A file left behind only takes space, so its removal may fail quietly.
  if (ownsFile(visual)) await backend.storage.from('outfits').remove([visual.image_path])
}
