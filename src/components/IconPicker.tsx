import { useEffect, useRef, useState } from 'react'
import CategoryIcon from './CategoryIcon'
import { CATEGORY_ICONS, resolveCategoryIconId } from './categoryIcons'
import { useHold } from './useHold'

const POPUP_WIDTH = 420
const VIEWPORT_MARGIN = 8

export default function IconPicker({ iconKey, label, onSelect, opensOn = 'hold', onTap, holdAreaRef, iconClassName, buttonClassName }: {
  iconKey?: string | null
  label: string
  onSelect: (iconKey: string | null) => void
  /** With `hold`, a short tap calls `onTap` instead of opening the icons. */
  opensOn?: 'hold' | 'tap'
  onTap?: () => void
  /** A bigger area around the icon that can be held too. */
  holdAreaRef?: React.RefObject<HTMLElement | null>
  iconClassName?: string
  buttonClassName?: string
}) {
  const [open, setOpen] = useState(false)
  const [popupOffset, setPopupOffset] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const selectedIconId = resolveCategoryIconId(iconKey)

  useEffect(() => {
    if (!open) return
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsidePointer)
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePointer)
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  function chooseIcon(key: string | null) {
    onSelect(key)
    setOpen(false)
  }

  function toggleOpen() {
    if (!open) {
      const bounds = rootRef.current?.getBoundingClientRect()
      if (bounds) {
        const viewportWidth = document.documentElement.clientWidth
        const popupWidth = Math.min(POPUP_WIDTH, viewportWidth - VIEWPORT_MARGIN * 2)
        const left = Math.min(bounds.left, viewportWidth - VIEWPORT_MARGIN - popupWidth)
        setPopupOffset(Math.max(VIEWPORT_MARGIN, left) - bounds.left)
      }
    }
    setOpen((value) => !value)
  }

  useHold(holdAreaRef ?? buttonRef, opensOn === 'hold', () => { if (!open) toggleOpen() })

  return (
    <div
      ref={rootRef}
      className={`relative flex items-center justify-center ${open ? 'z-[90]' : ''}`}
      onClick={(event) => event.stopPropagation()}
    >
      <button
        ref={buttonRef}
        type="button"
        title={opensOn === 'hold' ? 'Hold to change the icon' : undefined}
        aria-label={`Change icon: ${label}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={(event) => {
          // The keyboard has no hold (its clicks have no count), so it opens the icons directly.
          if (opensOn === 'tap' || open || event.detail === 0) toggleOpen()
          else onTap?.()
        }}
        className={`flex ${buttonClassName ?? 'h-8 w-8'} select-none items-center justify-center rounded-sm hover:bg-neutral-100 [-webkit-touch-callout:none] focus-visible:outline focus-visible:outline-1 focus-visible:outline-neutral-500`}
      >
        <CategoryIcon iconKey={iconKey} className={iconClassName ?? 'h-7 w-7'} />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={`Icons: ${label}`}
          onPointerDownCapture={(event) => event.stopPropagation()}
          onMouseDownCapture={(event) => event.stopPropagation()}
          onTouchStartCapture={(event) => event.stopPropagation()}
          style={{ left: popupOffset }}
          className="absolute top-full z-[80] mt-1 w-[min(420px,calc(100vw-1rem))] rounded-md border border-neutral-200 bg-white p-2 shadow-lg"
        >
          <div className="grid grid-cols-[repeat(auto-fill,2rem)] justify-center gap-0.5">
            <button
              type="button"
              aria-label="Reset icon"
              aria-pressed={!selectedIconId}
              onClick={() => chooseIcon(null)}
              className={`flex h-8 w-8 items-center justify-center rounded-sm hover:bg-neutral-100 ${
                !selectedIconId ? 'bg-emerald-50' : ''
              }`}
            >
              <CategoryIcon className="h-6 w-6 text-neutral-600" />
            </button>
            {CATEGORY_ICONS.map((icon) => (
              <button
                key={icon.id}
                type="button"
                aria-label={icon.label}
                aria-pressed={selectedIconId === icon.id}
                onClick={() => chooseIcon(icon.id)}
                className={`flex h-8 w-8 items-center justify-center rounded-sm hover:bg-neutral-100 ${
                  selectedIconId === icon.id ? 'bg-emerald-50' : ''
                }`}
              >
                <CategoryIcon iconKey={icon.id} className="h-7 w-7" />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
