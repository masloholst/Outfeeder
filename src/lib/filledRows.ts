import type { Size } from './justifiedLayout'

const PREFERRED_COUNT = 3
const MAX_COUNT = 6
const OTHER_COUNT_COST = 0.06
// A lone picture that would become taller than this keeps the usual height instead.
const MAX_STRETCH = 2
const LONE_STRETCH = 1.3

// The height of a row of three usual portrait pictures.
function getBaseHeight(containerWidth: number, gap: number) {
  return (containerWidth - gap * (PREFERRED_COUNT - 1)) / (PREFERRED_COUNT * 0.75)
}

/** The scale at which every picture is as wide as the container. */
export function getMaxFillScale(ratios: number[], containerWidth: number, gap: number) {
  return Math.max(1, containerWidth / Math.min(...ratios, 1) / getBaseHeight(containerWidth, gap))
}

/**
 * Splits pictures into rows, preferably of three, that all end exactly at the right edge.
 * Pictures are never cropped: each row gets the height at which its pictures fill the width.
 * A bigger `scale` puts fewer pictures in a row, down to one.
 */
export function fillRows(ratios: number[], containerWidth: number, gap: number, scale = 1): Size[] {
  const targetHeight = getBaseHeight(containerWidth, gap) * scale
  const preferredCount = Math.max(1, PREFERRED_COUNT / scale)
  const heightOf = (row: number[]) =>
    (containerWidth - gap * (row.length - 1)) / row.reduce((sum, ratio) => sum + ratio, 0)

  // best[i] describes the best way to lay out the first i pictures.
  const best: { cost: number; start: number }[] = [{ cost: 0, start: 0 }]
  for (let end = 1; end <= ratios.length; end++) {
    best[end] = { cost: Infinity, start: end - 1 }
    for (let start = end - 1; start >= Math.max(0, end - MAX_COUNT); start--) {
      const row = ratios.slice(start, end)
      const isAlone = row.length === 1
      // A picture that fills the width without reaching the wanted height can't share its row.
      const isWide = row.some((ratio) => containerWidth / ratio <= targetHeight * 1.001)
      if (isWide && !isAlone) continue
      const cost = best[start].cost + (isWide
        ? 0
        : Math.log(heightOf(row) / targetHeight) ** 2 + Math.abs(row.length - preferredCount) * OTHER_COUNT_COST)
      if (cost < best[end].cost) best[end] = { cost, start }
    }
  }

  const sizes: Size[] = []
  for (let end = ratios.length; end > 0; end = best[end].start) {
    const row = ratios.slice(best[end].start, end)
    const fullHeight = heightOf(row)
    const height = row.length === 1 && fullHeight > targetHeight * MAX_STRETCH
      ? Math.min(fullHeight, targetHeight * LONE_STRETCH)
      : fullHeight
    // Round down so that the browser never wraps the last picture of a row.
    sizes.unshift(...row.map((ratio) => ({ width: Math.floor(height * ratio * 100) / 100, height })))
  }
  return sizes
}
