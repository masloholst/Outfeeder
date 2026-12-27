/**
 * Two studios in one app: Outfits (Inspo, In progress, Outfits, Items and their projects) and
 * Visual (breaking pictures down). Each keeps its own pictures, so nothing is stored twice.
 * The choice is kept on the device.
 */
export type Studio = 'outfits' | 'visual'

const STUDIO_KEY = 'outfeeder:studio'

// Read once when the page opens: the address changes later, and the studio must not.
const opened: Studio = new URLSearchParams(window.location.search).get('view') === 'visual' || localStorage.getItem(STUDIO_KEY) === 'visual'
  ? 'visual'
  : 'outfits'

export function getStudio(): Studio {
  return opened
}

export function openStudio(studio: Studio) {
  if (studio === 'visual') localStorage.setItem(STUDIO_KEY, 'visual')
  else localStorage.removeItem(STUDIO_KEY)
  // A fresh start loads only what the studio needs.
  window.location.assign(window.location.pathname)
}
