import { useCallback, useEffect, useReducer, useRef, useState } from 'react'

const DEFAULT_RATIO = 0.75

// Kept between mounts so that the layout does not jump when switching tabs.
const imageRatios = new Map<string, number>()

export function getPictureRatio(path: string) {
  return imageRatios.get(path) ?? DEFAULT_RATIO
}

/**
 * Measures a list of pictures for laying it out in rows: the width of the container and the shape of every picture.
 * The children of the container must be in the same order as the paths.
 */
export function usePictureMeasures(imagePaths: string[]) {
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
    imagePaths.forEach((imagePath, index) => {
      const image = elementRef.current?.children[index]?.querySelector('img')
      if (image?.complete) reportImage(imagePath, image)
    })
  })

  const ratios = imagePaths.map(getPictureRatio)
  return { containerRef, containerWidth, ratios, reportImage }
}
