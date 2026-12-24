import { Plus } from 'lucide-react'

export default function AppHeader({ onHome, onAddPhoto, project, children }: {
  onHome: () => void
  onAddPhoto: () => void
  project?: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <header className="sticky top-0 z-20 flex h-12 items-center justify-between border-neutral-200 bg-[#f7f7f5]/95 px-4 backdrop-blur sm:h-14 sm:border-b md:px-6">
      <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
        <button type="button" onClick={onHome} className="shrink-0">
          <span className="text-2xl font-bold tracking-tight sm:text-lg">outfeeder</span>
        </button>
        {project}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          aria-label="Add photos to Inspo"
          title="Add photos to Inspo"
          onClick={onAddPhoto}
          className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-700 text-white shadow-sm transition hover:bg-emerald-800 sm:h-9 sm:w-9"
        >
          <Plus size={22} />
        </button>
        {children}
      </div>
    </header>
  )
}
