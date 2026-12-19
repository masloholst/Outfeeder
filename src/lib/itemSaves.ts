// Items appear on screen at once and are saved in the background. Anything that changes an item
// on the server waits here first, so it never runs before the item exists there.
const activeSaves = new Map<string, Promise<void>>()

export function trackItemSave(itemId: string, save: Promise<void>) {
  activeSaves.set(itemId, save)
  void save.finally(() => activeSaves.delete(itemId))
}

export async function waitForItemSave(itemId: string) {
  await activeSaves.get(itemId)
}

export async function waitForAllItemSaves() {
  await Promise.all(activeSaves.values())
}

export function isItemSaving(itemId: string) {
  return activeSaves.has(itemId)
}
