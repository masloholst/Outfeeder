import { useEffect, useRef, useState } from 'react'
import { DndContext, KeyboardSensor, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core'
import type { DragEndEvent } from '@dnd-kit/core'
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ChevronLeft, ChevronRight, GripVertical, Trash2 } from 'lucide-react'
import { analyzePicture, buildScheme } from '../lib/visualAnalysis'
import type { PaletteColor, VisualPassport } from '../lib/visualAnalysis'
import { analyzeExtras, sampleSilhouette, setShapeTaps } from '../lib/visualExtras'
import { tapsOf } from '../lib/silhouetteTaps'
import type { VisualExtras } from '../lib/visualExtras'
import { ColorWheel, CompositionMap, ToneHistogram } from './VisualView'

export interface GalleryPicture { id: string; url: () => Promise<string> }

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
const isCurrent = (id: string) => rows.has(id) && rows.get(id)!.tap === JSON.stringify(tapsOf(id))

async function measure(picture: GalleryPicture): Promise<Row> {
  const tap = tapsOf(picture.id)
  const known = rows.get(picture.id)
  if (known && known.tap === JSON.stringify(tap)) return known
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
    tap: JSON.stringify(tap),
  }
  rows.set(picture.id, row)
  return row
}

const COLUMNS = ['Picture', 'Colours', 'Scheme', 'Silhouette', 'Colour wheel', 'Light and dark', 'Visual weight', 'Detail', 'Edges', 'Lines', 'Symmetry ↔', 'Symmetry ↕', 'In short']
const ROW_GRID = 'grid gap-1.5'
const ROW_COLUMNS = { gridTemplateColumns: `1.5rem repeat(${COLUMNS.length}, 9rem)` }
const ORDER_KEY = 'outfeeder:compare-order'

function readOrder(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(ORDER_KEY) ?? '[]')
    return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

/** Every picture in a row of its own, with its colours, silhouette and scheme next to it, to see what they share. */
export function CompareGallery({ pictures, onOpen, onDelete }: { pictures: GalleryPicture[]; onOpen: (id: string) => void; onDelete?: (id: string) => void }) {
  const [measured, setMeasured] = useState<Record<string, Row | 'failed'>>(() => Object.fromEntries(pictures.flatMap((p) => (isCurrent(p.id) ? [[p.id, rows.get(p.id)!]] : []))))

  useEffect(() => {
    let active = true
    void (async () => {
      for (const picture of pictures) {
        if (isCurrent(picture.id)) {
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
  const rank = (id: string) => order.indexOf(id)
  const sorted = [...pictures].sort((a, b) => rank(a.id) - rank(b.id))

  function end({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return
    const ids = sorted.map((picture) => picture.id)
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
          <SortableContext items={sorted.map((picture) => picture.id)} strategy={verticalListSortingStrategy}>
            <div className="space-y-2">
              {sorted.map((picture) => <CompareRow key={picture.id} id={picture.id} row={measured[picture.id]} onOpen={() => onOpen(picture.id)} onDelete={onDelete && (() => onDelete(picture.id))} />)}
            </div>
          </SortableContext>
        </DndContext>
      </div>
    </div>
    </div>
  )
}

function CompareRow({ id, row, onOpen, onDelete }: { id: string; row: Row | 'failed' | undefined; onOpen: () => void; onDelete?: () => void }) {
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
        <div className={`${cell} col-span-full text-sm text-neutral-500`} style={{ gridColumn: `2 / span ${COLUMNS.length}` }}>{row === 'failed' ? 'Could not measure this picture.' : 'Measuring…'}</div>
      ) : (
        <>
          <button type="button" onClick={onOpen} title="Break down this picture" className={`${cell} sticky left-6 z-[1] hover:border-neutral-400`}>
            <img src={row.picture} alt="" className="max-h-full max-w-full object-contain" draggable={false} />
          </button>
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
          <div className={`${cell} flex-col items-stretch`} title={`${row.passport.brightness.label}, ${row.passport.contrast.label.toLowerCase()} contrast`}>
            <ToneHistogram histogram={row.passport.histogram} />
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
          <div className={`${cell} flex-col items-start justify-center gap-0.5 px-2 text-[11px] leading-tight text-neutral-700`}>
            <span><b>{row.passport.harmony.split(':')[0]}</b></span>
            <span>{row.passport.temperature.label}, {row.passport.saturation.label.toLowerCase()}</span>
            <span>{row.passport.brightness.label}, {row.passport.contrast.label.toLowerCase()} contrast</span>
            <span>{row.passport.detail.label} detail</span>
            <span>{row.extras.silhouette.label} silhouette</span>
            <span>Edges {row.extras.edges.label.toLowerCase()}</span>
          </div>
        </>
      )}
    </div>
  )
}
