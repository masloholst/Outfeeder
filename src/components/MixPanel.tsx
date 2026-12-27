import { Plus, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { Recipe } from '../lib/paints'
import { findRecipe, loadPaints, paintsFromText, readPaints, STARTER_PAINTS, writePaints } from '../lib/paints'
import type { Paint } from '../lib/paints'
import type { PaletteColor } from '../lib/visualAnalysis'

const closeness = (difference: number) =>
  difference < 5 ? 'Very close' : difference < 10 ? 'Close' : difference < 18 ? 'Rough' : 'Far: add a paint nearer this colour'

/** The artist's paints and, for each colour of the picture, how to mix it from them. */
export function MixPanel() {
  const [paints, setPaints] = usePaints()
  const [text, setText] = useState('')

  function save(next: Paint[]) {
    setPaints(next)
    writePaints(next)
  }


  return (
    <div className="space-y-5">
      <section>
        <h2 className="mb-1 text-lg font-bold">Your paints</h2>
        <p className="mb-2 text-sm text-neutral-600">Write the names of your paints, one per line or separated by commas.</p>
        <textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={4}
          placeholder={'Titanium White\nUltramarine Blue\nYellow Ochre'}
          aria-label="Paint names"
          className="w-full rounded-lg border border-neutral-300 bg-white p-2 text-base sm:text-sm"
        />
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!text.trim()}
            onClick={() => { save(paintsFromText(text, paints)); setText('') }}
            className="flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40"
          >
            <Plus size={16} /> Add paints
          </button>
          {paints.length === 0 && (
            <button
              type="button"
              onClick={() => save(paintsFromText(STARTER_PAINTS.join('\n'), paints))}
              className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm"
            >
              Use a basic set
            </button>
          )}
        </div>

        {paints.length > 0 && (
          <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
            {paints.map((paint, index) => (
              <li key={paint.name} className="flex items-center gap-2 rounded-md border border-neutral-200 bg-white p-1.5 text-sm">
                <label className="relative h-7 w-7 shrink-0 cursor-pointer overflow-hidden rounded border border-black/10" title="Change the colour" style={{ background: paint.hex ?? 'repeating-linear-gradient(45deg,#eee 0 4px,#fff 4px 8px)' }}>
                  <input
                    type="color"
                    value={paint.hex ?? '#888888'}
                    aria-label={`Colour of ${paint.name}`}
                    onChange={(event) => save(paints.map((p, i) => (i === index ? { ...p, hex: event.target.value, guessed: false } : p)))}
                    className="absolute inset-0 cursor-pointer opacity-0"
                  />
                </label>
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{paint.name}</span>
                  <span className={`block text-xs ${paint.hex ? 'text-neutral-500' : 'font-semibold text-amber-800'}`}>
                    {!paint.hex ? 'Unknown: pick its colour' : paint.guessed ? 'Colour from the name' : 'Your colour'}
                  </span>
                </span>
                <button type="button" aria-label={`Remove ${paint.name}`} onClick={() => save(paints.filter((_, i) => i !== index))} className="rounded p-1.5 text-neutral-500 hover:bg-neutral-100">
                  <X size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="text-sm text-neutral-600">Recipes for the colours of the picture are in Passport, under Scheme. Or tap a place on the picture.</p>
    </div>
  )
}

/** How to mix one colour: the colour and the mix side by side, then the parts of each paint. */
export function RecipeCard({ recipe, title }: { recipe: Recipe; title?: string }) {
  return (
    <div className="rounded-lg border border-neutral-200 bg-white p-3">
      <div className="flex items-center gap-2">
        <span className="flex overflow-hidden rounded border border-black/10" title="The colour, then the mix">
          <span className="h-9 w-9" style={{ background: recipe.target }} />
          <span className="h-9 w-9" style={{ background: recipe.result }} />
        </span>
        <span className="min-w-0 flex-1">
          {title && <span className="block text-sm font-semibold">{title}</span>}
          <span className="block font-mono text-xs">{recipe.target}</span>
          <span className="block text-xs text-neutral-500">{closeness(recipe.difference)}</span>
        </span>
      </div>
      <ul className="mt-2 space-y-1 text-sm">
        {recipe.parts.map((part) => (
          <li key={part.name} className="flex items-center gap-2">
            <span className="h-4 w-4 shrink-0 rounded border border-black/10" style={{ background: part.hex }} />
            <span className="w-16 shrink-0 font-semibold">{part.touch ? 'A touch' : `${part.parts} ${part.parts === 1 ? 'part' : 'parts'}`}</span>
            <span className="min-w-0 truncate">{part.name}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** The recipe for a colour from the artist's paints, or a way to add paints. */
export function RecipeFor({ hex, title, onAddPaints }: { hex: string; title?: string; onAddPaints: () => void }) {
  const [paints] = usePaints()
  const recipe = useMemo(() => findRecipe(hex, paints), [hex, paints])
  if (!recipe) return <NoPaints onAddPaints={onAddPaints} />
  return <RecipeCard recipe={recipe} title={title} />
}

export function NoPaints({ onAddPaints }: { onAddPaints: () => void }) {
  return (
    <p className="rounded-lg border border-dashed border-neutral-300 bg-white p-3 text-sm text-neutral-600">
      Add your paints to see how to mix this.{' '}
      <button type="button" onClick={onAddPaints} className="font-semibold text-emerald-800 underline">Add paints</button>
    </p>
  )
}

/** Recipes for every colour of the picture. */
export function RecipeList({ colors, onAddPaints }: { colors: PaletteColor[]; onAddPaints: () => void }) {
  const [paints] = usePaints()
  const recipes = useMemo(() => colors.map((color) => findRecipe(color.hex, paints)), [colors, paints])
  if (!paints.some((paint) => paint.hex)) return <NoPaints onAddPaints={onAddPaints} />
  const unknown = paints.filter((paint) => !paint.hex).length
  return (
    <>
      <p className="mb-2 text-xs text-neutral-500">
        Estimates from the colours of your paints. Paints differ in strength, so try a small mix first.
        {unknown > 0 && ` ${unknown} paint${unknown > 1 ? 's are' : ' is'} not used until you pick a colour.`}
      </p>
      <ul className="space-y-2">
        {recipes.map((recipe) => recipe && <li key={recipe.target}><RecipeCard recipe={recipe} /></li>)}
      </ul>
    </>
  )
}

/** The paints: from this device at once, then from the account when it answers. */
function usePaints() {
  const [paints, setPaints] = useState<Paint[]>(readPaints)
  useEffect(() => {
    let active = true
    void loadPaints().then((loaded) => { if (active) setPaints(loaded) })
    return () => { active = false }
  }, [])
  return [paints, setPaints] as const
}
