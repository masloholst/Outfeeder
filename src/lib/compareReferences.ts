import { backend, currentUserId, isAccount } from './backend'

/** The pictures the painter starred in Compare: the feeling the sketches of their category are measured against. */
const key = () => `outfeeder:compare-references:${currentUserId}`

const parse = (value: unknown): string[] => (Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [])

export function readReferences(): string[] {
  try {
    return parse(JSON.parse(localStorage.getItem(key()) ?? '[]'))
  } catch {
    return []
  }
}

/** Saves on this device and, with an account, in the account, so every device has the same stars. */
export function writeReferences(ids: string[]) {
  localStorage.setItem(key(), JSON.stringify(ids))
  if (isAccount()) {
    void backend.auth.updateUser({ data: { compare_references: ids } }).then(({ error }) => {
      if (error) console.error('Could not save the references in the account', error)
    })
  }
}

/** The stars of the account joined with those of this device. */
export async function loadReferences(): Promise<string[]> {
  const here = readReferences()
  if (!isAccount()) return here
  const { data, error } = await backend.auth.getUser()
  if (error || !data.user) return here
  const saved = parse(data.user.user_metadata?.compare_references)
  const joined = [...saved, ...here.filter((id) => !saved.includes(id))]
  if (joined.length !== saved.length) writeReferences(joined)
  else localStorage.setItem(key(), JSON.stringify(joined))
  return joined
}
