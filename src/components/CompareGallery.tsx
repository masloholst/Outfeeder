import { useEffect, useRef, useState } from 'react'
import { DndContext, KeyboardSensor, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core'
import type { DragEndEvent } from '@dnd-kit/core'
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ChevronLeft, ChevronRight, GripVertical, Star, Trash2 } from 'lucide-react'
import { analyzePicture, buildScheme } from '../lib/visualAnalysis'
import type { PaletteColor, VisualPassport } from '../lib/visualAnalysis'
import { analyzeExtras, sampleSilhouette, setShapeTaps } from '../lib/visualExtras'
import { tapsOf } from '../lib/silhouetteTaps'
import { ORDER_KEY, orderedSections, readOrder } from '../lib/compareOrder'
import type { VisualExtras } from '../lib/visualExtras'
import { readCachedRows, saveCachedRow } from '../lib/compareCache'
import { loadReferences, readReferences, writeReferences } from '../lib/compareReferences'
import { scoreSketch } from '../lib/sketchScore'
import type { SketchScore } from '../lib/sketchScore'
import { ColorWheel, CompositionMap } from './VisualView'

/** version changes when the picture itself changes, as a masterpiece does. */
/** thumb: a light copy, enough for the small cell, used when the measures are already saved. */
export interface GalleryPicture { id: string; url: () => Promise<string>; thumb?: () => Promise<string>; version?: string }

interface Row { picture: string; palette: PaletteColor[]; accents: PaletteColor[]; silhouette: string; scheme: string; passport: VisualPassport; extras: VisualExtras; tap: string }

// Measured once per picture while the page is open.
const rows = new Map<string, Row>()

function loadImage(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.onload = () => resolve(image)
    image.onerror = reject
    image.src = url
  })
}

/** Measured already, with the figure the painter last pointed at. */
const stamp = (picture: GalleryPicture) => JSON.stringify([tapsOf(picture.id), picture.version ?? ''])
const isCurrent = (picture: GalleryPicture) => rows.has(picture.id) && rows.get(picture.id)!.tap === stamp(picture)

async function measure(picture: GalleryPicture): Promise<Row> {
  const tap = tapsOf(picture.id)
  const known = rows.get(picture.id)
  if (known && known.tap === stamp(picture)) return known
  const url = await picture.url()
  const image = await loadImage(url)
  setShapeTaps(image, tap)
  const passport = analyzePicture(image)
  const colors = [...passport.palette, ...passport.accents]
  const row: Row = {
    picture: url,
    palette: passport.palette,
    accents: passport.accents,
    silhouette: sampleSilhouette(image),
    scheme: buildScheme(image, colors.map((color, n) => ({ hex: color.hex, accent: n >= passport.palette.length })), 360).url,
    passport,
    extras: analyzeExtras(image),
    tap: stamp(picture),
  }
  rows.set(picture.id, row)
  const { picture: _shown, ...kept } = row
  void _shown
  saveCachedRow({ id: picture.id, tap: row.tap, row: kept })
  return row
}

/** Measures saved on this device from the same version of the picture, with a light copy to show. */
async function fromSaved(picture: GalleryPicture, saved: Map<string, { tap: string; row: unknown }>): Promise<Row | null> {
  const entry = saved.get(picture.id)
  if (!entry || entry.tap !== stamp(picture)) return null
  const url = await (picture.thumb ?? picture.url)()
  const row = { ...(entry.row as Omit<Row, 'picture'>), picture: url, tap: entry.tap }
  rows.set(picture.id, row)
  return row
}

const COLUMNS = ['Picture', 'Match', 'Colours', 'Scheme', 'Silhouette', 'Colour wheel', 'Visual weight', 'Detail', 'Edges', 'Lines', 'Symmetry ↔', 'Symmetry ↕']
const ROW_GRID = 'grid gap-1.5'
const ROW_COLUMNS = { gridTemplateColumns: `1.5rem repeat(${COLUMNS.length}, 9rem)` }

/** Every picture in a row of its own, with its colours, silhouette and scheme next to it, to see what they share. */
/** groups: when given, the rows are split under the name of each category, those with none last.
 * A row dragged into another category moves the picture into it (onCategory). */
export function CompareGallery({ pictures, onOpen, onDelete, groups, onCategory }: { pictures: GalleryPicture[]; onOpen: (id: string) => void; onDelete?: (id: string) => void; groups?: { names: string[]; of: Record<string, string> }; onCategory?: (id: string, name: string) => void }) {
  const [shownUrls, setShownUrls] = useState<Record<string, string>>({})
  const [measured, setMeasured] = useState<Record<string, Row | 'failed'>>(() => Object.fromEntries(pictures.flatMap((p) => (isCurrent(p) ? [[p.id, rows.get(p.id)!]] : []))))

  useEffect(() => {
    let active = true
    void (async () => {
      // Everything measured before shows at once; only new or changed pictures are measured.
      // The pictures themselves show at once; their measures follow.
      void Promise.all(pictures.map(async (picture) => {
        if (isCurrent(picture)) return
        const url = await (picture.thumb ?? picture.url)().catch(() => null)
        if (url && active) setShownUrls((current) => ({ ...current, [picture.id]: url }))
      }))
      const saved = await readCachedRows()
      await Promise.all(pictures.map(async (picture) => {
        if (isCurrent(picture)) return
        const row = await fromSaved(picture, saved).catch(() => null)
        if (row && active) setMeasured((current) => ({ ...current, [picture.id]: row }))
      }))
      if (!active) return
      for (const picture of pictures) {
        if (isCurrent(picture)) {
          const row = rows.get(picture.id)!
          setMeasured((current) => (current[picture.id] ? current : { ...current, [picture.id]: row }))
          continue
        }
        try {
          const row = await measure(picture)
          if (!active) return
          setMeasured((current) => ({ ...current, [picture.id]: row }))
        } catch (cause) {
          console.error('Could not measure a picture for the gallery', cause)
          if (active) setMeasured((current) => ({ ...current, [picture.id]: 'failed' }))
        }
        // Let the page breathe between pictures.
        await new Promise((resolve) => window.setTimeout(resolve, 0))
      }
    })()
    return () => { active = false }
  }, [pictures])

  const [order, setOrder] = useState(readOrder)
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  // Rows moved by hand keep their place; new pictures come first, as in the gallery.
  // Starred pictures are the reference of their category: the others are scored against them, best first.
  const [references, setReferences] = useState(readReferences)
  useEffect(() => {
    let active = true
    void loadReferences().then((ids) => { if (active) setReferences(ids) })
    return () => { active = false }
  }, [])
  function toggleReference(id: string) {
    const next = references.includes(id) ? references.filter((entry) => entry !== id) : [...references, id]
    setReferences(next)
    writeReferences(next)
  }
  const rowOf = (id: string) => { const row = measured[id]; return row && row !== 'failed' ? row : null }
  const scores: Record<string, SketchScore | null> = {}
  const sections = orderedSections(pictures, groups, order).map((section) => {
    const refs = section.items.filter((picture) => references.includes(picture.id))
    const refRows = refs.flatMap((picture) => { const row = rowOf(picture.id); return row ? [row] : [] })
    if (!refs.length) return { name: section.name, pictures: section.items, hasReference: false }
    for (const picture of section.items) {
      const row = rowOf(picture.id)
      scores[picture.id] = row && !references.includes(picture.id) ? scoreSketch(row, refRows) : null
    }
    const rest = section.items.filter((picture) => !references.includes(picture.id))
      .sort((a, b) => (scores[b.id]?.overall ?? -1) - (scores[a.id]?.overall ?? -1))
    return { name: section.name, pictures: [...refs, ...rest], hasReference: true }
  })

  function end({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return
    // The rows as they are shown, category after category.
    const ids = sections.flatMap((section) => section.pictures.map((picture) => picture.id))
    if (groups && onCategory) {
      const target = groups.of[String(over.id)] ?? ''
      if (target !== (groups.of[String(active.id)] ?? '')) onCategory(String(active.id), target)
    }
    const next = arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id)))
    setOrder(next)
    localStorage.setItem(ORDER_KEY, JSON.stringify(next))
  }

  // Arrows instead of a scroll bar: each press moves by most of a screen.
  const scroller = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ left: false, right: true })
  const readEdges = () => {
    const box = scroller.current
    if (!box) return
    setEdges({ left: box.scrollLeft > 4, right: box.scrollLeft + box.clientWidth < box.scrollWidth - 4 })
  }
  useEffect(() => {
    readEdges()
    window.addEventListener('resize', readEdges)
    return () => window.removeEventListener('resize', readEdges)
  }, [pictures.length])
  const move = (side: -1 | 1) => {
    const box = scroller.current
    if (box) box.scrollBy({ left: side * Math.max(150, box.clientWidth * 0.75), behavior: 'smooth' })
  }
  const arrow = 'flex h-9 w-9 items-center justify-center rounded-full border border-neutral-300 bg-white text-neutral-800 shadow-sm hover:border-neutral-500 disabled:opacity-30'

  return (
    <div>
      <div className="mb-2 flex justify-end gap-2">
        <button type="button" onClick={() => move(-1)} disabled={!edges.left} title="Scroll left" aria-label="Scroll left" className={arrow}><ChevronLeft size={20} /></button>
        <button type="button" onClick={() => move(1)} disabled={!edges.right} title="Scroll right" aria-label="Scroll right" className={arrow}><ChevronRight size={20} /></button>
      </div>
    <div ref={scroller} onScroll={readEdges} className="overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <div className="w-max">
        <div className={`${ROW_GRID} sticky top-0 z-[2] bg-[#faf9f7] py-1 text-sm font-semibold text-neutral-700`} style={ROW_COLUMNS}>
          <span className="sticky left-0 z-[1] bg-[#faf9f7]" />
          {COLUMNS.map((name, n) => <span key={name} className={`truncate text-xs ${n === 0 ? 'sticky left-6 z-[1] bg-[#faf9f7]' : ''}`}>{name}</span>)}
        </div>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={end}>
          <SortableContext items={sections.flatMap((section) => section.pictures.map((picture) => picture.id))} strategy={verticalListSortingStrategy}>
          {sections.map((section) => (
            <section key={section.name ?? 'all'} aria-label={section.name === null ? undefined : section.name || 'No category'} className={section.name === null ? '' : 'mt-4 first:mt-0'}>
              {section.name !== null && (
                <h3 className="sticky left-0 mb-1.5 inline-block bg-[#faf9f7] pr-2 text-sm font-semibold text-neutral-900">
                  {section.name || 'No category'} <span className="font-normal text-neutral-500">{section.pictures.length}</span>
                </h3>
              )}
                <div className="space-y-2">
                  {section.pictures.map((picture) => <CompareRow key={picture.id} id={picture.id} row={measured[picture.id]} shownUrl={shownUrls[picture.id]} reference={references.includes(picture.id)} hasReference={section.hasReference} score={scores[picture.id] ?? null} onReference={() => toggleReference(picture.id)} onOpen={() => onOpen(picture.id)} onDelete={onDelete && (() => onDelete(picture.id))} />)}
                </div>
            </section>
          ))}
          </SortableContext>
        </DndContext>
      </div>
    </div>
    </div>
  )
}

function CompareRow({ id, row, shownUrl, reference, hasReference, score, onReference, onOpen, onDelete }: { id: string; row: Row | 'failed' | undefined; shownUrl?: string; reference: boolean; hasReference: boolean; score: SketchScore | null; onReference: () => void; onOpen: () => void; onDelete?: () => void }) {
  const [asking, setAsking] = useState(false)
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id })
  // Small cells: what is drawn inside is made to fit, whatever size it has in the breakdown.
  const cell = 'flex h-36 items-center justify-center overflow-hidden rounded-lg border border-neutral-200 bg-white p-1 [&_img]:!mt-0 [&_img]:!max-h-[8.5rem] [&>div]:!mt-0'
  return (
    <div
      ref={setNodeRef}
      data-row={id}
      className={`${ROW_GRID} relative ${isDragging ? 'z-[1] rounded-lg bg-[#faf9f7] opacity-90 shadow-lg' : ''}`}
      style={{ ...ROW_COLUMNS, transform: CSS.Translate.toString(transform), transition }}
    >
      <div className="sticky left-0 z-[1] flex flex-col gap-1 bg-[#faf9f7]">
        <button
          ref={setActivatorNodeRef}
          type="button"
          {...attributes}
          {...listeners}
          title="Move this row"
          aria-label="Move this row"
          className="flex flex-1 cursor-grab touch-none items-center justify-center rounded-md text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 active:cursor-grabbing"
        >
          <GripVertical size={18} />
        </button>
        <button
          type="button"
          aria-pressed={reference}
          aria-label="Use as the reference"
          title={reference ? 'The reference: the other pictures of this group are compared with it' : 'Use as the reference'}
          onClick={onReference}
          className={`flex h-7 items-center justify-center rounded-md ${reference ? 'text-amber-500' : 'text-neutral-400 hover:bg-neutral-100 hover:text-amber-500'}`}
        >
          <Star size={15} fill={reference ? 'currentColor' : 'none'} />
        </button>
        {onDelete && (
          // The first tap asks, the second deletes the picture from Visual.
          <button
            type="button"
            title={asking ? 'Tap again to delete' : 'Delete'}
            aria-label={asking ? 'Tap again to delete this picture' : 'Delete this picture'}
            onClick={() => (asking ? onDelete() : setAsking(true))}
            onBlur={() => setAsking(false)}
            className={`flex h-7 items-center justify-center rounded-md ${asking ? 'bg-red-600 text-white' : 'text-neutral-400 hover:bg-neutral-100 hover:text-red-700'}`}
          >
            <Trash2 size={15} />
          </button>
        )}
      </div>
      {!row || row === 'failed' ? (
        <>
        {shownUrl && (
          <button type="button" onClick={onOpen} title="Break down this picture" className={`${cell} sticky left-6 z-[1] hover:border-neutral-400`}>
            <img src={shownUrl} alt="" className="max-h-full max-w-full object-contain" draggable={false} />
          </button>
        )}
        <div className={`${cell} col-span-full text-sm text-neutral-500`} style={{ gridColumn: `${shownUrl ? 3 : 2} / span ${COLUMNS.length - (shownUrl ? 1 : 0)}` }}>{row === 'failed' ? 'Could not measure this picture.' : 'Measuring…'}</div>
        </>
      ) : (
        <>
          <button type="button" onClick={onOpen} title="Break down this picture" className={`${cell} sticky left-6 z-[1] hover:border-neutral-400`}>
            <img src={row.picture} alt="" className="max-h-full max-w-full object-contain" draggable={false} />
          </button>
          <MatchCell reference={reference} hasReference={hasReference} score={score} cell={cell} />
          <div className={`${cell} flex-col items-stretch justify-stretch gap-[2px] border-0 bg-transparent`} aria-label="Colours">
            {[...row.palette, ...row.accents].map((color, n) => {
              const accent = n >= row.palette.length
              return <span key={color.hex + n} title={`${color.hex}${accent ? ' · accent' : ''}`} style={{ background: color.hex, flexGrow: accent ? 0 : color.share, flexBasis: accent ? 10 : 0 }} className="min-h-[3px] rounded-sm" />
            })}
          </div>
          <div className={cell}>
            <img src={row.scheme} alt="Scheme" className="max-h-full max-w-full object-contain" draggable={false} />
          </div>
          <div className={cell}>
            <img src={row.silhouette} alt="Silhouette" className="max-h-full max-w-full object-contain" draggable={false} />
          </div>
          <div className={`${cell} [&_svg]:h-32 [&_svg]:w-32`} title={row.passport.harmony}>
            <ColorWheel colors={[...row.palette.map((color) => ({ color, accent: false })), ...row.accents.map((color) => ({ color, accent: true }))]} />
          </div>
          <div className={cell} title={row.passport.weightCenter.label}>
            <CompositionMap source={row.picture} passport={row.passport} />
          </div>
          <div className={`${cell} bg-black`} title={`Detail: ${row.passport.detail.label}`}>
            <img src={row.passport.edgeMap} alt="Detail" className="max-h-full max-w-full object-contain" draggable={false} />
          </div>
          <div className={cell} title={`Edges: ${row.extras.edges.label}`}>
            <img src={row.extras.edges.url} alt="Edges" className="max-h-full max-w-full object-contain" draggable={false} />
          </div>
          <div className={`${cell} bg-black`} title={`Lines: ${row.passport.lines.label}`}>
            <img src={row.passport.lineMap} alt="Lines" className="max-h-full max-w-full object-contain" draggable={false} />
          </div>
          <div className={cell} title={`Symmetry: left and right ${Math.round(row.passport.symmetry.leftRight * 100)}%`}>
            <div className="relative h-full w-fit overflow-hidden rounded">
              <img src={row.picture} alt="" className="block h-full max-w-full" draggable={false} />
              <img src={row.picture} alt="" className="absolute inset-0 h-full w-full opacity-50" style={{ transform: 'scaleX(-1)' }} draggable={false} />
            </div>
          </div>
          <div className={cell} title={`Symmetry: top and bottom ${Math.round(row.passport.symmetry.topBottom * 100)}%`}>
            <div className="relative h-full w-fit overflow-hidden rounded">
              <img src={row.picture} alt="" className="block h-full max-w-full" draggable={false} />
              <img src={row.picture} alt="" className="absolute inset-0 h-full w-full opacity-50" style={{ transform: 'scaleY(-1)' }} draggable={false} />
            </div>
          </div>
        </>
      )}
    </div>
  )
}

const MATCH_PARTS = [['silhouette', 'Silhouette'], ['colour', 'Colour'], ['light', 'Light'], ['composition', 'Composition']] as const

/** How close this picture is to the reference of its group, with what differs most. */
function MatchCell({ reference, hasReference, score, cell }: { reference: boolean; hasReference: boolean; score: SketchScore | null; cell: string }) {
  if (reference) {
    return <div className={`${cell} flex-col gap-1 text-xs text-amber-700`}><Star size={22} fill="currentColor" className="text-amber-500" />Reference</div>
  }
  if (!hasReference) {
    return <div className={`${cell} px-2 text-center text-[11px] leading-snug text-neutral-500`}>Star the picture with the feeling you want, to compare the others with it</div>
  }
  if (!score) return <div className={`${cell} text-xs text-neutral-500`}>Measuring…</div>
  return (
    <div className={`${cell} flex-col items-stretch justify-start gap-1 px-2 py-1.5`} aria-label={`Match ${score.overall} of 100`}>
      <div className="flex items-baseline gap-1">
        <span className="text-2xl font-semibold leading-none text-neutral-900">{score.overall}</span>
        <span className="text-[10px] text-neutral-500">of 100</span>
      </div>
      {MATCH_PARTS.map(([key, label]) => (
        <div key={key} className="grid grid-cols-[4.2rem_1fr] items-center gap-1 text-[10px] leading-none text-neutral-600" title={`${label}: ${score[key]} of 100`}>
          <span>{label}</span>
          <span className="h-1.5 overflow-hidden rounded-full bg-neutral-200"><span className="block h-full rounded-full bg-emerald-600" style={{ width: `${score[key]}%` }} /></span>
        </div>
      ))}
      {score.hints.length > 0 && <div className="mt-0.5 text-[10px] leading-tight text-neutral-700">{score.hints.join(' · ')}</div>}
    </div>
  )
}
