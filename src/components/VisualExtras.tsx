import { useEffect, useMemo, useRef, useState } from 'react'
import { DndContext, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors } from '@dnd-kit/core'
import type { DragEndEvent } from '@dnd-kit/core'
import { CSS } from '@dnd-kit/utilities'
import { ImagePlus, Sparkles } from 'lucide-react'
import { analyzePicture, buildScheme, schemeColorAt, schemeHighlight } from '../lib/visualAnalysis'
import type { PaletteColor, SchemeMap, VisualPassport } from '../lib/visualAnalysis'
import { QUALITY_NAMES, WHAT_IFS, findTaste, likeness, qualitiesFrom, renderHidden, renderWhatIf, sampleSilhouette, transferLook } from '../lib/visualExtras'
import type { Chosen, HiddenPart, IfChoice, Likeness, Quality, Taste, VisualExtras, WhatIf } from '../lib/visualExtras'
import { RecipeFor } from './MixPanel'

const percent = (value: number) => `${Math.round(value * 100)}%`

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

type Verdict = 'fine' | 'worse'
type Zone = 'list' | Verdict
const sortKey = (pictureKey: string) => `outfeeder:whatif-sort:${pictureKey}`

function readSort(pictureKey: string): Partial<Record<WhatIf, Verdict>> {
  try {
    const value = JSON.parse(localStorage.getItem(sortKey(pictureKey)) ?? '{}')
    return value && typeof value === 'object' ? value : {}
  } catch {
    return {}
  }
}

function WhatIfTile({ id, label, url, active, onOpen }: { id: WhatIf; label: string; url: string; active: boolean; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id })
  return (
    <button
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      type="button"
      aria-pressed={active}
      onClick={onOpen}
      title={`Show the picture: ${label.toLowerCase()}`}
      style={{ transform: CSS.Translate.toString(transform), zIndex: isDragging ? 30 : undefined }}
      className={`flex touch-manipulation flex-col items-center gap-1 rounded-md p-0.5 ${isDragging ? 'opacity-80 shadow-lg' : ''} ${active ? 'bg-emerald-50 ring-2 ring-emerald-700' : 'hover:bg-neutral-100'}`}
    >
      <img src={url} alt="" className="pointer-events-none block w-full rounded" draggable={false} />
      <span className="text-center text-[11px] leading-tight text-neutral-600">{label}</span>
    </button>
  )
}

function DropZone({ id, title, empty, tone, children }: { id: Zone; title?: string; empty?: string; tone?: 'fine' | 'worse'; children: React.ReactNode[] }) {
  const { setNodeRef, isOver } = useDroppable({ id })
  const colours = tone === 'fine' ? 'border-emerald-300 bg-emerald-50/60' : tone === 'worse' ? 'border-rose-300 bg-rose-50/60' : 'border-transparent'
  return (
    <div ref={setNodeRef} className={`rounded-lg border-2 ${tone ? 'border-dashed p-2' : ''} ${colours} ${isOver ? 'ring-2 ring-neutral-400' : ''}`}>
      {title && <p className="mb-1 text-sm font-semibold">{title}</p>}
      {children.length ? <div className="grid grid-cols-3 gap-1.5 min-[400px]:grid-cols-5">{children}</div> : <p className="py-3 text-center text-xs text-neutral-500">{empty}</p>}
    </div>
  )
}

const listOf = (qualities: Set<Quality>) => {
  const names = [...qualities].map((q) => QUALITY_NAMES[q])
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] ?? ''
}

/** What the sorting says: what the picture needs, and what it can do without. */
function Matters({ sort }: { sort: Partial<Record<WhatIf, Verdict>> }) {
  const { matters, free } = qualitiesFrom(sort)
  if (!matters.size && !free.size) return null
  return (
    <div className="mt-3 rounded-lg bg-neutral-50 p-3 text-sm">
      {matters.size > 0 && <p><span className="font-semibold">It needs</span> {listOf(matters)}.</p>}
      {free.size > 0 && <p className="mt-1"><span className="font-semibold">It can do without</span> {listOf(free)}.</p>}
      <p className="mt-1 text-xs text-neutral-500">Use on my picture copies what it needs closely and keeps more of your picture elsewhere.</p>
    </div>
  )
}

/**
 * The picture changed in one way each, small; a tap shows it large instead of the picture.
 * Each can be put into "Looks fine" or "Looks worse", with the buttons or by dragging.
 */
export function WhatIfPreviews({ pictureKey, image, source, passport, chosen, onOpen }: { pictureKey: string; image: HTMLImageElement; source: string; passport: VisualPassport; chosen: IfChoice[]; onOpen: (kind: IfChoice) => void }) {
  // The last change chosen is the one the buttons sort.
  const active = [...chosen].reverse().find((entry): entry is WhatIf => entry !== 'original') ?? null
  const choices = WHAT_IFS.filter(({ key }) => key !== 'no-accents' || passport.accents.length > 0)
  const previews = useMemo(
    () => choices.map((choice) => ({ ...choice, url: renderWhatIf(image, choice.key, passport, 220).toDataURL('image/jpeg', 0.8) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [image, passport],
  )
  const [sort, setSort] = useState(() => readSort(pictureKey))
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  )

  function place(kind: WhatIf, zone: Zone) {
    setSort((current) => {
      const next = { ...current }
      if (zone === 'list') delete next[kind]
      else next[kind] = zone
      localStorage.setItem(sortKey(pictureKey), JSON.stringify(next))
      return next
    })
  }

  function dropped(event: DragEndEvent) {
    if (event.over) place(event.active.id as WhatIf, event.over.id as Zone)
  }

  const tiles = (zone: Zone) => previews
    .filter(({ key }) => (sort[key] ?? 'list') === zone)
    .map(({ key, label, url }) => <WhatIfTile key={key} id={key} label={label} url={url} active={chosen.includes(key)} onOpen={() => onOpen(key)} />)
  const shown = WHAT_IFS.find(({ key }) => key === active)
  const shownZone: Zone | null = active ? sort[active] ?? 'list' : null
  const choice = (zone: Zone, label: string, style: string) => (
    <button type="button" onClick={() => active && place(active, zone)} className={`flex-1 rounded-lg px-3 py-2 text-sm font-semibold ${style}`}>{label}</button>
  )

  return (
    <div className="rounded-lg border border-neutral-200 bg-white p-3">
      <DndContext sensors={sensors} onDragEnd={dropped}>
        <div>
          <DropZone id="list">{[
            <button key="original" type="button" aria-pressed={chosen.includes('original')} onClick={() => onOpen('original')} title="Show the picture: original" className={`flex flex-col items-center gap-1 rounded-md p-0.5 ${chosen.includes('original') ? 'bg-emerald-50 ring-2 ring-emerald-700' : 'hover:bg-neutral-100'}`}>
              <img src={source} alt="" className="pointer-events-none block aspect-[var(--tile)] w-full rounded object-cover" style={{ '--tile': `${image.naturalWidth} / ${image.naturalHeight}` } as React.CSSProperties} draggable={false} />
              <span className="text-center text-[11px] font-semibold leading-tight text-neutral-700">Original</span>
            </button>,
            ...tiles('list'),
          ]}</DropZone>
          <p className="mt-1 text-xs text-neutral-500">Pick two to see them side by side.</p>
        </div>
        {shown && (
          <div className="mt-2 rounded-lg bg-neutral-50 p-2">
            <div className="flex gap-2">
              {shownZone !== 'fine' && choice('fine', 'Looks fine', 'bg-emerald-700 text-white hover:bg-emerald-800')}
              {shownZone !== 'worse' && choice('worse', 'Looks worse', 'bg-rose-600 text-white hover:bg-rose-700')}
              {shownZone !== 'list' && choice('list', 'Back to the list', 'border border-neutral-300 bg-white text-neutral-700 hover:border-neutral-400')}
            </div>
          </div>
        )}
        <div className="mt-3 grid gap-2">
          <DropZone id="fine" title="Looks fine" tone="fine" empty="Drag here, or tap a picture and press Looks fine.">{tiles('fine')}</DropZone>
          <DropZone id="worse" title="Looks worse" tone="worse" empty="Drag here, or tap a picture and press Looks worse.">{tiles('worse')}</DropZone>
        </div>
        <Matters sort={sort} />
      </DndContext>
    </div>
  )
}

/**
 * Hiding parts of the picture: tap a patch or draw round an area. Each version can be saved, then
 * the picture is started again. Any two of the saved versions and the original can be seen large.
 */
export function HideParts({ source, image, scheme, hiding, parts, saved, chosen, onToggle, onSave, onDelete, onHiding, onUndo, onShowAll }: { source: string; image: HTMLImageElement; scheme: SchemeMap; hiding: boolean; parts: HiddenPart[]; saved: HiddenPart[][]; chosen: Chosen[]; onToggle: (key: Chosen) => void; onSave: () => void; onDelete: (n: number) => void; onHiding: () => void; onUndo: () => void; onShowAll: () => void }) {
  const thumbnails = useMemo(() => saved.map((version) => renderHidden(image, scheme, version, 220).toDataURL('image/jpeg', 0.8)), [saved, image, scheme])
  const current = JSON.stringify(parts)
  const plain = 'flex-1 rounded-lg border border-neutral-300 px-3 py-2 text-sm font-semibold text-neutral-700 hover:border-neutral-400'
  const tile = (key: Chosen, url: string, label: string) => {
    const on = chosen.includes(key)
    return (
      <button type="button" aria-pressed={on} onClick={() => onToggle(key)} title="Show large; pick two to compare" className={`flex w-full flex-col items-center gap-1 rounded-md p-0.5 ${on ? 'bg-emerald-50 ring-2 ring-emerald-700' : 'hover:bg-neutral-100'}`}>
        <img src={url} alt="" className="block w-full rounded" draggable={false} />
        <span className="text-[11px] text-neutral-600">{label}</span>
      </button>
    )
  }
  return (
    <div className="mt-2 rounded-lg border border-neutral-200 bg-white p-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold">Hide parts</p>
          <p className="text-xs text-neutral-500">{hiding ? 'Draw round an area on the picture, or tap a patch.' : 'Take parts away and see if the picture still works.'}</p>
        </div>
        <button type="button" aria-pressed={hiding} onClick={onHiding} className={`shrink-0 rounded-lg px-3 py-2 text-sm font-semibold ${hiding ? 'bg-emerald-700 text-white hover:bg-emerald-800' : 'border border-neutral-300 text-neutral-800 hover:border-neutral-400'}`}>
          {hiding ? 'Done' : 'Start'}
        </button>
      </div>
      {parts.length > 0 && (
        <div className="mt-2 grid grid-cols-3 gap-2">
          <button type="button" onClick={onUndo} className={plain}>Undo</button>
          <button type="button" disabled={saved.some((version) => JSON.stringify(version) === current)} onClick={onSave} className="flex-1 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">Save</button>
          <button type="button" onClick={onShowAll} className={plain}>Start again</button>
        </div>
      )}
      {saved.length > 0 && (
        <div className="mt-3">
          <p className="mb-1 text-sm font-semibold">Saved versions</p>
          <p className="mb-1 text-xs text-neutral-500">Pick two to see them large side by side.</p>
          <div className="grid grid-cols-3 gap-1.5 min-[400px]:grid-cols-5">
            <div>{tile('original', source, 'Original')}</div>
            {thumbnails.map((url, n) => (
              <div key={n} className="relative">
                {tile(n, url, `Version ${n + 1}`)}
                <button type="button" aria-label={`Delete version ${n + 1}`} onClick={() => onDelete(n)} className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-sm leading-none text-white hover:bg-black/80">×</button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/** The places the eye is likely to visit, numbered in order. */
function EyePath({ source, extras }: { source: string; extras: VisualExtras }) {
  const stops = extras.eye
  return (
    <div className="relative mx-auto mt-2 w-fit">
      <img src={source} alt="" className="block max-h-56 max-w-full rounded" draggable={false} />
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
        <polyline points={stops.map((stop) => `${stop.x * 100},${stop.y * 100}`).join(' ')} fill="none" stroke="#fff" strokeWidth={0.8} strokeDasharray="2 1.5" vectorEffect="non-scaling-stroke" />
      </svg>
      {stops.map((stop, n) => (
        <span
          key={n}
          className="absolute flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-emerald-600 text-xs font-bold text-white ring-2 ring-white"
          style={{ left: `${stop.x * 100}%`, top: `${stop.y * 100}%`, opacity: 0.55 + stop.strength * 0.45 }}
        >
          {n + 1}
        </span>
      ))}
    </div>
  )
}

/** One of the extra blocks: where the eye goes, the silhouette, or the edges. */
export function ExtraSections({ source, extras, part }: { source: string; extras: VisualExtras; part: 'eye' | 'silhouette' | 'edges' }) {
  const { silhouette, edges } = extras
  if (part === 'eye') {
    return (
      <section>
        <h2 className="mb-2 text-lg font-bold">Focus</h2>
          <Card title="Where the eye goes" value={`${extras.eye.length} ${extras.eye.length === 1 ? 'stop' : 'stops'}`} note="First, second and third place that draws the eye">
            <EyePath source={source} extras={extras} />
          </Card>
      </section>
    )
  }
  if (part === 'silhouette') {
    return (
      <section>
        <h2 className="mb-2 text-lg font-bold">Silhouette</h2>
          <Card title="Silhouette" value={silhouette.label} note={silhouette.note}>
            <img src={silhouette.url} alt="The main shapes of the picture as flat dark patches" className="mx-auto mt-2 block max-h-56 max-w-full rounded border border-neutral-200" draggable={false} />
          </Card>
      </section>
    )
  }
  return (
      <section>
        <h2 className="mb-2 text-lg font-bold">Edges</h2>
        <Card title="Edges of the main shape" value={edges.label}>
          <img src={edges.url} alt="Hard, soft and lost edges of the main shape" className="mx-auto mt-2 block max-h-64 max-w-full rounded" draggable={false} />
          <div className="mt-2 grid grid-cols-3 gap-2 text-sm">
            {[['Hard', edges.hard, '#ef4444'], ['Soft', edges.soft, '#38bdf8'], ['Lost', edges.lost, '#facc15']].map(([label, share, color]) => (
              <div key={label as string} className="flex items-center gap-1.5">
                <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: color as string }} />
                <span>{label as string} <span className="text-neutral-500">{percent(share as number)}</span></span>
              </div>
            ))}
          </div>
          <p className="mt-1 text-xs text-neutral-500">Lost: the shape melts into the background there.</p>
        </Card>
      </section>
  )
}

/** The sample's colours and tones put on the painter's own photo or sketch, with its scheme and recipes. */
// The painter's own picture for each sample is kept on this device, so it is there after a reload.
const OWN_DB = 'outfeeder-own-pictures'
function ownStore<T>(mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    const request = indexedDB.open(OWN_DB, 1)
    request.onupgradeneeded = () => request.result.createObjectStore('pictures')
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      const done = act(db.transaction('pictures', mode).objectStore('pictures'))
      done.onsuccess = () => { resolve(done.result); db.close() }
      done.onerror = () => { reject(done.error); db.close() }
    }
  })
}
const readCandidates = (key: string) => ownStore<Blob[] | undefined>('readonly', (store) => store.get(`${key}:candidates`) as IDBRequest<Blob[] | undefined>)
const saveCandidates = (key: string, files: Blob[]) => ownStore('readwrite', (store) => store.put(files, `${key}:candidates`))

function loadImage(file: Blob) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = reject
    image.src = URL.createObjectURL(file)
  })
}

/**
 * Reference photos measured against the sample: which is closest in silhouette, colours, light,
 * composition and accents. What the What if sorting says the sample needs counts double.
 */
export function ClosestSection({ pictureKey, image, passport, onUse }: { pictureKey: string; image: HTMLImageElement; passport: VisualPassport; onUse: (file: Blob) => void }) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [files, setFiles] = useState<Blob[] | null>(null)
  const [scores, setScores] = useState<{ file: Blob; url: string; score: Likeness }[]>([])
  const [working, setWorking] = useState(false)
  const sampleShape = useMemo(() => sampleSilhouette(image), [image])

  useEffect(() => {
    let active = true
    readCandidates(pictureKey).then((saved) => { if (active) setFiles(saved ?? []) }).catch(() => { if (active) setFiles([]) })
    return () => { active = false }
  }, [pictureKey])

  useEffect(() => {
    if (!files) return
    let active = true
    void (async () => {
      setWorking(true)
      const { matters } = qualitiesFrom(readSort(pictureKey))
      const next: { file: Blob; url: string; score: Likeness }[] = []
      for (const file of files) {
        try {
          const candidate = await loadImage(file)
          if (!active) return
          next.push({ file, url: candidate.src, score: likeness(image, passport, candidate, matters) })
        } catch (cause) {
          console.error('Could not measure a reference photo', cause)
        }
        await new Promise((resolve) => window.setTimeout(resolve, 0))
      }
      if (!active) return
      setScores(next.sort((p, q) => q.score.total - p.score.total))
      setWorking(false)
    })()
    return () => { active = false }
  }, [files, image, passport, pictureKey])

  function add(event: React.ChangeEvent<HTMLInputElement>) {
    const added = [...(event.target.files ?? [])]
    event.target.value = ''
    if (!added.length) return
    const next = [...(files ?? []), ...added]
    setFiles(next)
    void saveCandidates(pictureKey, next).catch((cause) => console.error('Could not keep the reference photos', cause))
  }

  function remove(file: Blob) {
    const next = (files ?? []).filter((entry) => entry !== file)
    setFiles(next)
    void saveCandidates(pictureKey, next).catch((cause) => console.error('Could not keep the reference photos', cause))
  }

  return (
    <section>
      <h2 className="mb-2 text-lg font-bold">Which is closest</h2>
      <div className="rounded-lg border border-neutral-200 bg-white p-3">
        <p className="text-xs text-neutral-500">Add photos to choose from: they are put in order of how close they are to this picture, the silhouette first.</p>
        <button type="button" onClick={() => fileRef.current?.click()} className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-3 py-2.5 font-semibold text-white hover:bg-emerald-800">
          <ImagePlus size={18} /> Add photos
        </button>
        <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={add} />
        {working && <p className="mt-2 text-sm text-neutral-500">Comparing…</p>}
        {scores.length > 0 && (
          <ul className="mt-3 space-y-2">
            {scores.map(({ file, url, score }, n) => (
              <li key={url} className={`rounded-lg border p-2 ${n === 0 ? 'border-emerald-600 bg-emerald-50/50' : 'border-neutral-200'}`}>
                <div className="flex gap-2">
                  <img src={url} alt="" className="h-24 w-20 shrink-0 rounded object-cover" draggable={false} />
                  <div className="flex shrink-0 flex-col gap-1">
                    <img src={score.silhouette} alt="Its silhouette" className="h-11 w-9 rounded border border-neutral-200 object-contain" draggable={false} />
                    <img src={sampleShape} alt="The sample's silhouette" title="This picture's silhouette" className="h-11 w-9 rounded border border-neutral-200 object-contain opacity-60" draggable={false} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-semibold">{n === 0 ? 'Closest' : `#${n + 1}`}</span>
                      <span className="text-sm font-semibold">{percent(score.total)}</span>
                    </div>
                    <ul className="mt-1 space-y-0.5">
                      {score.parts.map((part) => (
                        <li key={part.key} className="flex items-center gap-1.5 text-[11px] text-neutral-600">
                          <span className="w-20 shrink-0">{part.label}</span>
                          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-neutral-200"><span className="block h-full bg-emerald-600" style={{ width: percent(part.value) }} /></span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
                <div className="mt-2 flex gap-2">
                  <button type="button" onClick={() => onUse(file)} className="flex-1 rounded-lg border border-emerald-700 px-3 py-1.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-50">Use on my picture</button>
                  <button type="button" onClick={() => remove(file)} className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm font-semibold text-neutral-600 hover:border-neutral-400">Remove</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}

const readOwn = (key: string) => ownStore<Blob | undefined>('readonly', (store) => store.get(key) as IDBRequest<Blob | undefined>)
const saveOwn = (key: string, file: Blob) => ownStore('readwrite', (store) => store.put(file, key))

export function TransferSection({ pictureKey, image, passport, colors, incoming, onAddPaints }: { incoming?: Blob | null; pictureKey: string; image: HTMLImageElement; passport: VisualPassport; colors: PaletteColor[]; onAddPaints: () => void }) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [result, setResult] = useState<{ url: string; scheme: SchemeMap; bySilhouette: boolean; matters: Set<Quality>; free: Set<Quality> } | null>(null)
  const [working, setWorking] = useState(false)
  const [failed, setFailed] = useState(false)
  const [picked, setPicked] = useState<number | null>(null)
  const highlight = useMemo(() => (result && picked !== null ? schemeHighlight(result.scheme, picked) : null), [result, picked])

  // The picture opened for this sample before comes back.
  useEffect(() => {
    let active = true
    readOwn(pictureKey).then((file) => { if (active && file) show(file) }).catch((cause) => console.error('Could not read your saved picture', cause))
    return () => { active = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pictureKey])

  // A picture chosen in "Which is closest" comes here to be used.
  useEffect(() => {
    if (!incoming) return
    void saveOwn(pictureKey, incoming).catch((cause) => console.error('Could not keep your picture', cause))
    show(incoming)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incoming])

  function open(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    void saveOwn(pictureKey, file).catch((cause) => console.error('Could not keep your picture', cause))
    show(file)
  }

  function show(file: Blob) {
    setFailed(false)
    setWorking(true)
    setPicked(null)
    const own = new Image()
    own.onload = () => {
      window.setTimeout(() => {
        const qualities = qualitiesFrom(readSort(pictureKey))
        const { canvas, bySilhouette } = transferLook(own, image, passport, qualities)
        const url = canvas.toDataURL('image/jpeg', 0.92)
        URL.revokeObjectURL(own.src)
        const changed = new Image()
        changed.onload = () => {
          const scheme = buildScheme(changed, colors.map((color, n) => ({ hex: color.hex, accent: n >= passport.palette.length })))
          setResult({ url, scheme, bySilhouette, ...qualities })
          setWorking(false)
        }
        changed.src = url
      }, 30)
    }
    own.onerror = () => { setWorking(false); setFailed(true) }
    own.src = URL.createObjectURL(file)
  }

  function pick(event: React.MouseEvent<HTMLImageElement>) {
    if (!result) return
    const box = event.currentTarget.getBoundingClientRect()
    const index = schemeColorAt(result.scheme, (event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height)
    setPicked((current) => (current === index ? null : index))
  }

  return (
    <section id="use-on-my-picture" className="scroll-mt-28">
      <h2 className="mb-2 text-lg font-bold">Use on my picture</h2>
      <div className="rounded-lg border border-neutral-200 bg-white p-3">
        <p className="text-xs text-neutral-500">Open your own photo or sketch: it takes the colours, tones and accents of this picture, and you get its scheme with recipes.</p>
        <button type="button" onClick={() => fileRef.current?.click()} disabled={working} className="mt-2 flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-700 px-3 py-2.5 font-semibold text-white hover:bg-emerald-800 disabled:opacity-60">
          <ImagePlus size={18} /> {working ? 'Working…' : result ? 'Open another picture' : 'Open my photo or sketch'}
        </button>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={open} />
        {failed && <p role="alert" className="mt-2 text-sm text-red-700">Couldn’t open this picture.</p>}
        {result && (
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <img src={result.url} alt="Your picture in the colours of this one" className="block w-full rounded-md" draggable={false} />
            <div className="relative">
              <img src={result.scheme.url} alt="Scheme of your picture" onClick={pick} title="Tap a place to see its colour and how to mix it" className="block w-full cursor-crosshair rounded-md" draggable={false} />
              {highlight && <img src={highlight} alt="" className="pointer-events-none absolute inset-0 h-full w-full rounded-md" />}
            </div>
          </div>
        )}
        {result && (
          <p className="mt-2 text-sm">
            {result.bySilhouette
              ? 'Your main shape took the colours and tones of the main shape here, and the background those of the background.'
              : 'No clear main shape was found, so the whole picture took the colours and tones of this one.'}
          </p>
        )}

        {result && picked !== null && colors[picked] && <div className="mt-2"><RecipeFor key={colors[picked].hex} hex={colors[picked].hex} onAddPaints={onAddPaints} /></div>}
        {result && picked === null && <p className="mt-2 text-xs text-neutral-500">Tap the scheme to see a colour and how to mix it.</p>}
      </div>
    </section>
  )
}

// Measured once per picture, so the taste is quick to show again.
const measured = new Map<string, VisualPassport>()

/** What the saved pictures have in common. */
export function TastePanel({ pictures }: { pictures: { id: string; url: () => Promise<string> }[] }) {
  const [taste, setTaste] = useState<Taste | null>(null)
  const [done, setDone] = useState(0)

  useEffect(() => {
    let active = true
    void (async () => {
      const passports: VisualPassport[] = []
      for (const picture of pictures) {
        let passport = measured.get(picture.id)
        if (!passport) {
          try {
            const url = await picture.url()
            const image = await new Promise<HTMLImageElement>((resolve, reject) => {
              const loaded = new Image()
              loaded.crossOrigin = 'anonymous'
              loaded.onload = () => resolve(loaded)
              loaded.onerror = reject
              loaded.src = url
            })
            passport = analyzePicture(image)
            measured.set(picture.id, passport)
          } catch (cause) {
            console.error('Could not measure a picture for the taste', cause)
          }
        }
        if (!active) return
        if (passport) passports.push(passport)
        setDone((value) => value + 1)
        // Let the page breathe between pictures.
        await new Promise((resolve) => window.setTimeout(resolve, 0))
      }
      if (active) setTaste(findTaste(passports))
    })()
    return () => { active = false }
  }, [pictures])

  if (!taste) return <p className="py-6 text-center text-neutral-600">Measuring pictures… {done} of {pictures.length}</p>
  return (
    <div className="mx-auto max-w-xl space-y-3">
      <div className="flex items-center gap-2">
        <Sparkles size={20} className="text-emerald-700" />
        <h2 className="text-lg font-bold">Your taste</h2>
        <span className="text-sm text-neutral-500">from {taste.pictures} pictures</span>
      </div>
      <div>
        <p className="mb-1 text-sm text-neutral-600">Colours that come back</p>
        <div className="flex h-10 gap-[2px] overflow-hidden rounded-lg">
          {taste.colours.map((color) => <span key={color.hex} title={color.hex} style={{ background: color.hex, flexGrow: color.share, flexBasis: 0 }} />)}
        </div>
      </div>
      <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-white">
        {taste.traits.map((trait) => (
          <li key={trait.title} className="flex items-center gap-3 px-3 py-2 text-sm">
            <span className="w-28 shrink-0 text-neutral-600">{trait.title}</span>
            <span className="flex-1 font-semibold">{trait.value}</span>
            <span className="flex w-24 items-center gap-1.5">
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-neutral-200"><span className="block h-full bg-emerald-600" style={{ width: percent(trait.count / taste.pictures) }} /></span>
              <span className="w-9 text-right text-xs text-neutral-500">{trait.count}/{taste.pictures}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-neutral-500">The higher in the list, the more of your pictures share it.</p>
    </div>
  )
}
