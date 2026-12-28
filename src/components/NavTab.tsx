import { useLayoutEffect, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { Heart, Palette, Rows3, Search, Shirt } from 'lucide-react'

export type NavSection = 'outfits' | 'in_progress' | 'analyzed' | 'library' | 'visual' | 'compare'

function HangerIcon({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M9.5 7a2.5 2.5 0 1 1 3.750 2.165c-.8.46-1.250.95-1.250 1.835v.5L2.800 17.300c-1.300.9-.8 2.700.8 2.700h16.800c1.600 0 2.100-1.800.8-2.700L12 11.500" />
    </svg>
  )
}

const SECTIONS = {
  outfits: { label: 'Inspo', Icon: Heart },
  in_progress: { label: 'In progress', Icon: Search },
  analyzed: { label: 'Outfits', Icon: HangerIcon },
  library: { label: 'Items', Icon: Shirt },
  visual: { label: 'Visual', Icon: Palette },
  compare: { label: 'Compare', Icon: Rows3 },
}

// Sticks right below the app header, which is h-12 on phones and h-14 on wider screens.
export const NAV_CLASS = 'sticky top-12 z-[15] -mt-5 mb-5 grid auto-cols-fr grid-flow-col border-b border-neutral-200 bg-[#f7f7f5] pt-1 sm:top-14 sm:-mt-3 sm:flex sm:items-end sm:gap-6 sm:pt-3'

/** Icon above the label on phones, icon next to the label on wider screens. */
export default function NavTab({ section, selected = false, highlighted = false, buttonRef, onSelect }: {
  section: NavSection
  selected?: boolean
  highlighted?: boolean
  buttonRef?: React.Ref<HTMLButtonElement>
  onSelect?: () => void
}) {
  const { label, Icon } = SECTIONS[section]
  return (
    <button
      ref={buttonRef}
      type="button"
      aria-current={selected ? 'page' : undefined}
      onClick={onSelect}
      className={`-mb-px flex min-w-0 flex-col items-center gap-1 border-b-[3px] px-0.5 pb-2 transition sm:flex-row sm:gap-1.5 sm:border-b-2 ${
        selected
          ? 'border-emerald-700 text-neutral-900'
          : 'border-transparent text-neutral-600 hover:text-neutral-900'
      } ${highlighted ? 'bg-neutral-200' : ''}`}
    >
      <Icon
        aria-hidden="true"
        strokeWidth={1.75}
        className={`h-7 w-7 shrink-0 sm:h-5 sm:w-5 ${selected ? 'text-emerald-700' : ''}`}
      />
      <span className={`whitespace-nowrap text-[12px] min-[400px]:text-[13px] sm:text-base ${selected ? 'font-semibold' : 'font-medium'}`}>{label}</span>
    </button>
  )
}

const WIDE = '(min-width: 640px)'
const subscribeWide = (change: () => void) => {
  const query = window.matchMedia(WIDE)
  query.addEventListener('change', change)
  return () => query.removeEventListener('change', change)
}
const isWide = () => window.matchMedia(WIDE).matches

/**
 * The sections. On wider screens they sit in the top panel next to the name; on phones in their
 * own row below it. A portal keeps them inside the board, so outfits can still be dropped on them.
 */
export function NavBar({ children }: { children: React.ReactNode }) {
  const wide = useSyncExternalStore(subscribeWide, isWide)
  // The panel is on the page only after the first drawing, so it is looked up then.
  const [panel, setPanel] = useState<HTMLElement | null>(null)
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useLayoutEffect(() => { setPanel(document.getElementById('header-nav')) }, [])
  const slot = wide ? panel : null
  if (slot) return createPortal(<nav className="flex h-full items-end gap-5">{children}</nav>, slot)
  return <nav className={NAV_CLASS}>{children}</nav>
}
