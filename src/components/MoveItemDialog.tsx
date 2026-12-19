import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import type { Category } from '../types'
import CategoryIcon from './CategoryIcon'

export default function MoveItemDialog({ categories, onMove, onClose }: {
  categories: Category[]
  onMove: (category: Category) => Promise<string | null>
  onClose: () => void
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [movingTo, setMovingTo] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const busy = movingTo !== null

  useEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])

  async function move(category: Category) {
    setMovingTo(category.id)
    setError(null)
    const message = await onMove(category)
    if (message) {
      setError(message)
      setMovingTo(null)
    } else {
      onClose()
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="move-item-title"
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) onClose()
      }}
      // The content fills the dialog, so a click on the dialog itself is a click outside.
      onClick={(event) => { if (event.target === event.currentTarget && !busy) onClose() }}
      className="m-auto w-[min(440px,calc(100vw-2rem))] rounded-lg border border-neutral-200 bg-white p-0 text-neutral-900 shadow-xl backdrop:bg-black/30"
    >
      <div className="p-4">
        <div className="flex items-center justify-between">
          <h2 id="move-item-title" className="text-base font-semibold">Move to category</h2>
          <button
            type="button"
            aria-label="Close"
            disabled={busy}
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-neutral-100 disabled:opacity-50"
          >
            <X size={18} />
          </button>
        </div>
        {categories.length === 0 && (
          <p className="mt-2 text-sm text-neutral-600">There are no other categories yet.</p>
        )}
        <div className="mt-3 grid max-h-[60vh] grid-cols-3 gap-1.5 overflow-y-auto sm:grid-cols-4">
          {categories.map((category) => (
            <button
              key={category.id}
              type="button"
              disabled={busy}
              onClick={() => void move(category)}
              className={`flex h-20 min-w-0 flex-col items-center justify-center rounded-md border px-1 ${
                movingTo === category.id
                  ? 'border-emerald-600 bg-emerald-50 ring-2 ring-inset ring-emerald-600'
                  : 'border-neutral-200 hover:border-neutral-400 disabled:opacity-50'
              }`}
            >
              <CategoryIcon iconKey={category.icon_key} className="h-8 w-8" />
              <span className="mt-1 w-full truncate text-center text-xs">{category.name}</span>
            </button>
          ))}
        </div>
        {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      </div>
    </dialog>
  )
}
