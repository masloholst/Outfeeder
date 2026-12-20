import { useState } from 'react'

export default function EditableCategoryName({ name, isTaken, onRename }: {
  name: string
  isTaken: (name: string) => boolean
  onRename: (name: string) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const trimmed = draft?.trim() ?? ''
  const taken = Boolean(trimmed) && isTaken(trimmed)

  function finish(save: boolean) {
    if (draft === null) return
    if (save && trimmed && !taken && trimmed !== name) onRename(trimmed)
    setDraft(null)
  }

  if (draft === null) {
    return (
      <h2 className="min-w-0 text-lg font-medium leading-6">
        <button
          type="button"
          title="Rename category"
          aria-label={`Rename category ${name}`}
          onClick={() => setDraft(name)}
          className="max-w-full cursor-text break-words rounded-sm px-1 text-left hover:bg-neutral-200"
        >
          {name}
        </button>
      </h2>
    )
  }

  return (
    <div className="relative min-w-0">
      <input
        autoFocus
        value={draft}
        aria-label="Category name"
        aria-invalid={taken}
        autoComplete="off"
        size={Math.max(8, draft.length + 1)}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => finish(true)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return
          if (event.key === 'Escape') finish(false)
          // An empty or taken name keeps the field open so that it can be corrected.
          if (event.key === 'Enter' && trimmed && !taken) finish(true)
        }}
        className={`max-w-full rounded-sm bg-white px-1 text-base font-medium outline outline-1 sm:text-lg ${
          taken ? 'outline-red-400' : 'outline-neutral-400'
        }`}
      />
      {taken && (
        <p
          role="status"
          className="pointer-events-none absolute left-0 top-full z-20 mt-1 w-max max-w-[70vw] rounded-[4px] border border-red-200 bg-white px-2 py-0.5 text-xs text-red-700 shadow-sm"
        >
          This category already exists
        </p>
      )}
    </div>
  )
}
