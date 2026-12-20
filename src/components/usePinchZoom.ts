import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'

const PINCH_SPEED = 1.5

/**
 * Turns a two-finger pinch over the container into a scale from 1 up, instead of zooming the whole page.
 * Every picture inside must have a `data-gallery-id` attribute.
 * `getMaxScale` is asked when a pinch starts; `null` leaves the gesture to the browser.
 */
export function usePinchZoom(containerRef: RefObject<HTMLElement | null>, getMaxScale: () => number | null) {
  const [scale, setScale] = useState(1)
  const anchorRef = useRef<{ id: string; fraction: number; y: number } | null>(null)
  const optionsRef = useRef({ scale, getMaxScale })
  useLayoutEffect(() => { optionsRef.current = { scale, getMaxScale } })

  // Keep the image under the fingers in place while rows are rearranged.
  useLayoutEffect(() => {
    const anchor = anchorRef.current
    if (!anchor) return
    const element = containerRef.current?.querySelector(`[data-gallery-id="${CSS.escape(anchor.id)}"]`)
    if (!element) return
    const bounds = element.getBoundingClientRect()
    window.scrollBy(0, bounds.top + bounds.height * anchor.fraction - anchor.y)
  }, [containerRef, scale])

  useEffect(() => {
    const element = containerRef.current
    if (!element) return
    let pinch: { distance: number; scale: number; max: number } | null = null
    const distance = (touches: TouchList) =>
      Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY)

    const onStart = (event: TouchEvent) => {
      if (event.touches.length !== 2) {
        pinch = null
        return
      }
      const max = optionsRef.current.getMaxScale()
      if (max === null) return
      if (event.cancelable) event.preventDefault()
      // The first finger may already have started a drag or a hold: stop it.
      event.touches[0].target.dispatchEvent(new Event('touchcancel', { bubbles: true }))
      event.touches[0].target.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true }))
      pinch = { distance: Math.max(1, distance(event.touches)), scale: Math.min(optionsRef.current.scale, max), max }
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
      setScale(Math.min(pinch.max, Math.max(1, next)))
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
  }, [containerRef])

  return scale
}
