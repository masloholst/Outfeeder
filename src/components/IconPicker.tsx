import { useEffect, useRef, useState } from 'react'
import CategoryIcon from './CategoryIcon'
import { CATEGORY_ICONS, resolveCategoryIconId } from './categoryIcons'

export default function IconPicker({ iconKey, label, onSelect, iconClassName }: {
  iconKey?: string | null
  label: string
  onSelect: (iconKey: string | null) => void
  iconClassName?: string
}) {
  const [open, setOpen] = useState(false)
  const [alignRight, setAlignRight] = useState(false)
  const [query, setQuery] = useState('')
  const rootRef = useRef<HTMLDivElement>(null)
  const selectedIconId = resolveCategoryIconId(iconKey)
  const normalizedQuery = query.trim().toLocaleLowerCase()
  const filteredIcons = normalizedQuery
    ? CATEGORY_ICONS.filter((icon) =>
      icon.label.toLocaleLowerCase().includes(normalizedQuery)
      || icon.id.toLocaleLowerCase().includes(normalizedQuery))
    : CATEGORY_ICONS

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
      setAlignRight(Boolean(bounds && bounds.right + 280 > window.innerWidth))
      setQuery('')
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
        aria-label={`Изменить иконку категории ${label}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={toggleOpen}
        className="flex h-8 w-8 items-center justify-center rounded-sm hover:bg-neutral-100 focus-visible:outline focus-visible:outline-1 focus-visible:outline-neutral-500"
      >
        <CategoryIcon iconKey={iconKey} className={iconClassName ?? 'h-7 w-7'} />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={`Иконки для категории ${label}`}
          onPointerDownCapture={(event) => event.stopPropagation()}
          onMouseDownCapture={(event) => event.stopPropagation()}
          onTouchStartCapture={(event) => event.stopPropagation()}
          className={`absolute ${alignRight ? 'right-0' : 'left-0'} top-full z-[80] mt-1 flex max-h-[360px] w-[280px] flex-col overflow-hidden rounded-md border border-neutral-200 bg-white p-2 shadow-lg`}
        >
          <div className="flex shrink-0 gap-1.5 pb-2">
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Поиск иконки"
              aria-label="Поиск иконки"
              className="h-9 min-w-0 flex-1 rounded-sm border border-neutral-200 px-2 text-xs outline-none focus:border-neutral-400"
            />
            <button
              type="button"
              title="Сбросить иконку"
              aria-label="Сбросить иконку"
              onClick={() => chooseIcon(null)}
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-sm hover:bg-neutral-100 ${
                !selectedIconId ? 'bg-emerald-50' : ''
              }`}
            >
              <CategoryIcon className="h-7 w-7 text-neutral-600" />
            </button>
          </div>
          <div className="grid grid-cols-6 gap-1 overflow-y-auto">
            {filteredIcons.map((icon) => (
              <button
                key={icon.id}
                type="button"
                title={icon.label}
                aria-label={icon.label}
                aria-pressed={selectedIconId === icon.id}
                onClick={() => chooseIcon(icon.id)}
                className={`flex h-10 w-10 items-center justify-center rounded-sm hover:bg-neutral-100 ${
                  selectedIconId === icon.id ? 'bg-emerald-50' : ''
                }`}
              >
                <CategoryIcon iconKey={icon.id} className="h-[34px] w-[34px]" />
              </button>
            ))}
            {filteredIcons.length === 0 && (
              <p className="col-span-6 px-2 py-4 text-center text-xs text-neutral-500">Ничего не найдено</p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
