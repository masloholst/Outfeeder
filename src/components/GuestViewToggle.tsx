import { Globe } from 'lucide-react'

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
      className={`flex h-10 w-10 items-center justify-center rounded-full border transition sm:h-9 sm:w-9 ${
        pressed
          ? 'border-emerald-700 bg-emerald-100 text-emerald-800'
          : 'border-transparent text-neutral-700 hover:bg-neutral-200'
      }`}
    >
      <Globe size={22} strokeWidth={1.7} />
    </button>
  )
}
