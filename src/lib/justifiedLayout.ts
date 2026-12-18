export interface Size {
  width: number
  height: number
}

// How much taller than the target the last row may get in order to fill the full width.
const LAST_ROW_STRETCH = 1.35

/**
 * Splits images into rows that fill the container width without cropping.
 * Every row gets the height closest to `targetHeight` that its images allow.
 */
export function justifyRows(ratios: number[], containerWidth: number, targetHeight: number, gap: number): Size[] {
  const sizes: Size[] = []
  let row: number[] = []
  const fullWidthHeight = (items: number[]) =>
    (containerWidth - gap * (items.length - 1)) / items.reduce((sum, ratio) => sum + ratio, 0)
  const pushRow = (items: number[], height: number) => {
    // Round down so that the browser never wraps the last image of a full row.
    for (const ratio of items) sizes.push({ width: Math.floor(height * ratio * 100) / 100, height })
  }

  for (const ratio of ratios) {
    const next = [...row, ratio]
    const nextHeight = fullWidthHeight(next)
    if (nextHeight > targetHeight) {
      row = next
      continue
    }
    const currentHeight = row.length > 0 ? fullWidthHeight(row) : Infinity
    if (nextHeight > 0 && targetHeight / nextHeight <= currentHeight / targetHeight) {
      pushRow(next, nextHeight)
      row = []
    } else {
      pushRow(row, currentHeight)
      row = [ratio]
      if (fullWidthHeight(row) <= targetHeight) {
        pushRow(row, fullWidthHeight(row))
        row = []
      }
    }
  }
  if (row.length > 0) {
    const height = fullWidthHeight(row)
    pushRow(row, height <= targetHeight * LAST_ROW_STRETCH ? height : targetHeight)
  }
  return sizes
}
