// The order of the Compare rows, also used by the Visual gallery.
export const ORDER_KEY = 'outfeeder:compare-order'

export function readOrder(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(ORDER_KEY) ?? '[]')
    return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

/** The pictures in the order of Compare: each category in its own part, in the order of the category
 * list, those with none last; inside a part, rows moved by hand keep their place and new pictures come first. */
export function orderedSections<T extends { id: string }>(items: T[], groups?: { names: string[]; of: Record<string, string> }, order = readOrder()) {
  const rank = (id: string) => order.indexOf(id)
  const sorted = [...items].sort((a, b) => rank(a.id) - rank(b.id))
  return groups
    ? [...groups.names, ''].map((name) => ({ name: name as string | null, items: sorted.filter((item) => (groups.of[item.id] ?? '') === name) })).filter((section) => section.items.length > 0)
    : [{ name: null as string | null, items: sorted }]
}
