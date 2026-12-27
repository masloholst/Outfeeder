import { useContext, useState } from 'react'
import { Check, Plus } from 'lucide-react'
import { createProject, currentProjectId, openProject } from '../lib/backend'
import { getErrorMessage } from '../lib/errors'
import { MAIN_PROJECT_NAME } from '../lib/projects'
import { ProjectsContext } from '../lib/projectsContext'
import { getStudio } from '../lib/studio'

/** The project list at the top of the settings: switches projects and creates new ones. */
export default function ProjectSettings() {
  const projects = useContext(ProjectsContext)
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // The Visual studio has one place for its pictures: projects belong to the Outfits studio.
  if (!projects || getStudio() === 'visual') return null
  const all = [{ id: null, name: MAIN_PROJECT_NAME }, ...projects]
  const currentId = all.some((project) => project.id === currentProjectId) ? currentProjectId : null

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
    <section aria-label="Projects" className="mb-6">
      <h2 className="text-xl font-bold leading-tight">Project</h2>
      <p className="mt-1 leading-snug text-neutral-600">Each project has its own photos and items.</p>
      <ul className="mt-3 divide-y divide-neutral-200 rounded-lg border border-neutral-200">
        {all.map((project) => {
          const isOpen = project.id === currentId
          return (
            <li key={project.id ?? 'main'}>
              <button
                type="button"
                aria-pressed={isOpen}
                disabled={busy}
                onClick={() => {
                  if (isOpen) return
                  setBusy(true)
                  openProject(project.id)
                }}
                className={`flex w-full items-center gap-2 px-3 py-3 text-left text-base ${isOpen ? 'font-semibold' : 'hover:bg-neutral-50'}`}
              >
                <span className="min-w-0 flex-1 truncate">{project.name}</span>
                {isOpen && <Check size={20} className="shrink-0 text-emerald-700" />}
              </button>
            </li>
          )
        })}
      </ul>
      {adding ? (
        <form onSubmit={(event) => void create(event)} className="mt-2">
          <input
            autoFocus
            value={name}
            maxLength={60}
            placeholder="Project name"
            aria-label="Project name"
            onChange={(event) => setName(event.target.value)}
            className="w-full rounded-lg border border-neutral-300 px-3 py-2.5 text-base outline-none focus:border-emerald-700"
          />
          <button
            type="submit"
            disabled={busy || !name.trim()}
            className="mt-2 w-full rounded-lg bg-emerald-700 px-3 py-3 text-base font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            Create project
          </button>
          {error && <p role="alert" className="mt-2 text-red-700">{error}</p>}
        </form>
      ) : (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg border border-neutral-400 px-3 py-3 text-base font-semibold hover:bg-neutral-100"
        >
          <Plus size={20} /> New project
        </button>
      )}
    </section>
  )
}
