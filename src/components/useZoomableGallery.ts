import { useLayoutEffect, useReducer, useRef, useState } from 'react'
import { justifyRows } from '../lib/justifiedLayout'
import { usePinchZoom } from './usePinchZoom'

const GAP = 5
const DEFAULT_RATIO = 0.6

// Kept between mounts so that the layout does not jump when switching tabs.
const imageRatios = new Map<string, number>()

function getBaseHeight() {
  if (window.innerWidth >= 1280) return 208
  return window.innerWidth >= 640 ? 192 : 176
}

/**
 * Justified image rows with pinch zoom: from the default row height up to one image per row.
 * Every image element inside the container must have a `data-gallery-id` attribute.
 */
export function useZoomableGallery(imagePaths: string[]) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [container, setContainer] = useState({ width: 0, baseHeight: 176 })
  const [, ratiosChanged] = useReducer((version: number) => version + 1, 0)

  const ratios = imagePaths.map((path) => imageRatios.get(path) ?? DEFAULT_RATIO)
  const singleColumnHeight = container.width / Math.min(...ratios, 1)
  const maxScale = Math.max(1, singleColumnHeight / container.baseHeight)
  const scale = usePinchZoom(containerRef, () => maxScale)
  const currentScale = Math.min(scale, maxScale)
  const sizes = container.width > 0
    ? justifyRows(ratios, container.width, container.baseHeight * currentScale, GAP)
    : ratios.map((ratio) => ({ width: container.baseHeight * ratio, height: container.baseHeight }))

  useLayoutEffect(() => {
    const element = containerRef.current
    if (!element) return
    const measure = () => setContainer((current) => {
      const next = { width: element.clientWidth, baseHeight: getBaseHeight() }
      return next.width === current.width && next.baseHeight === current.baseHeight ? current : next
    })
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

  return { containerRef, sizes, reportImage }
}
