import { useEffect, useRef, useState } from 'react'

function formatItemCount(count: number) {
  const form = new Intl.PluralRules('ru').select(count)
  const noun = form === 'one' ? 'вещь' : form === 'few' ? 'вещи' : 'вещей'
  return `${count} ${noun}`
}

export default function DeleteCategoryDialog({ name, itemCount, onConfirm, onClose }: {
  name: string
  itemCount: number
  onConfirm: () => Promise<string | null>
  onClose: () => void
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])

  async function confirm() {
    setBusy(true)
    setError(null)
    const message = await onConfirm()
    if (message) {
      setError(message)
      setBusy(false)
    } else {
      onClose()
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="delete-category-title"
      aria-describedby="delete-category-text"
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) onClose()
      }}
      className="m-auto w-[min(420px,calc(100vw-2rem))] rounded-lg border border-neutral-200 bg-white p-5 text-neutral-900 shadow-xl backdrop:bg-black/30"
    >
      <h2 id="delete-category-title" className="break-words text-base font-semibold">
        Удалить категорию «{name}»?
      </h2>
      <p id="delete-category-text" className="mt-2 text-sm text-neutral-600">
        {itemCount > 0
          ? `Категория будет удалена со всем содержимым: ${formatItemCount(itemCount)}. Восстановить их будет нельзя.`
          : 'В категории нет вещей. Восстановить её будет нельзя.'}
      </p>
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      <div className="mt-5 flex justify-end gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={onClose}
          className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-100 disabled:opacity-50"
        >
          Отмена
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => void confirm()}
          className="rounded-md bg-red-600 px-3 py-1.5 text-sm text-white hover:bg-red-700 disabled:opacity-50"
        >
          {busy ? 'Удаление…' : 'Удалить'}
        </button>
      </div>
    </dialog>
  )
}
