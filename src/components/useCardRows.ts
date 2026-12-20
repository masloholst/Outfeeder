import { justifyCards } from '../lib/cardRows'
import { usePictureMeasures } from './usePictureMeasures'

const GAP = 12
// Padding and border on both sides of a card.
const FRAME = 22
const TARGET_HEIGHT = 192
// Icon, the space after it and the side padding of the label.
const LABEL_EXTRAS = 48 + 8 + 8

const labelWidths = new Map<string, number>()
let context: CanvasRenderingContext2D | null = null

function getLabelWidth(label: string) {
  let width = labelWidths.get(label)
  if (width === undefined) {
    context ??= document.createElement('canvas').getContext('2d')
    if (!context) return LABEL_EXTRAS + label.length * 12
    context.font = `20px ${getComputedStyle(document.body).fontFamily}`
    width = Math.ceil(context.measureText(label).width) + 1 + LABEL_EXTRAS
    labelWidths.set(label, width)
  }
  return width
}

/** Lays out picture cards with labels in rows that all end at the right edge. */
export function useCardRows(cards: { imagePath: string; label: string }[]) {
  const { containerRef, containerWidth, ratios, reportImage } = usePictureMeasures(cards.map((card) => card.imagePath))
  const sizes = containerWidth > 0
    ? justifyCards(
        cards.map(({ label }, index) => ({
          ratio: ratios[index],
          minWidth: getLabelWidth(label),
        })),
        containerWidth, TARGET_HEIGHT, GAP, FRAME,
      )
    : []
  return { containerRef, sizes, reportImage }
}
