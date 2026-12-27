import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Check, Copy, FolderOpen, Heart, Trash2 } from 'lucide-react'
import type { Outfit } from '../types'
import { getPictureUrl, getThumbnailUrl } from '../lib/storage'
import { analyzePicture, renderMono } from '../lib/visualAnalysis'
import type { VisualPassport } from '../lib/visualAnalysis'
import CatLoader from './CatLoader'
import { getErrorMessage } from '../lib/errors'
import { addVisual, deleteVisual, listVisuals } from '../lib/visuals'
import type { Visual } from '../lib/visuals'

type Panel = 'passport' | 'grids' | 'mono'
type Grid = 'thirds' | 'golden' | 'diagonals' | 'center' | 'weight'

const GRIDS: { key: Grid; label: string }[] = [
  { key: 'thirds', label: 'Thirds' },
  { key: 'golden', label: 'Golden ratio' },
  { key: 'diagonals', label: 'Diagonals' },
  { key: 'center', label: 'Center' },
  { key: 'weight', label: 'Visual weight' },
]
const TONES: { value: number | null; label: string }[] = [
  { value: null, label: 'Grey' },
  { value: 2, label: '2 tones' },
  { value: 3, label: '3 tones' },
  { value: 4, label: '4 tones' },
  { value: 5, label: '5 tones' },
]
const GOLDEN = 0.382

const percent = (value: number) => `${Math.round(value * 100)}%`

/** Pictures of the project, and the breakdown of one of them for sketching. */
export default function VisualView({ outfits, nav }: { outfits: Outfit[]; nav: React.ReactNode }) {
  const [open, setOpen] = useState<{ id: string; url: Promise<string>; visual?: Visual } | null>(null)
  // Inspo pictures are shown only when asked for: the section shows its own pictures.
  const [choosing, setChoosing] = useState(false)
  const [visuals, setVisuals] = useState<Visual[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let active = true
    void listVisuals().then((list) => { if (active) setVisuals(list) })
    return () => { active = false }
  }, [])
  const pictures = useMemo(() => outfits.filter((outfit) => !outfit.archived && outfit.status === 'outfits')
    .sort((a, b) => b.created_at.localeCompare(a.created_at)), [outfits])

  function openFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError(null)
    const shown = URL.createObjectURL(file)
    const id = `file:${file.name}:${file.lastModified}`
    // The picture opens at once and is saved to Visual meanwhile.
    setOpen({ id, url: Promise.resolve(shown) })
    void addVisual(file, file.name).then((visual) => {
      rememberShown(visual, shown)
      setVisuals((current) => [visual, ...(current ?? [])])
      setOpen((current) => (current?.id === id ? { ...current, visual } : current))
    }).catch((cause) => {
      console.error('Could not save the picture to Visual', cause)
      setError(getErrorMessage(cause, 'Couldn’t save the picture. It is shown, but not saved.'))
    })
  }

  async function remove(visual: Visual) {
    setError(null)
    try {
      await deleteVisual(visual)
      setVisuals((current) => (current ?? []).filter((entry) => entry.id !== visual.id))
      setOpen(null)
    } catch (cause) {
      console.error('Could not delete the picture from Visual', cause)
      setError(getErrorMessage(cause, 'Couldn’t delete the picture. Please try again.'))
    }
  }

  return (
    <div className="pb-16">
      {nav}
      {open ? (
        <>
          {error && <p role="alert" className="mb-3 text-sm text-red-700">{error}</p>}
          <VisualBreakdown
            key={open.id}
            url={open.url}
            onBack={() => setOpen(null)}
            onDelete={open.visual ? () => void remove(open.visual!) : undefined}
          />
        </>
      ) : (
        <>
          {error && <p role="alert" className="mb-3 text-sm text-red-700">{error}</p>}
          <div className={`mx-auto max-w-md text-center ${visuals?.length ? 'pb-5' : 'py-6'}`}>
            {!visuals?.length && <p className="text-neutral-600">Open a picture to break it down into colours, tones and composition.</p>}
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="flex items-center justify-center gap-2 rounded-lg bg-emerald-700 px-3 py-3 font-semibold text-white hover:bg-emerald-800"
              >
                <FolderOpen size={20} /> Open from device
              </button>
              <button
                type="button"
                aria-expanded={choosing}
                onClick={() => setChoosing((value) => !value)}
                className="flex items-center justify-center gap-2 rounded-lg border border-neutral-400 px-3 py-3 font-semibold hover:bg-neutral-100"
              >
                <Heart size={20} /> {choosing ? 'Hide Inspo' : 'Choose from Inspo'}
              </button>
            </div>
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={openFile} />
          </div>
          {!choosing && visuals && visuals.length > 0 && (
            <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
              {visuals.map((visual) => (
                <button
                  key={visual.id}
                  type="button"
                  aria-label="Break down this picture"
                  onClick={() => setOpen({ id: visual.id, url: openShown(visual), visual })}
                  className="aspect-square overflow-hidden rounded-lg bg-neutral-200"
                >
                  <Thumbnail path={visual.image_path} />
                </button>
              ))}
            </div>
          )}
          {choosing && (pictures.length === 0 ? (
            <p className="text-center text-neutral-600">Inspo has no pictures yet.</p>
          ) : (
            <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
              {pictures.map((outfit) => (
                <button
                  key={outfit.id}
                  type="button"
                  aria-label="Break down this picture"
                  onClick={() => setOpen({ id: outfit.id, url: getPictureUrl('outfits', outfit.image_path) })}
                  className="aspect-square overflow-hidden rounded-lg bg-neutral-200"
                >
                  <Thumbnail path={outfit.image_path} />
                </button>
              ))}
            </div>
          ))}
        </>
      )}
    </div>
  )
}

// A picture just added is shown from the file itself, until the saved copy is needed.
const shownPictures = new Map<string, string>()
function rememberShown(visual: Visual, url: string) {
  shownPictures.set(visual.id, url)
}
function openShown(visual: Visual) {
  const shown = shownPictures.get(visual.id)
  return shown ? Promise.resolve(shown) : getPictureUrl('outfits', visual.image_path)
}

function Thumbnail({ path }: { path: string }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    let active = true
    getThumbnailUrl('outfits', path).then((value) => { if (active) setUrl(value) }).catch(() => undefined)
    return () => { active = false }
  }, [path])
  return url ? <img src={url} alt="" draggable={false} className="h-full w-full object-cover" /> : null
}

function VisualBreakdown({ url, onBack, onDelete }: { url: Promise<string>; onBack: () => void; onDelete?: () => void }) {
  const [confirming, setConfirming] = useState(false)
  const [source, setSource] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [image, setImage] = useState<HTMLImageElement | null>(null)
  const [passport, setPassport] = useState<VisualPassport | null>(null)
  const [panel, setPanel] = useState<Panel>('passport')
  const [grids, setGrids] = useState<Set<Grid>>(new Set(['thirds']))
  const [tones, setTones] = useState<number | null>(null)
  const [squint, setSquint] = useState(false)
  const [mono, setMono] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    url.then((value) => { if (active) setSource(value) }).catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [url])

  useEffect(() => {
    if (!source) return
    let active = true
    const picture = new Image()
    picture.onload = () => {
      if (!active) return
      setImage(picture)
      // Let the picture appear first: the measuring takes a moment on slow phones.
      window.setTimeout(() => { if (active) setPassport(analyzePicture(picture)) }, 30)
    }
    picture.onerror = () => { if (active) setFailed(true) }
    picture.src = source
    return () => { active = false }
  }, [source])

  const showMono = panel === 'mono'
  useEffect(() => {
    if (!image || !showMono) return
    let created: string | null = null
    let active = true
    renderMono(image, tones).toBlob((blob) => {
      if (!active || !blob) return
      created = URL.createObjectURL(blob)
      setMono(created)
    })
    return () => {
      active = false
      if (created) URL.revokeObjectURL(created)
    }
  }, [image, showMono, tones])

  function toggleGrid(key: Grid) {
    setGrids((current) => {
      const next = new Set(current)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const shown = showMono && mono ? mono : source

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1.5 rounded-full py-1.5 pr-3 text-sm font-medium text-neutral-700 hover:text-neutral-950"
        >
          <ArrowLeft size={18} /> Back
        </button>
        {onDelete && (
          <button
            type="button"
            onClick={() => (confirming ? onDelete() : setConfirming(true))}
            onBlur={() => setConfirming(false)}
            className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium ${
              confirming ? 'border-red-600 bg-red-600 text-white' : 'border-neutral-300 text-neutral-600 hover:border-red-500 hover:text-red-700'
            }`}
          >
            <Trash2 size={16} /> {confirming ? 'Tap again to delete' : 'Delete'}
          </button>
        )}
      </div>
      {failed && <p role="alert" className="text-red-700">Couldn’t open this picture.</p>}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start">
        <div className="flex justify-center rounded-xl bg-neutral-200/60 p-2 lg:sticky lg:top-32">
          {!image && !failed && <div className="py-16"><CatLoader /></div>}
          {image && shown && (
            <div className="relative w-fit">
              <img
                src={shown}
                alt="Picture being broken down"
                draggable={false}
                style={{ filter: showMono && squint ? 'blur(4px)' : undefined }}
                className="block max-h-[52vh] max-w-full rounded-md lg:max-h-[calc(100dvh-10rem)]"
              />
              {panel === 'grids' && <GridOverlay grids={grids} />}
              {panel === 'grids' && grids.has('weight') && passport && <WeightMark passport={passport} />}
            </div>
          )}
        </div>
        <div>
          <div role="tablist" aria-label="Breakdown" className="mb-4 grid grid-cols-3 rounded-lg bg-neutral-200 p-1">
            {(['passport', 'grids', 'mono'] as Panel[]).map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={panel === key}
                onClick={() => setPanel(key)}
                className={`rounded-md py-2 text-sm font-semibold capitalize ${panel === key ? 'bg-white shadow-sm' : 'text-neutral-600'}`}
              >
                {key}
              </button>
            ))}
          </div>
          {panel === 'passport' && (passport ? <PassportTable passport={passport} /> : image && <p className="text-neutral-600">Measuring…</p>)}
          {panel === 'grids' && (
            <ChoiceRow>
              {GRIDS.map(({ key, label }) => (
                <Chip key={key} pressed={grids.has(key)} onClick={() => toggleGrid(key)}>{label}</Chip>
              ))}
            </ChoiceRow>
          )}
          {panel === 'mono' && (
            <>
              <ChoiceRow>
                {TONES.map(({ value, label }) => (
                  <Chip key={label} pressed={tones === value} onClick={() => setTones(value)}>{label}</Chip>
                ))}
              </ChoiceRow>
              <ChoiceRow>
                <Chip pressed={squint} onClick={() => setSquint((value) => !value)}>Squint</Chip>
              </ChoiceRow>
              <p className="mt-3 text-sm leading-snug text-neutral-600">
                Few tones show the big light and dark shapes of the picture. Squint blurs away the details, as when you
                narrow your eyes.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function ChoiceRow({ children }: { children: React.ReactNode }) {
  return <div className="mb-2 flex flex-wrap gap-2">{children}</div>
}

function Chip({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium ${
        pressed ? 'border-emerald-700 bg-emerald-50 text-emerald-900' : 'border-neutral-300 bg-white text-neutral-700 hover:border-neutral-500'
      }`}
    >
      {pressed && <Check size={15} />}
      {children}
    </button>
  )
}

/** Lines drawn over the picture. The coordinates are parts of the picture's width and height. */
function GridOverlay({ grids }: { grids: Set<Grid> }) {
  const lines: [number, number, number, number][] = []
  if (grids.has('thirds')) lines.push([1 / 3, 0, 1 / 3, 1], [2 / 3, 0, 2 / 3, 1], [0, 1 / 3, 1, 1 / 3], [0, 2 / 3, 1, 2 / 3])
  if (grids.has('golden')) lines.push([GOLDEN, 0, GOLDEN, 1], [1 - GOLDEN, 0, 1 - GOLDEN, 1], [0, GOLDEN, 1, GOLDEN], [0, 1 - GOLDEN, 1, 1 - GOLDEN])
  if (grids.has('diagonals')) lines.push([0, 0, 1, 1], [1, 0, 0, 1])
  if (grids.has('center')) lines.push([0.5, 0, 0.5, 1], [0, 0.5, 1, 0.5])
  const golden = grids.has('golden')
  return (
    <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
      {lines.map(([x1, y1, x2, y2], index) => {
        const isGolden = golden && index >= (grids.has('thirds') ? 4 : 0) && index < (grids.has('thirds') ? 8 : 4)
        return (
          <g key={index}>
            <line x1={x1 * 100} y1={y1 * 100} x2={x2 * 100} y2={y2 * 100} stroke="rgba(0,0,0,0.55)" strokeWidth={3} vectorEffect="non-scaling-stroke" />
            <line
              x1={x1 * 100}
              y1={y1 * 100}
              x2={x2 * 100}
              y2={y2 * 100}
              stroke={isGolden ? '#fcd34d' : '#ffffff'}
              strokeWidth={1.25}
              strokeDasharray={isGolden ? '6 4' : undefined}
              vectorEffect="non-scaling-stroke"
            />
          </g>
        )
      })}
    </svg>
  )
}

/** A round mark where the visual weight is. Drawn apart from the lines so it stays round. */
function WeightMark({ passport }: { passport: VisualPassport }) {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute h-7 w-7 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-emerald-400 bg-emerald-500/30 shadow-[0_0_0_2px_rgba(0,0,0,0.55)]"
      style={{ left: percent(passport.weightCenter.x), top: percent(passport.weightCenter.y) }}
    />
  )
}

function Bar({ value }: { value: number }) {
  return (
    <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-neutral-200">
      <span className="block h-full rounded-full bg-emerald-600" style={{ width: percent(Math.max(0, Math.min(1, value))) }} />
    </span>
  )
}

function Row({ label, value, bar, note }: { label: string; value: string; bar?: number; note?: string }) {
  return (
    <li className="py-2.5">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-neutral-600">{label}</span>
        <span className="text-right font-semibold">{value}</span>
      </div>
      {bar !== undefined && <Bar value={bar} />}
      {note && <p className="mt-0.5 text-xs text-neutral-500">{note}</p>}
    </li>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-5">
      <h2 className="mb-1 text-lg font-bold">{title}</h2>
      <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-white px-3 text-sm">{children}</ul>
    </section>
  )
}

function PassportTable({ passport }: { passport: VisualPassport }) {
  const [copied, setCopied] = useState<string | null>(null)
  const { palette, temperature, symmetry, lines, rhythm } = passport

  function copy(hex: string) {
    void navigator.clipboard?.writeText(hex).then(() => {
      setCopied(hex)
      window.setTimeout(() => setCopied((current) => (current === hex ? null : current)), 1200)
    })
  }

  return (
    <div>
      <section className="mb-5">
        <h2 className="mb-2 text-lg font-bold">Palette</h2>
        <div className="flex h-10 overflow-hidden rounded-lg border border-neutral-200">
          {palette.map((color) => (
            <span key={color.hex} title={`${color.hex} · ${percent(color.share)}`} style={{ background: color.hex, flexGrow: color.share }} />
          ))}
        </div>
        <ul className="mt-2 grid grid-cols-2 gap-1.5 text-sm sm:grid-cols-3">
          {palette.map((color) => (
            <li key={color.hex}>
              <button
                type="button"
                onClick={() => copy(color.hex)}
                title="Copy colour code"
                className="flex w-full items-center gap-2 rounded-md border border-neutral-200 bg-white p-1.5 text-left hover:border-neutral-400"
              >
                <span className="h-7 w-7 shrink-0 rounded border border-black/10" style={{ background: color.hex }} />
                <span className="min-w-0 flex-1">
                  <span className="block font-mono text-xs">{copied === color.hex ? 'Copied' : color.hex}</span>
                  <span className="block text-xs text-neutral-500">{percent(color.share)}</span>
                </span>
                <Copy size={14} className="shrink-0 text-neutral-400" />
              </button>
            </li>
          ))}
        </ul>
      </section>
      <Section title="Colour">
        <Row label="Temperature" value={temperature.label} note={temperature.label === 'Neutral' ? undefined : `${percent(temperature.warm)} warm · ${percent(temperature.cool)} cool`} />
        <Row label="Harmony" value={passport.harmony.split(':')[0]} note={passport.harmony.split(': ')[1]} />
        <Row label="Saturation" value={passport.saturation.label} bar={passport.saturation.value / 50} />
      </Section>
      <Section title="Tone">
        <Row label="Brightness" value={passport.brightness.label} bar={passport.brightness.value / 100} />
        <Row label="Contrast" value={passport.contrast.label} bar={passport.contrast.value / 40} />
        <li className="flex items-center justify-between gap-3 py-2.5">
          <span className="text-neutral-600">Lightest and darkest</span>
          <span className="flex gap-1.5">
            {[passport.extremes.lightest, passport.extremes.darkest].map((hex) => (
              <button key={hex} type="button" title={`Copy ${hex}`} onClick={() => void navigator.clipboard?.writeText(hex)} className="flex items-center gap-1.5 rounded-md border border-neutral-200 py-1 pl-1 pr-2 font-mono text-xs hover:border-neutral-400">
                <span className="h-5 w-5 rounded border border-black/10" style={{ background: hex }} />{hex}
              </button>
            ))}
          </span>
        </li>
      </Section>
      <Section title="Composition">
        <Row label="Visual weight" value={passport.weightCenter.label} note="Turn on “Visual weight” in Grids to see it." />
        <Row label="Empty space" value={percent(passport.emptySpace)} bar={passport.emptySpace} />
        <Row label="Detail" value={passport.detail.label} bar={passport.detail.value / 15} />
      </Section>
      <Section title="Symmetry">
        <Row label="Left and right" value={percent(symmetry.leftRight)} bar={symmetry.leftRight} />
        <Row label="Top and bottom" value={percent(symmetry.topBottom)} bar={symmetry.topBottom} />
      </Section>
      <Section title="Lines and rhythm">
        <Row label="Direction" value={lines.label} />
        <Row label="Horizontal" value={percent(lines.horizontal)} bar={lines.horizontal} />
        <Row label="Vertical" value={percent(lines.vertical)} bar={lines.vertical} />
        <Row label="Diagonal" value={percent(lines.diagonal)} bar={lines.diagonal} />
        <Row label="Rhythm" value={rhythm.label} bar={rhythm.strength} />
      </Section>
    </div>
  )
}
