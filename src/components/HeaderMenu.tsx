import { useEffect, useRef, useState } from 'react'
import { CircleUserRound } from 'lucide-react'
import { PRIVACY_URL, TERMS_URL } from '../lib/auth'

export default function HeaderMenu({ label, children }: { label: string; children: React.ReactNode }) {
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
        aria-label={label}
        title={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex h-10 w-10 items-center justify-center rounded-full text-neutral-700 hover:bg-neutral-200 sm:h-9 sm:w-9"
      >
        <CircleUserRound size={26} strokeWidth={1.6} />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={label}
          className="absolute right-0 top-full z-50 mt-2 w-[min(300px,calc(100vw-2rem))] rounded-lg border border-neutral-200 bg-white p-4 text-sm shadow-lg"
        >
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
