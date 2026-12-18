import { useEffect, useRef, useState } from 'react'
import CategoryIcon from './CategoryIcon'
import { CATEGORY_ICONS, resolveCategoryIconId } from './categoryIcons'

const POPUP_WIDTH = 420
const VIEWPORT_MARGIN = 8

export default function IconPicker({ iconKey, label, onSelect, iconClassName, buttonClassName }: {
  iconKey?: string | null
  label: string
  onSelect: (iconKey: string | null) => void
  iconClassName?: string
  buttonClassName?: string
}) {
  const [open, setOpen] = useState(false)
  const [popupOffset, setPopupOffset] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)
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

  return (
    <div
      ref={rootRef}
      className={`relative flex items-center justify-center ${open ? 'z-[90]' : ''}`}
      onClick={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        aria-label={`Change icon: ${label}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={toggleOpen}
        className={`flex ${buttonClassName ?? 'h-8 w-8'} items-center justify-center rounded-sm hover:bg-neutral-100 focus-visible:outline focus-visible:outline-1 focus-visible:outline-neutral-500`}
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
              title="Reset icon"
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
                title={icon.label}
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
