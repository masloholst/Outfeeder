import type { Size } from './justifiedLayout'

const PREFERRED_COUNT = 3
const MAX_COUNT = 6
const OTHER_COUNT_COST = 0.06
// A lone picture that would become taller than this keeps the usual height instead.
const MAX_STRETCH = 2

/**
 * Splits pictures into rows, preferably of three, that all end exactly at the right edge.
 * Pictures are never cropped: each row gets the height at which its pictures fill the width.
 */
export function fillRows(ratios: number[], containerWidth: number, gap: number): Size[] {
  // The height of a row of three usual portrait pictures.
  const targetHeight = (containerWidth - gap * (PREFERRED_COUNT - 1)) / (PREFERRED_COUNT * 0.75)
  const heightOf = (row: number[]) =>
    (containerWidth - gap * (row.length - 1)) / row.reduce((sum, ratio) => sum + ratio, 0)

  // best[i] describes the best way to lay out the first i pictures.
  const best: { cost: number; start: number }[] = [{ cost: 0, start: 0 }]
  for (let end = 1; end <= ratios.length; end++) {
    best[end] = { cost: Infinity, start: end - 1 }
    for (let start = end - 1; start >= Math.max(0, end - MAX_COUNT); start--) {
      const count = end - start
      const cost = best[start].cost
        + Math.log(heightOf(ratios.slice(start, end)) / targetHeight) ** 2
        + Math.abs(count - PREFERRED_COUNT) * OTHER_COUNT_COST
      if (cost < best[end].cost) best[end] = { cost, start }
    }
  }

  const sizes: Size[] = []
  for (let end = ratios.length; end > 0; end = best[end].start) {
    const row = ratios.slice(best[end].start, end)
    const fullHeight = heightOf(row)
    const height = row.length === 1 && fullHeight > targetHeight * MAX_STRETCH ? targetHeight * 1.3 : fullHeight
    // Round down so that the browser never wraps the last picture of a row.
    sizes.unshift(...row.map((ratio) => ({ width: Math.floor(height * ratio * 100) / 100, height })))
  }
  return sizes
}
