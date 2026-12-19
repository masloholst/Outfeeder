import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { justifyCards } from '../lib/cardRows'

const GAP = 12
// Padding and border on both sides of a card.
const FRAME = 22
const TARGET_HEIGHT = 192
const DEFAULT_RATIO = 0.75
// Icon, the space after it and the side padding of the label.
const LABEL_EXTRAS = 48 + 8 + 8

// Kept between mounts so that the layout does not jump when switching tabs.
const imageRatios = new Map<string, number>()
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
  const [containerWidth, setContainerWidth] = useState(0)
  const [, ratiosChanged] = useReducer((version: number) => version + 1, 0)

  const elementRef = useRef<HTMLDivElement | null>(null)

  const containerRef = useCallback((element: HTMLDivElement | null) => {
    elementRef.current = element
    if (!element) return
    let width = 0
    let previousWidth = 0
    let changedAt = 0
    const measure = () => {
      // The exact width, rounded down: a rounded-up one would push the last card to the next row.
      const next = Math.floor(element.getBoundingClientRect().width)
      if (next === width) return
      // A new layout can toggle the page's scrollbar, which changes the width back and forth.
      // Stay with the narrower layout then.
      if (next === previousWidth && next > width && performance.now() - changedAt < 300) return
      previousWidth = width
      width = next
      changedAt = performance.now()
      setContainerWidth(next)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  function reportImage(path: string, image: HTMLImageElement) {
    if (!image.naturalWidth || !image.naturalHeight) return
    const ratio = image.naturalWidth / image.naturalHeight
    if (imageRatios.get(path) === ratio) return
    imageRatios.set(path, ratio)
    ratiosChanged()
  }

  // Pictures that finished loading earlier don't report their size again, so read it from them.
  useEffect(() => {
    cards.forEach(({ imagePath }, index) => {
      const image = elementRef.current?.children[index]?.querySelector('img')
      if (image?.complete) reportImage(imagePath, image)
    })
  })

  const sizes = containerWidth > 0
    ? justifyCards(
        cards.map(({ imagePath, label }) => ({
          ratio: imageRatios.get(imagePath) ?? DEFAULT_RATIO,
          minWidth: getLabelWidth(label),
        })),
        containerWidth, TARGET_HEIGHT, GAP, FRAME,
      )
    : []
  return { containerRef, sizes, reportImage }
}
