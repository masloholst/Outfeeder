import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Copy, FolderOpen, Heart, Trash2 } from 'lucide-react'
import type { Outfit } from '../types'
import { getPictureUrl, getThumbnailUrl } from '../lib/storage'
import { analyzePicture, buildScheme, renderMono, schemeColorAt, schemeHighlight } from '../lib/visualAnalysis'
import type { SchemeMap } from '../lib/visualAnalysis'
import { LINE_COLORS, wheelPosition } from '../lib/visualAnalysis'
import { MixPanel, RecipeFor, RecipeList } from './MixPanel'
import type { PaletteColor, VisualPassport } from '../lib/visualAnalysis'
import CatLoader from './CatLoader'
import { getErrorMessage } from '../lib/errors'
import { addVisual, addVisualFromInspo, deleteVisual, listVisuals } from '../lib/visuals'
import type { Visual } from '../lib/visuals'

type Panel = 'passport' | 'paints'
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

  function openFromInspo(outfit: Outfit) {
    setError(null)
    setChoosing(false)
    const saved = visuals?.find((visual) => visual.image_path === outfit.image_path)
    if (saved) {
      setOpen({ id: saved.id, url: openShown(saved), visual: saved })
      return
    }
    const id = `inspo:${outfit.id}`
    setOpen({ id, url: getPictureUrl('outfits', outfit.image_path) })
    void addVisualFromInspo(outfit.image_path).then((visual) => {
      setVisuals((current) => [visual, ...(current ?? [])])
      setOpen((current) => (current?.id === id ? { ...current, visual } : current))
    }).catch((cause) => {
      console.error('Could not keep the Inspo picture in Visual', cause)
      setError(getErrorMessage(cause, 'Couldn’t save the picture to Visual. It is shown, but not saved.'))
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
                  onClick={() => openFromInspo(outfit)}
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
  // Grids drawn over the picture, switched on and off from Passport.
  const [grids, setGrids] = useState<Set<Grid>>(new Set())
  // The picture in tones instead of colour: off, Grey (null) or 2–5 tones. Switched from Passport.
  const [tones, setTones] = useState<number | null | undefined>(undefined)
  const [squint, setSquint] = useState(false)
  const [mono, setMono] = useState<string | null>(null)
  const [picked, setPicked] = useState<number | null>(null)

  // The colours a tap on the picture chooses from.
  const pickColors = useMemo(() => {
    if (!passport) return []
    return [...passport.palette, ...passport.accents]
  }, [passport])
  // Taps and highlights read the scheme: the colour chosen is the patch that is seen in it.
  const scheme = useMemo(
    () => (image && passport ? buildScheme(image, pickColors.map((color, n) => ({ hex: color.hex, accent: n >= passport.palette.length }))) : null),
    [image, passport, pickColors],
  )
  const highlight = useMemo(() => (scheme && picked !== null ? schemeHighlight(scheme, picked) : null), [scheme, picked])
  const pickable = passport !== null && panel === 'passport'

  function pick(event: React.MouseEvent<HTMLImageElement>) {
    if (!scheme || !pickable) return
    const box = event.currentTarget.getBoundingClientRect()
    const index = schemeColorAt(scheme, (event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height)
    setPicked((current) => (current === index ? null : index))
  }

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

  const showMono = tones !== undefined
  useEffect(() => {
    if (!image || !showMono) return
    let created: string | null = null
    let active = true
    renderMono(image, tones ?? null).toBlob((blob) => {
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

  // A tap on an empty place, away from the pictures and the controls, lets go of the chosen colour.
  function letGo(event: React.MouseEvent) {
    if (!(event.target as HTMLElement).closest('img, button, a, input, textarea, label, summary, details, [role=tab]')) setPicked(null)
  }

  return (
    <div onClick={letGo}>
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
        <div className="flex flex-col items-center rounded-xl bg-neutral-200/60 p-2 lg:sticky lg:top-32">
          {!image && !failed && <div className="py-16"><CatLoader /></div>}
          {image && shown && (
            <div
              // As large as there is room for, small pictures too, without changing its shape.
              className="relative w-[min(100%,calc(52vh*var(--ratio)))] lg:w-[min(100%,calc((100dvh-11rem)*var(--ratio)))]"
              style={{ '--ratio': image.naturalWidth / image.naturalHeight } as React.CSSProperties}
            >
              <img
                src={shown}
                alt="Picture being broken down"
                draggable={false}
                style={{ filter: squint ? 'blur(4px)' : undefined }}
                onClick={pick}
                title={pickable ? 'Tap a place to see its colour and how to mix it' : undefined}
                className={`block h-auto w-full rounded-md ${pickable ? 'cursor-crosshair' : ''}`}
              />
              {grids.size > 0 && <GridOverlay grids={grids} />}
              {grids.has('weight') && passport && <WeightMark passport={passport} />}
            </div>
          )}
          {pickable && picked !== null && pickColors[picked] && panel !== 'passport' && (
            <div className="mt-2 w-full max-w-md">
              <div className="mb-1 flex items-center justify-between">
                <span className="text-sm font-semibold">Chosen colour</span>
                <button type="button" onClick={() => setPicked(null)} className="rounded px-2 py-1 text-sm text-neutral-600 hover:bg-neutral-200">Close</button>
              </div>
              <RecipeFor key={pickColors[picked].hex} hex={pickColors[picked].hex} onAddPaints={() => { setPanel('paints'); setPicked(null) }} />
            </div>
          )}
        </div>
        <div>
          <div role="tablist" aria-label="Breakdown" className="sticky top-[var(--tabs-top)] z-10 mb-4 grid grid-cols-2 rounded-lg bg-neutral-200 p-1 shadow-[0_6px_10px_-6px_rgba(0,0,0,0.25)] [--tabs-top:114px] sm:[--tabs-top:104px]">
            {(['passport', 'paints'] as Panel[]).map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={panel === key}
                onClick={() => setPanel(key)}
                className={`rounded-md px-0.5 py-2 text-[13px] font-semibold capitalize sm:text-sm ${panel === key ? 'bg-white shadow-sm' : 'text-neutral-600'}`}
              >
                {key}
              </button>
            ))}
          </div>
          {panel === 'passport' && (passport ? <PassportTable passport={passport} source={source!} image={image!} scheme={scheme} highlight={highlight} tones={tones} squint={squint} onTones={(value) => setTones((current) => (current === value ? undefined : value))} onSquint={() => setSquint((value) => !value)} grids={grids} onOpenGrid={toggleGrid} pickedHex={picked !== null ? pickColors[picked]?.hex : undefined} onPick={(hex) => { setPicked(hex ? pickColors.findIndex((color) => color.hex === hex) : null) }} onAddPaints={() => setPanel('paints')} /> : image && <p className="text-neutral-600">Measuring…</p>)}
          {panel === 'paints' && <MixPanel />}
        </div>
      </div>
    </div>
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




const shareText = (share: number) => (share < 0.01 ? '<1%' : percent(share))

function ColorButton({ color, accent = false, picked = false, copied, onCopy }: { color: PaletteColor; accent?: boolean; picked?: boolean; copied: boolean; onCopy: () => void }) {
  return (
    <button
      type="button"
      onClick={onCopy}
      title="Copy colour code"
      className={`relative flex w-full items-center gap-2 rounded-md border bg-white p-1.5 pr-6 text-left hover:border-neutral-400 ${picked ? 'border-emerald-700 ring-2 ring-emerald-700' : 'border-neutral-200'}`}
    >
      <span className="h-7 w-7 shrink-0 rounded border border-black/10" style={{ background: color.hex }} />
      <span className="min-w-0 flex-1">
        <span className="block font-mono text-xs">{copied ? 'Copied' : color.hex}</span>
        <span className="block text-xs text-neutral-500">
          {shareText(color.share)}
          {accent && <span className="ml-1.5 inline-block rounded bg-amber-100 px-1 py-px text-[10px] font-semibold uppercase tracking-wide text-amber-900">Accent</span>}
        </span>
      </span>
      <Copy size={14} className="absolute right-1.5 top-1.5 text-neutral-400" />
    </button>
  )
}

/** A scale from one end to the other with a mark where the picture is. */
function Scale({ value, gradient, left, right }: { value: number; gradient: string; left: string; right: string }) {
  return (
    <div className="mt-2">
      <div className="relative h-3 rounded-full border border-black/10" style={{ background: gradient }}>
        <span
          className="absolute top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white bg-neutral-900 shadow"
          style={{ left: percent(Math.max(0, Math.min(1, value))) }}
        />
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-neutral-500"><span>{left}</span><span>{right}</span></div>
    </div>
  )
}

function Card({ title, value, note, children }: { title: string; value: string; note?: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-neutral-200 bg-white p-3">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm text-neutral-600">{title}</span>
        <span className="text-right text-sm font-semibold">{value}</span>
      </div>
      {note && <p className="mt-0.5 text-xs text-neutral-500">{note}</p>}
      {children}
    </div>
  )
}

/** The colours on a colour wheel: the angle is the hue, the distance from the middle is how colourful. */
function ColorWheel({ colors }: { colors: { color: PaletteColor; accent: boolean }[] }) {
  const size = 150, middle = size / 2, ring = 62
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="mx-auto mt-2 block h-40 w-40" role="img" aria-label="Colours of the picture on a colour wheel">
      <defs>
        <radialGradient id="wheel-fade">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </radialGradient>
      </defs>
      {Array.from({ length: 36 }, (_, i) => {
        const from = (i * 10 - 90) * Math.PI / 180, to = ((i + 1) * 10 - 90) * Math.PI / 180
        return (
          <path
            key={i}
            d={`M ${middle} ${middle} L ${middle + ring * Math.cos(from)} ${middle + ring * Math.sin(from)} A ${ring} ${ring} 0 0 1 ${middle + ring * Math.cos(to)} ${middle + ring * Math.sin(to)} Z`}
            // The same hue scale as the measured colours, so each dot sits on its own colour.
            fill={`lch(68% 50 ${i * 10 + 5})`}
            opacity={0.35}
          />
        )
      })}
      <circle cx={middle} cy={middle} r={ring} fill="url(#wheel-fade)" />
      <circle cx={middle} cy={middle} r={ring} fill="none" stroke="#d4d4d4" />
      {colors.map(({ color, accent }) => {
        const { hue, chroma } = wheelPosition(color.hex)
        const angle = (hue - 90) * Math.PI / 180
        const distance = Math.min(1, chroma / 70) * ring
        const radius = accent ? 6 : 5 + Math.sqrt(color.share) * 16
        return (
          <circle
            key={color.hex + accent}
            cx={middle + distance * Math.cos(angle)}
            cy={middle + distance * Math.sin(angle)}
            r={radius}
            fill={color.hex}
            stroke={accent ? '#171717' : '#ffffff'}
            strokeWidth={2}
          >
            <title>{`${color.hex}${accent ? ' (accent)' : ''}`}</title>
          </circle>
        )
      })}
    </svg>
  )
}

/** How much of the picture has each lightness, dark on the left, light on the right. */
function ToneHistogram({ histogram }: { histogram: number[] }) {
  const max = Math.max(...histogram) || 1
  return (
    <div className="mt-2">
      <div className="flex h-16 items-end gap-[2px]" role="img" aria-label="How much of the picture is dark, middle or light">
        {histogram.map((share, i) => {
          const grey = Math.round((i + 0.5) / histogram.length * 255)
          return (
            <span
              key={i}
              title={`${percent(share)}`}
              className="flex-1 rounded-t-[3px] border border-b-0 border-black/10"
              style={{ height: `${Math.max(2, share / max * 100)}%`, background: `rgb(${grey},${grey},${grey})` }}
            />
          )
        })}
      </div>
      <div className="h-px bg-neutral-300" />
      <div className="mt-1 flex justify-between text-[11px] text-neutral-500"><span>Dark</span><span>Light</span></div>
    </div>
  )
}

/** The picture small, with thirds, its visual weight and the empty parts shaded. */
function CompositionMap({ source, passport }: { source: string; passport: VisualPassport }) {
  return (
    <div className="relative mx-auto mt-2 w-fit">
      <img src={source} alt="" className="block max-h-44 max-w-full rounded" draggable={false} />
      <div className="absolute inset-0 grid grid-cols-12 grid-rows-[repeat(12,minmax(0,1fr))]">
        {passport.emptyCells.map((isEmpty, i) => (
          <span key={i} className={isEmpty ? 'bg-[repeating-linear-gradient(45deg,rgba(255,255,255,0.75)_0_2px,transparent_2px_6px)]' : ''} />
        ))}
      </div>
      <GridOverlay grids={new Set<Grid>(['thirds'])} />
      <WeightMark passport={passport} />
    </div>
  )
}



/** Edges along the rhythm's direction, with the repeats marked. */
function RhythmLine({ rhythm }: { rhythm: VisualPassport['rhythm'] }) {
  const points = rhythm.profile.map((v, i) => `${(i / (rhythm.profile.length - 1)) * 300},${56 - v * 50}`).join(' ')
  return (
    <svg viewBox="0 0 300 60" preserveAspectRatio="none" className="mt-2 block h-14 w-full" role="img" aria-label={rhythm.label}>
      {rhythm.repeats && Array.from({ length: rhythm.repeats }, (_, i) => (
        <line key={i} x1={(i + 0.5) / rhythm.repeats! * 300} y1="0" x2={(i + 0.5) / rhythm.repeats! * 300} y2="60" stroke="#d4d4d4" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />
      ))}
      <polyline points={points} fill="none" stroke="#047857" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

const MARK_COLORS = ['#10b981', '#f59e0b', '#ec4899']

/** The picture small, with a frame around every shape that repeats. */
function RepeatedMap({ source, repeated }: { source: string; repeated: VisualPassport['repeated'] }) {
  return (
    <div className="relative mx-auto mt-2 w-fit">
      <img src={source} alt="" className="block max-h-44 max-w-full rounded" draggable={false} />
      {repeated.flatMap((group, g) => group.boxes.map((box, b) => (
        <span
          key={`${g}-${b}`}
          className="pointer-events-none absolute rounded-sm border-2 shadow-[0_0_0_1px_rgba(0,0,0,0.6)]"
          style={{ left: percent(box.x), top: percent(box.y), width: percent(box.width), height: percent(box.height), borderColor: MARK_COLORS[g] }}
        />
      )))}
    </div>
  )
}

/** The picture with its own mirror image laid over it: where they match, the picture looks sharp. */
function MirrorView({ source, value, axis }: { source: string; value: number; axis: 'left-right' | 'top-bottom' }) {
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="relative w-fit overflow-hidden rounded">
        <img src={source} alt="" className="block max-h-36 max-w-full" draggable={false} />
        <img
          src={source}
          alt=""
          className="absolute inset-0 h-full w-full opacity-50"
          style={{ transform: axis === 'left-right' ? 'scaleX(-1)' : 'scaleY(-1)' }}
          draggable={false}
        />
        <span className={`absolute border-dashed border-white/90 ${axis === 'left-right' ? 'inset-y-0 left-1/2 border-l-2' : 'inset-x-0 top-1/2 border-t-2'}`} />
      </div>
      <div className="w-full max-w-40">
        <div className="h-2 overflow-hidden rounded-full bg-neutral-200">
          <div className="h-full rounded-full bg-emerald-700" style={{ width: percent(value) }} />
        </div>
        <div className="mt-1 flex justify-between text-xs">
          <span className="text-neutral-600">{axis === 'left-right' ? 'Left and right' : 'Top and bottom'}</span>
          <span className="font-semibold">{percent(value)}</span>
        </div>
      </div>
    </div>
  )
}

const LINE_KINDS = [
  { key: 'horizontal', label: 'Horizontal' },
  { key: 'vertical', label: 'Vertical' },
  { key: 'diagonal', label: 'Diagonal' },
] as const

/** The lines drawn in the picture by direction, with how much of each. */
function LineMap({ passport }: { passport: VisualPassport }) {
  return (
    <>
      <img src={passport.lineMap} alt="" className="mx-auto mt-2 block max-h-44 max-w-full rounded" draggable={false} />
      <div className="mt-2 flex h-3 gap-[2px] overflow-hidden rounded-full">
        {LINE_KINDS.map(({ key }) => (
          <span key={key} style={{ background: LINE_COLORS[key], flexGrow: passport.lines[key] }} />
        ))}
      </div>
      <ul className="mt-1.5 space-y-0.5 text-sm">
        {LINE_KINDS.map(({ key, label }) => (
          <li key={key} className="flex items-center gap-2">
            <span className="h-3 w-3 rounded-sm" style={{ background: LINE_COLORS[key] }} />
            <span className="flex-1 text-neutral-700">{label}</span>
            <span className="font-semibold">{percent(passport.lines[key])}</span>
          </li>
        ))}
      </ul>
    </>
  )
}

/** Where in the picture a beat repeats, with a mark at each step. */
function LocalRhythm({ source, local }: { source: string; local: NonNullable<VisualPassport['rhythm']['local']> }) {
  return (
    <div className="relative mx-auto mt-2 w-fit">
      <img src={source} alt="" className="block max-h-44 max-w-full rounded" draggable={false} />
      <span
        className="absolute rounded-sm border-2 border-pink-400 shadow-[0_0_0_1px_rgba(0,0,0,0.6)]"
        style={{ left: percent(local.x), top: percent(local.y), width: percent(local.width), height: percent(local.height) }}
      >
        {Array.from({ length: local.repeats }, (_, i) => (
          <span
            key={i}
            className={`absolute bg-pink-400 ${local.direction === 'down' ? 'inset-x-0 h-0.5' : 'inset-y-0 w-0.5'}`}
            style={local.direction === 'down' ? { top: percent((i + 0.5) / local.repeats) } : { left: percent((i + 0.5) / local.repeats) }}
          />
        ))}
      </span>
    </div>
  )
}

/** The picture in Grey and in 2–5 tones, small; a tap opens it large in Mono. */
function TonePreviews({ image, active, squint, onOpen, onSquint }: { image: HTMLImageElement; active: number | null | undefined; squint: boolean; onOpen: (tones: number | null) => void; onSquint: () => void }) {
  const previews = useMemo(() => TONES.map(({ value, label }) => ({ value, label, url: renderMono(image, value, 220).toDataURL('image/jpeg', 0.8) })), [image])
  return (
    <div className="mt-3 grid grid-cols-3 gap-1.5 min-[400px]:grid-cols-6">
      {previews.map(({ value, label, url }) => (
        <button key={label} type="button" aria-pressed={active === value} onClick={() => onOpen(value)} title={`Show the picture in ${label.toLowerCase()}`} className={`flex flex-col items-center gap-1 rounded-md p-0.5 ${active === value ? 'bg-emerald-50 ring-2 ring-emerald-700' : 'hover:bg-neutral-100'}`}>
          <img src={url} alt="" className="block w-full rounded" draggable={false} />
          <span className="text-[11px] text-neutral-600">{label}</span>
        </button>
      ))}
      <button type="button" aria-pressed={squint} onClick={onSquint} title="Blur the picture, as when you narrow your eyes" className={`flex flex-col items-center gap-1 rounded-md p-0.5 ${squint ? 'bg-emerald-50 ring-2 ring-emerald-700' : 'hover:bg-neutral-100'}`}>
        <img src={previews[0].url} alt="" className="block w-full rounded blur-[2px]" draggable={false} />
        <span className="text-[11px] text-neutral-600">Squint</span>
      </button>
    </div>
  )
}

/** The scheme in all colours. A tap on a place shows that colour in it and how to mix it. */
function SchemePicker({ scheme, highlight, colors, pickedHex, showRecipe, onPick, onAddPaints }: { scheme: SchemeMap; highlight: string | null; colors: PaletteColor[]; pickedHex?: string; showRecipe: boolean; onPick: (hex: string | null) => void; onAddPaints: () => void }) {
  function pick(event: React.MouseEvent<HTMLImageElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    const hex = colors[schemeColorAt(scheme, (event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height)].hex
    onPick(hex === pickedHex ? null : hex)
  }

  return (
    <>
      <div className="relative mt-2 w-fit max-w-full">
        <img src={scheme.url} alt="Scheme of the picture" onClick={pick} title="Tap a place to see its colour and how to mix it" className="block max-h-[60vh] max-w-full cursor-crosshair rounded-md" draggable={false} />
        {highlight && <img src={highlight} alt="" className="pointer-events-none absolute inset-0 h-full w-full rounded-md" />}
      </div>
      {pickedHex && showRecipe && <div className="mt-2"><RecipeFor key={pickedHex} hex={pickedHex} onAddPaints={onAddPaints} /></div>}
    </>
  )
}

/** The picture small under each grid; a tap opens that grid large in Grids. */
function GridPreviews({ source, passport, active, onOpen }: { source: string; passport: VisualPassport; active: Set<Grid>; onOpen: (grid: Grid) => void }) {
  return (
    <div className="mt-2 grid grid-cols-5 gap-1.5">
      {GRIDS.map(({ key, label }) => (
        <button key={key} type="button" aria-pressed={active.has(key)} onClick={() => onOpen(key)} title={`Show ${label.toLowerCase()} on the picture`} className={`flex flex-col items-center gap-1 rounded-md p-0.5 ${active.has(key) ? 'bg-emerald-50 ring-2 ring-emerald-700' : 'hover:bg-neutral-100'}`}>
          <span className="relative block w-full overflow-hidden rounded">
            <img src={source} alt="" className="block w-full" draggable={false} />
            {key === 'weight' ? <WeightMark passport={passport} /> : <GridOverlay grids={new Set<Grid>([key])} />}
          </span>
          <span className="text-center text-[11px] leading-tight text-neutral-600">{label}</span>
        </button>
      ))}
    </div>
  )
}

function PassportTable({ passport, source, image, scheme, highlight, grids, tones, squint, onTones, onSquint, onOpenGrid, pickedHex, onPick, onAddPaints }: { passport: VisualPassport; source: string; image: HTMLImageElement; scheme: SchemeMap | null; highlight: string | null; grids: Set<Grid>; tones: number | null | undefined; squint: boolean; onTones: (tones: number | null) => void; onSquint: () => void; onOpenGrid: (grid: Grid) => void; pickedHex?: string; onPick: (hex: string | null) => void; onAddPaints: () => void }) {
  const [copied, setCopied] = useState<string | null>(null)
  const [recipesOpen, setRecipesOpen] = useState(false)
  const { palette, accents, temperature, symmetry, lines, rhythm } = passport
  // The large areas first, then the accents: small but striking colours.
  const colors = [...palette.map((color) => ({ color, accent: false })), ...accents.map((color) => ({ color, accent: true }))]
  const vivid = [...palette, ...accents].sort((a, b) => wheelPosition(b.hex).chroma - wheelPosition(a.hex).chroma)[0]?.hex ?? '#888888'

  function copy(hex: string) {
    void navigator.clipboard?.writeText(hex).then(() => {
      setCopied(hex)
      window.setTimeout(() => setCopied((current) => (current === hex ? null : current)), 1200)
    })
  }

  return (
    <div className="space-y-5">
      <section>
        <h2 className="mb-2 text-lg font-bold">Palette</h2>
        <div className="flex h-12 gap-[2px] overflow-hidden rounded-lg">
          {colors.map(({ color, accent }) => (
            <span
              key={color.hex}
              title={`${color.hex} · ${shareText(color.share)}${accent ? ' · accent' : ''}`}
              // Accents take little space in the picture, so they get a narrow band that can still be seen.
              style={{ background: color.hex, flexGrow: accent ? 0 : color.share, flexBasis: accent ? 14 : 0 }}
            />
          ))}
        </div>
        <ul className="mt-2 grid grid-cols-2 gap-1.5 text-sm sm:grid-cols-3">
          {colors.map(({ color, accent }) => (
            <li key={color.hex}>
              <ColorButton color={color} accent={accent} picked={pickedHex === color.hex} copied={copied === color.hex} onCopy={() => { copy(color.hex); onPick(pickedHex === color.hex ? null : color.hex) }} />
            </li>
          ))}
        </ul>
        <h3 className="mt-3 font-semibold">Scheme</h3>
        {scheme && <SchemePicker scheme={scheme} highlight={highlight} colors={[...palette, ...accents]} pickedHex={pickedHex} showRecipe onPick={onPick} onAddPaints={onAddPaints} />}
        <details className="group mt-3 rounded-lg border border-neutral-200 bg-white" onToggle={(event) => setRecipesOpen(event.currentTarget.open)}>
          <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2.5 font-semibold">
            Mixing recipes
            <span className="text-sm font-normal text-neutral-500 group-open:hidden">Show</span>
            <span className="hidden text-sm font-normal text-neutral-500 group-open:inline">Hide</span>
          </summary>
          <div className="border-t border-neutral-200 p-3">
            {recipesOpen && <RecipeList colors={[...palette, ...accents]} onAddPaints={onAddPaints} />}
          </div>
        </details>
      </section>

      <section>
        <h2 className="mb-2 text-lg font-bold">Colour</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          <Card title="Harmony" value={passport.harmony.split(':')[0]} note={passport.harmony.split(': ')[1]}>
            <ColorWheel colors={colors} />
          </Card>
          <div className="grid gap-2">
            <Card title="Temperature" value={temperature.label}>
              <Scale value={temperature.label === 'Neutral' ? 0.5 : temperature.warm} gradient="linear-gradient(90deg,#4a7bd0,#d4d4d4,#e8833a)" left="Cool" right="Warm" />
            </Card>
            <Card title="Saturation" value={passport.saturation.label}>
              <Scale value={passport.saturation.value / 50} gradient={`linear-gradient(90deg,#9a9a9a,${vivid})`} left="Muted" right="Vivid" />
            </Card>
          </div>
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-lg font-bold">Tone</h2>
        <Card title="Lightness" value={`${passport.brightness.label} · ${passport.contrast.label.toLowerCase()} contrast`}>
          <ToneHistogram histogram={passport.histogram} />
          <TonePreviews image={image} active={tones} squint={squint} onOpen={onTones} onSquint={onSquint} />
          <div className="mt-3 flex items-center justify-between gap-3 text-sm">
            <span className="text-neutral-600">Lightest and darkest</span>
            <span className="flex gap-1.5">
              {[passport.extremes.lightest, passport.extremes.darkest].map((hex) => (
                <button key={hex} type="button" title={`Copy ${hex}`} onClick={() => copy(hex)} className="flex items-center gap-1.5 rounded-md border border-neutral-200 py-1 pl-1 pr-2 font-mono text-xs hover:border-neutral-400">
                  <span className="h-5 w-5 rounded border border-black/10" style={{ background: hex }} />{copied === hex ? 'Copied' : hex}
                </button>
              ))}
            </span>
          </div>
        </Card>
      </section>

      <section>
        <h2 className="mb-2 text-lg font-bold">Composition</h2>
        <div className="mb-2 rounded-lg border border-neutral-200 bg-white p-3">
          <span className="text-sm text-neutral-600">Grids</span>
          <GridPreviews source={source} passport={passport} active={grids} onOpen={onOpenGrid} />
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <Card title="Visual weight" value={passport.weightCenter.label} note={`Empty space ${percent(passport.emptySpace)}, shaded`}>
            <CompositionMap source={source} passport={passport} />
          </Card>
          <Card title="Detail" value={passport.detail.label} note="Edges of the picture">
            <img src={passport.edgeMap} alt="" className="mx-auto mt-2 block max-h-44 max-w-full rounded" draggable={false} />
          </Card>
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-lg font-bold">Symmetry</h2>
        <div className="rounded-lg border border-neutral-200 bg-white p-3">
          <p className="mb-2 text-xs text-neutral-500">The picture with its mirror image over it: the sharper it looks, the more symmetrical.</p>
          <div className="grid grid-cols-2 gap-3">
            <MirrorView source={source} value={symmetry.leftRight} axis="left-right" />
            <MirrorView source={source} value={symmetry.topBottom} axis="top-bottom" />
          </div>
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-lg font-bold">Lines and rhythm</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          <Card title="Direction" value={lines.label} note="Lines of the picture by direction">
            <LineMap passport={passport} />
          </Card>
          <Card
            title="Repeated elements"
            value={passport.repeated.length ? `${passport.repeated.reduce((sum, group) => sum + group.count, 0)} shapes` : 'None found'}
            note="Shapes of one colour and a similar size"
          >
            {passport.repeated.length > 0 && (
              <>
                <RepeatedMap source={source} repeated={passport.repeated} />
                <ul className="mt-2 space-y-1 text-sm">
                  {passport.repeated.map((group, g) => (
                    <li key={group.hex + g} className="flex items-center gap-2">
                      <span className="h-3.5 w-3.5 shrink-0 rounded-sm border-2" style={{ borderColor: MARK_COLORS[g] }} />
                      <span className="h-4 w-4 shrink-0 rounded border border-black/10" style={{ background: group.hex }} />
                      <span>{group.count} × {group.size} shapes</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>
          <Card title="Regular rhythm" value={rhythm.direction || !rhythm.local ? rhythm.label : 'In one part'} note={rhythm.direction ? `Repeats at equal steps, ${rhythm.direction === 'across' ? 'left to right' : 'top to bottom'}` : 'Repeats at equal steps, like stripes or columns'}>
            {rhythm.direction ? <RhythmLine rhythm={rhythm} /> : rhythm.local && (
              <>
                <p className="mt-2 text-sm">In one part: about {rhythm.local.repeats} repeats {rhythm.local.direction === 'down' ? 'top to bottom' : 'across'}</p>
                <LocalRhythm source={source} local={rhythm.local} />
              </>
            )}
          </Card>
        </div>
      </section>
    </div>
  )
}
