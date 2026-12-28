import { useState } from 'react'

const NEW = '__new__'

/**
 * A short list to choose a group from, with a way to add a new one. With withAll it also offers
 * All pictures, to show every group at once.
 */
export default function CategoryChooser({ value, names, withAll = false, label, onChange, onAdd }: {
  /** A group's name, '' for no group, or 'all' when withAll. */
  value: string
  names: string[]
  withAll?: boolean
  label: string
  onChange: (value: string) => void
  onAdd: (name: string) => void
}) {
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')

  function add() {
    const clean = name.trim()
    if (!clean) return
    onAdd(clean)
    setName('')
    setAdding(false)
  }

  if (adding) {
    return (
      <form onSubmit={(event) => { event.preventDefault(); add() }} className="flex items-center gap-1">
        <input
          autoFocus
          value={name}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Escape') setAdding(false) }}
          placeholder="New category"
          aria-label="New category name"
          className="h-8 w-32 rounded-md border border-neutral-300 bg-white px-2 text-sm"
        />
        <button type="submit" className="h-8 rounded-md bg-emerald-700 px-2.5 text-sm font-semibold text-white hover:bg-emerald-800">Add</button>
        <button type="button" onClick={() => setAdding(false)} className="h-8 rounded-md px-2 text-sm text-neutral-600 hover:bg-neutral-200">Cancel</button>
      </form>
    )
  }

  return (
    <select
      aria-label={label}
      title={label}
      value={value}
      onChange={(event) => { if (event.target.value === NEW) setAdding(true); else onChange(event.target.value) }}
      className="h-8 max-w-28 rounded-md sm:max-w-44 border border-neutral-300 bg-white px-2 text-sm text-neutral-800"
    >
      {withAll && <option value="all">All pictures</option>}
      <option value="">No category</option>
      {names.map((entry) => <option key={entry} value={entry}>{entry}</option>)}
      <option value={NEW}>+ New category…</option>
    </select>
  )
}
