import { backend, currentUserId, isAccount } from './backend'
import type { ShapeTap } from './visualExtras'

/** Where the painter tapped on each Visual picture's figure, so its silhouette follows that figure. */
type Taps = Record<string, ShapeTap[]>

const key = () => `outfeeder:silhouette-taps:${currentUserId}`

function parse(value: unknown): Taps {
  const taps: Taps = {}
  if (!value || typeof value !== 'object') return taps
  for (const [id, saved] of Object.entries(value)) {
    // One tap was kept as a single point before.
    const list = (Array.isArray(saved) ? saved : [saved]).flatMap((tap) => {
      const { x, y } = (tap ?? {}) as Partial<ShapeTap>
      return typeof x === 'number' && typeof y === 'number' && x >= 0 && x <= 1 && y >= 0 && y <= 1 ? [{ x, y }] : []
    })
    if (list.length) taps[id] = list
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

export const tapsOf = (pictureId: string): ShapeTap[] => readTaps()[pictureId] ?? []

function writeTaps(taps: Taps) {
  localStorage.setItem(key(), JSON.stringify(taps))
  if (isAccount()) {
    void backend.auth.updateUser({ data: { silhouette_taps: taps } }).then(({ error }) => {
      if (error) console.error('Could not save the silhouette taps in the account', error)
    })
  }
}

/** Saves on this device and, with an account, in the account; none goes back to finding the figure alone. */
export function saveTaps(pictureId: string, list: ShapeTap[]) {
  const taps = readTaps()
  if (list.length) taps[pictureId] = list.map((tap) => ({ x: Math.round(tap.x * 1000) / 1000, y: Math.round(tap.y * 1000) / 1000 }))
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
