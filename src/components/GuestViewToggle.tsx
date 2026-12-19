import { Eye, Globe } from 'lucide-react'

// Only rendered for the signed-in owner.
export default function GuestViewToggle({ pressed, onToggle }: { pressed: boolean; onToggle: () => void }) {
  const label = pressed ? 'Back to my account' : 'See what other people see'
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label="See what other people see"
      title={label}
      onClick={onToggle}
      className={`flex h-10 items-center gap-1 rounded-full border px-2.5 transition sm:h-9 ${
        pressed
          ? 'border-emerald-700 bg-emerald-100 text-emerald-800'
          : 'border-neutral-300 text-neutral-700 hover:bg-neutral-200'
      }`}
    >
      <Eye size={20} strokeWidth={1.8} />
      <Globe size={17} strokeWidth={1.8} />
    </button>
  )
}
