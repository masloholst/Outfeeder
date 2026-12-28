/**
 * Visual used to be a studio of its own, chosen in the settings. It is now part of the one app,
 * next to Inspo and Outfits. A device that still has the old choice opens on Visual once.
 */
export type Studio = 'outfits' | 'visual'

const STUDIO_KEY = 'outfeeder:studio'

const openedOnVisual = new URLSearchParams(window.location.search).get('view') === 'visual' || localStorage.getItem(STUDIO_KEY) === 'visual'
localStorage.removeItem(STUDIO_KEY)

/** Whether the page was opened on Visual, by the old setting or the address. */
export function openedOnVisualStudio() {
  return openedOnVisual
}

/** There is one app now: projects are those of outfits. */
export function getStudio(): Studio {
  return 'outfits'
}
