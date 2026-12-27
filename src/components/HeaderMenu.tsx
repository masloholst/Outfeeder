import { useEffect, useRef, useState } from 'react'
import { Settings } from 'lucide-react'
import { PRIVACY_URL, TERMS_URL } from '../lib/auth'
import ProjectSettings from './ProjectSettings'
import StudioSettings from './StudioSettings'

export default function HeaderMenu({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)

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

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label="Settings"
        title="Settings"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex h-10 w-10 items-center justify-center rounded-full text-neutral-700 hover:bg-neutral-200 sm:h-9 sm:w-9"
      >
        <Settings size={25} strokeWidth={1.6} />
      </button>
      {open && (
        // Full screen on phones: the blurred header is the positioning parent of this fixed panel.
        <div
          role="dialog"
          aria-label="Settings"
          className="fixed inset-x-0 top-12 z-50 h-[calc(100dvh-3rem)] overflow-y-auto overscroll-contain bg-white p-4 text-sm sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:h-auto sm:max-h-[calc(100dvh-5rem)] sm:w-[380px] sm:rounded-lg sm:border sm:border-neutral-200 sm:shadow-lg"
        >
          <StudioSettings />
          <ProjectSettings />
          {children}
          <div className="mt-4 flex gap-4 border-t border-neutral-200 pt-3 text-xs text-neutral-500">
            <a href={PRIVACY_URL} target="_blank" rel="noreferrer" className="underline underline-offset-4">Privacy</a>
            <a href={TERMS_URL} target="_blank" rel="noreferrer" className="underline underline-offset-4">Terms</a>
          </div>
        </div>
      )}
    </div>
  )
}
