import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
import { justifyRows } from '../lib/justifiedLayout'

const GAP = 5
const DEFAULT_RATIO = 0.6
const PINCH_SPEED = 1.5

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
  const [scale, setScale] = useState(1)
  const [, ratiosChanged] = useReducer((version: number) => version + 1, 0)
  const anchorRef = useRef<{ id: string; fraction: number; y: number } | null>(null)

  const ratios = imagePaths.map((path) => imageRatios.get(path) ?? DEFAULT_RATIO)
  const singleColumnHeight = container.width / Math.min(...ratios, 1)
  const maxScale = Math.max(1, singleColumnHeight / container.baseHeight)
  const currentScale = Math.min(scale, maxScale)
  const sizes = container.width > 0
    ? justifyRows(ratios, container.width, container.baseHeight * currentScale, GAP)
    : ratios.map((ratio) => ({ width: container.baseHeight * ratio, height: container.baseHeight }))

  const scaleRef = useRef({ current: 1, max: 1 })
  useLayoutEffect(() => {
    scaleRef.current = { current: currentScale, max: maxScale }
  })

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

  // Keep the image under the fingers in place while rows are rearranged.
  useLayoutEffect(() => {
    const anchor = anchorRef.current
    if (!anchor) return
    const element = containerRef.current?.querySelector(`[data-gallery-id="${CSS.escape(anchor.id)}"]`)
    if (!element) return
    const bounds = element.getBoundingClientRect()
    window.scrollBy(0, bounds.top + bounds.height * anchor.fraction - anchor.y)
  }, [scale])

  useEffect(() => {
    const element = containerRef.current
    if (!element) return
    let pinch: { distance: number; scale: number } | null = null
    const distance = (touches: TouchList) =>
      Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY)

    const onStart = (event: TouchEvent) => {
      if (event.touches.length !== 2) {
        pinch = null
        return
      }
      if (event.cancelable) event.preventDefault()
      // The first finger may already have started a long-press drag: stop it.
      event.touches[0].target.dispatchEvent(new Event('touchcancel', { bubbles: true }))
      pinch = { distance: Math.max(1, distance(event.touches)), scale: scaleRef.current.current }
      const x = (event.touches[0].clientX + event.touches[1].clientX) / 2
      const y = (event.touches[0].clientY + event.touches[1].clientY) / 2
      const target = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-gallery-id]')
        ?? (event.touches[0].target as Element).closest<HTMLElement>('[data-gallery-id]')
      const bounds = target?.getBoundingClientRect()
      anchorRef.current = target && bounds
        ? { id: target.dataset.galleryId!, fraction: (y - bounds.top) / bounds.height, y }
        : null
    }
    const onMove = (event: TouchEvent) => {
      if (!pinch || event.touches.length !== 2) return
      if (event.cancelable) event.preventDefault()
      const next = pinch.scale * (distance(event.touches) / pinch.distance) ** PINCH_SPEED
      setScale(Math.min(scaleRef.current.max, Math.max(1, next)))
    }
    const onEnd = (event: TouchEvent) => {
      if (event.touches?.length === 2) return
      pinch = null
      anchorRef.current = null
    }

    element.addEventListener('touchstart', onStart, { passive: false })
    element.addEventListener('touchmove', onMove, { passive: false })
    element.addEventListener('touchend', onEnd)
    element.addEventListener('touchcancel', onEnd)
    return () => {
      element.removeEventListener('touchstart', onStart)
      element.removeEventListener('touchmove', onMove)
      element.removeEventListener('touchend', onEnd)
      element.removeEventListener('touchcancel', onEnd)
    }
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
