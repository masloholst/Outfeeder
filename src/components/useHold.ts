import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'

// Longer than the hold that starts dragging, so "hold and move" still reorders categories.
const HOLD_MS = 550
const MOVE_TOLERANCE = 8

/** Calls `onHold` when the area is pressed and held in place. The click after a hold is ignored. */
export function useHold(areaRef: RefObject<HTMLElement | null>, enabled: boolean, onHold: () => void) {
  const onHoldRef = useRef(onHold)
  useEffect(() => { onHoldRef.current = onHold })

  useEffect(() => {
    const area = areaRef.current
    if (!area || !enabled) return
    let timer: number | undefined
    let start = { x: 0, y: 0 }
    let held = false

    const stop = () => {
      window.clearTimeout(timer)
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerup', stop)
      document.removeEventListener('pointercancel', stop)
    }
    const onMove = (event: PointerEvent) => {
      if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > MOVE_TOLERANCE) stop()
    }
    const onDown = (event: PointerEvent) => {
      stop()
      held = false
      const target = event.target as Element
      if (event.button !== 0 || !event.isPrimary || target.closest('input, [role="dialog"]')) return
      start = { x: event.clientX, y: event.clientY }
      timer = window.setTimeout(() => {
        stop()
        held = true
        // The same press may already be dragging the category: end that.
        target.dispatchEvent(event.pointerType === 'mouse'
          ? new MouseEvent('mouseup', { bubbles: true })
          : new Event('touchcancel', { bubbles: true }))
        onHoldRef.current()
      }, HOLD_MS)
      document.addEventListener('pointermove', onMove)
      document.addEventListener('pointerup', stop)
      document.addEventListener('pointercancel', stop)
    }
    const onClick = (event: MouseEvent) => {
      if (!held) return
      held = false
      event.preventDefault()
      event.stopPropagation()
    }
    const onContextMenu = (event: Event) => event.preventDefault()

    area.addEventListener('pointerdown', onDown, true)
    area.addEventListener('click', onClick, true)
    area.addEventListener('contextmenu', onContextMenu)
    return () => {
      stop()
      area.removeEventListener('pointerdown', onDown, true)
      area.removeEventListener('click', onClick, true)
      area.removeEventListener('contextmenu', onContextMenu)
    }
  }, [areaRef, enabled])
}
