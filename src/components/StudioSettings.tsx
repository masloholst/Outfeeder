import { Palette, Shirt } from 'lucide-react'
import { getStudio, openStudio } from '../lib/studio'
import type { Studio } from '../lib/studio'

const STUDIOS: { key: Studio; label: string; note: string; Icon: typeof Shirt }[] = [
  { key: 'outfits', label: 'Outfits', note: 'Inspo, outfits and items', Icon: Shirt },
  { key: 'visual', label: 'Visual', note: 'Breaking pictures down', Icon: Palette },
]

/** The switch between the two studios, at the top of the settings. */
export default function StudioSettings() {
  const studio = getStudio()
  return (
    <section aria-label="Studio" className="mb-6">
      <h2 className="text-xl font-bold leading-tight">Studio</h2>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {STUDIOS.map(({ key, label, note, Icon }) => (
          <button
            key={key}
            type="button"
            aria-pressed={studio === key}
            onClick={() => { if (studio !== key) openStudio(key) }}
            className={`flex flex-col items-start gap-1 rounded-lg border p-3 text-left ${studio === key ? 'border-emerald-700 bg-emerald-50 ring-1 ring-emerald-700' : 'border-neutral-300 hover:bg-neutral-50'}`}
          >
            <Icon size={22} strokeWidth={1.75} className={studio === key ? 'text-emerald-700' : 'text-neutral-600'} />
            <span className="font-semibold">{label}</span>
            <span className="text-xs leading-snug text-neutral-600">{note}</span>
          </button>
        ))}
      </div>
    </section>
  )
}
