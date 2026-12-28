import { backend, currentUserId, isAccount } from './backend'

/** The painter's own groups for Visual pictures, such as Examples or Sketches, and which picture is in which. */
export interface VisualCategories {
  names: string[]
  of: Record<string, string>
}

const key = () => `outfeeder:visual-categories:${currentUserId}`

function parse(value: unknown): VisualCategories {
  const raw = (value && typeof value === 'object' ? value : {}) as Partial<VisualCategories>
  const names = Array.isArray(raw.names) ? raw.names.filter((name): name is string => typeof name === 'string' && name.trim() !== '') : []
  const of: Record<string, string> = {}
  if (raw.of && typeof raw.of === 'object') {
    for (const [id, name] of Object.entries(raw.of)) if (typeof name === 'string' && names.includes(name)) of[id] = name
  }
  return { names, of }
}

export function readCategories(): VisualCategories {
  try {
    return parse(JSON.parse(localStorage.getItem(key()) ?? '{}'))
  } catch {
    return { names: [], of: {} }
  }
}

/** Saves on this device and, with an account, in the account, so every device has the same groups. */
export function writeCategories(categories: VisualCategories) {
  localStorage.setItem(key(), JSON.stringify(categories))
  if (isAccount()) {
    void backend.auth.updateUser({ data: { visual_categories: categories } }).then(({ error }) => {
      if (error) console.error('Could not save the Visual categories in the account', error)
    })
  }
}

/** The groups of the account joined with those of this device. */
export async function loadCategories(): Promise<VisualCategories> {
  const here = readCategories()
  if (!isAccount()) return here
  const { data, error } = await backend.auth.getUser()
  if (error || !data.user) return here
  const saved = parse(data.user.user_metadata?.visual_categories)
  const joined: VisualCategories = {
    names: [...saved.names, ...here.names.filter((name) => !saved.names.includes(name))],
    of: { ...saved.of, ...here.of },
  }
  const changed = JSON.stringify(joined) !== JSON.stringify(saved)
  if (changed) writeCategories(joined)
  else localStorage.setItem(key(), JSON.stringify(joined))
  return joined
}
