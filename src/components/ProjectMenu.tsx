import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, Plus } from 'lucide-react'
import { createProject, currentProjectId, openProject } from '../lib/backend'
import { getErrorMessage } from '../lib/errors'
import { MAIN_PROJECT_NAME } from '../lib/projects'
import type { Project } from '../lib/projects'

/** Shows the open project next to the logo and switches between projects. */
export default function ProjectMenu({ projects }: { projects: Project[] }) {
  const [open, setOpen] = useState(false)
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const all = [{ id: null, name: MAIN_PROJECT_NAME }, ...projects]
  const current = all.find((project) => project.id === currentProjectId) ?? all[0]

  useEffect(() => {
    if (!open) return
    const closeOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  async function create(event: React.FormEvent) {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) return
    setBusy(true)
    setError(null)
    try {
      await createProject(trimmed)
    } catch (cause) {
      console.error('Could not create project', cause)
      setError(getErrorMessage(cause, 'Couldn’t create the project. Please try again.'))
      setBusy(false)
    }
  }

  return (
    <div ref={rootRef} className="relative min-w-0">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Project: ${current.name}`}
        title="Switch project"
        onClick={() => { setOpen((value) => !value); setAdding(false); setError(null) }}
        className="flex h-9 max-w-[9rem] items-center gap-1 rounded-full border border-neutral-300 bg-white px-3 text-sm font-medium text-neutral-800 hover:border-neutral-500 sm:h-8 sm:max-w-[14rem]"
      >
        <span className="truncate">{current.name}</span>
        <ChevronDown size={16} className="shrink-0 text-neutral-500" />
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Projects"
          className="fixed inset-x-4 top-12 z-50 mt-1 rounded-lg sm:absolute sm:inset-x-auto sm:left-0 sm:top-full sm:mt-2 sm:w-64 border border-neutral-200 bg-white p-1.5 text-sm shadow-lg"
        >
          <p className="px-2.5 pb-1 pt-1.5 text-xs text-neutral-500">Each project has its own photos and items.</p>
          {all.map((project) => (
            <button
              key={project.id ?? 'main'}
              type="button"
              role="menuitemradio"
              aria-checked={project.id === current.id}
              disabled={busy}
              onClick={() => {
                if (project.id === current.id) setOpen(false)
                else { setBusy(true); openProject(project.id) }
              }}
              className="flex w-full items-center gap-2 rounded-md px-2.5 py-2.5 text-left hover:bg-neutral-100"
            >
              <span className="min-w-0 flex-1 truncate">{project.name}</span>
              {project.id === current.id && <Check size={18} className="shrink-0 text-emerald-700" />}
            </button>
          ))}
          <div className="mt-1 border-t border-neutral-200 pt-1">
            {adding ? (
              <form onSubmit={(event) => void create(event)} className="p-1.5">
                <input
                  autoFocus
                  value={name}
                  maxLength={60}
                  placeholder="Project name"
                  aria-label="Project name"
                  onChange={(event) => setName(event.target.value)}
                  className="w-full rounded-md border border-neutral-300 px-2.5 py-2 text-base outline-none focus:border-emerald-700 sm:text-sm"
                />
                <button
                  type="submit"
                  disabled={busy || !name.trim()}
                  className="mt-2 w-full rounded-md bg-emerald-700 px-3 py-2 font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  Create project
                </button>
                {error && <p role="alert" className="mt-2 text-red-700">{error}</p>}
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setAdding(true)}
                className="flex w-full items-center gap-2 rounded-md px-2.5 py-2.5 text-left font-medium text-emerald-800 hover:bg-emerald-50"
              >
                <Plus size={18} /> New project
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
