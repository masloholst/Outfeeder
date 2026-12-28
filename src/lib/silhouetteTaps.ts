import { backend, currentUserId, isAccount } from './backend'
import type { ShapeTap } from './visualExtras'

/** Where the painter tapped on each Visual picture's figure, so its silhouette follows that figure. */
type Taps = Record<string, ShapeTap>

const key = () => `outfeeder:silhouette-taps:${currentUserId}`

function parse(value: unknown): Taps {
  const taps: Taps = {}
  if (!value || typeof value !== 'object') return taps
  for (const [id, tap] of Object.entries(value)) {
    const { x, y } = (tap ?? {}) as Partial<ShapeTap>
    if (typeof x === 'number' && typeof y === 'number' && x >= 0 && x <= 1 && y >= 0 && y <= 1) taps[id] = { x, y }
  }
  return taps
}

function readTaps(): Taps {
  try {
    return parse(JSON.parse(localStorage.getItem(key()) ?? '{}'))
  } catch {
    return {}
  }
}

export const tapOf = (pictureId: string): ShapeTap | null => readTaps()[pictureId] ?? null

function writeTaps(taps: Taps) {
  localStorage.setItem(key(), JSON.stringify(taps))
  if (isAccount()) {
    void backend.auth.updateUser({ data: { silhouette_taps: taps } }).then(({ error }) => {
      if (error) console.error('Could not save the silhouette taps in the account', error)
    })
  }
}

/** Saves on this device and, with an account, in the account; null goes back to finding the figure alone. */
export function saveTap(pictureId: string, tap: ShapeTap | null) {
  const taps = readTaps()
  if (tap) taps[pictureId] = { x: Math.round(tap.x * 1000) / 1000, y: Math.round(tap.y * 1000) / 1000 }
  else delete taps[pictureId]
  writeTaps(taps)
}

/** The taps of the account joined with those of this device. */
export async function loadTaps() {
  const here = readTaps()
  if (!isAccount()) return
  const { data, error } = await backend.auth.getUser()
  if (error || !data.user) return
  const saved = parse(data.user.user_metadata?.silhouette_taps)
  const joined = { ...saved, ...here }
  if (JSON.stringify(joined) !== JSON.stringify(saved)) writeTaps(joined)
  else localStorage.setItem(key(), JSON.stringify(joined))
}
