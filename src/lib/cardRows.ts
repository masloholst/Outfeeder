import type { Size } from './justifiedLayout'

export interface Card {
  /** Width divided by height of the picture. */
  ratio: number
  /** The label never gets less room than this. */
  minWidth: number
}

// Pictures never grow more than this. A row that is still too short gets wider cards instead,
// and the last row simply stays left-aligned.
const MAX_STRETCH = 1.5
const WIDENED_ROW_COST = 0.3

/**
 * Splits cards into rows that end exactly at the right edge. The pictures of a row share one height,
 * chosen as close to `targetHeight` as possible, and are never cropped.
 * Returns the size of the picture area of every card; `frame` is the card's border and padding.
 */
export function justifyCards(cards: Card[], containerWidth: number, targetHeight: number, gap: number, frame: number): Size[] {
  const widthOf = (card: Card, height: number) =>
    Math.min(Math.max(card.ratio * height, card.minWidth), containerWidth - frame)
  const rowWidth = (row: Card[], height: number) =>
    row.reduce((sum, card) => sum + widthOf(card, height) + frame, gap * (row.length - 1))

  function fitRow(row: Card[]) {
    const maxHeight = targetHeight * MAX_STRETCH
    if (row.length === 1) {
      const height = (containerWidth - frame) / row[0].ratio
      return height <= maxHeight
        ? { height, cost: Math.log(height / targetHeight) ** 2, isFull: true }
        : { height: targetHeight, cost: 1 - rowWidth(row, targetHeight) / containerWidth / 2, isFull: false }
    }
    if (rowWidth(row, 1) > containerWidth) return null
    if (rowWidth(row, maxHeight) < containerWidth) {
      return { height: targetHeight, cost: 1 - rowWidth(row, targetHeight) / containerWidth / 2, isFull: false }
    }
    let low = 1
    let high = maxHeight
    for (let step = 0; step < 30; step++) {
      const middle = (low + high) / 2
      if (rowWidth(row, middle) > containerWidth) high = middle
      else low = middle
    }
    return { height: low, cost: Math.log(low / targetHeight) ** 2, isFull: true }
  }

  // best[i] describes the best way to lay out the first i cards.
  const best: { cost: number; start: number; height: number; isFull: boolean }[] =
    [{ cost: 0, start: 0, height: 0, isFull: true }]
  for (let end = 1; end <= cards.length; end++) {
    best[end] = { cost: Infinity, start: end - 1, height: targetHeight, isFull: false }
    for (let start = end - 1; start >= 0; start--) {
      const fit = fitRow(cards.slice(start, end))
      if (!fit) break
      const cost = best[start].cost + fit.cost + (fit.isFull || end === cards.length ? 0 : WIDENED_ROW_COST)
      if (cost < best[end].cost) best[end] = { cost, start, height: fit.height, isFull: fit.isFull }
    }
  }

  const sizes: Size[] = []
  for (let end = cards.length; end > 0; end = best[end].start) {
    const { start, height, isFull } = best[end]
    const row = cards.slice(start, end)
    const extraWidth = isFull || end === cards.length ? 0 : (containerWidth - rowWidth(row, height)) / row.length
    // Round down so that the browser never wraps the last card of a full row.
    sizes.unshift(...row.map((card) => ({
      width: Math.floor((widthOf(card, height) + extraWidth) * 100) / 100,
      height,
    })))
  }
  return sizes
}
