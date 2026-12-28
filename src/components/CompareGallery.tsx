import { useEffect, useState } from 'react'
import { DndContext, KeyboardSensor, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core'
import type { DragEndEvent } from '@dnd-kit/core'
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical } from 'lucide-react'
import { analyzePicture, buildScheme } from '../lib/visualAnalysis'
import type { PaletteColor } from '../lib/visualAnalysis'
import { sampleSilhouette } from '../lib/visualExtras'

export interface GalleryPicture { id: string; url: () => Promise<string> }

interface Row { picture: string; palette: PaletteColor[]; accents: PaletteColor[]; silhouette: string; scheme: string }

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

async function measure(picture: GalleryPicture): Promise<Row> {
  const known = rows.get(picture.id)
  if (known) return known
  const url = await picture.url()
  const image = await loadImage(url)
  const passport = analyzePicture(image)
  const colors = [...passport.palette, ...passport.accents]
  const row: Row = {
    picture: url,
    palette: passport.palette,
    accents: passport.accents,
    silhouette: sampleSilhouette(image),
    scheme: buildScheme(image, colors.map((color, n) => ({ hex: color.hex, accent: n >= passport.palette.length })), 360).url,
  }
  rows.set(picture.id, row)
  return row
}

const COLUMNS = ['Picture', 'Colours', 'Silhouette', 'Scheme']
const ROW_GRID = 'grid grid-cols-[1.75rem_repeat(4,minmax(0,1fr))] gap-2'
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
export function CompareGallery({ pictures, onOpen }: { pictures: GalleryPicture[]; onOpen: (id: string) => void }) {
  const [measured, setMeasured] = useState<Record<string, Row | 'failed'>>(() => Object.fromEntries(pictures.flatMap((p) => (rows.has(p.id) ? [[p.id, rows.get(p.id)!]] : []))))

  useEffect(() => {
    let active = true
    void (async () => {
      for (const picture of pictures) {
        if (rows.has(picture.id)) {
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

  return (
    <div className="overflow-x-auto">
      <div className="min-w-[38rem]">
        <div className={`${ROW_GRID} sticky top-0 z-[2] bg-[#faf9f7] py-1 text-sm font-semibold text-neutral-700`}>
          <span />
          {COLUMNS.map((name) => <span key={name}>{name}</span>)}
        </div>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={end}>
          <SortableContext items={sorted.map((picture) => picture.id)} strategy={verticalListSortingStrategy}>
            <div className="space-y-2">
              {sorted.map((picture) => <CompareRow key={picture.id} id={picture.id} row={measured[picture.id]} onOpen={() => onOpen(picture.id)} />)}
            </div>
          </SortableContext>
        </DndContext>
      </div>
    </div>
  )
}

function CompareRow({ id, row, onOpen }: { id: string; row: Row | 'failed' | undefined; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id })
  const cell = 'flex h-40 items-center justify-center overflow-hidden rounded-lg border border-neutral-200 bg-white sm:h-56'
  return (
    <div
      ref={setNodeRef}
      data-row={id}
      className={`${ROW_GRID} relative ${isDragging ? 'z-[1] rounded-lg bg-[#faf9f7] opacity-90 shadow-lg' : ''}`}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        {...attributes}
        {...listeners}
        title="Move this row"
        aria-label="Move this row"
        className="flex cursor-grab touch-none items-center justify-center rounded-md text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 active:cursor-grabbing"
      >
        <GripVertical size={18} />
      </button>
      {!row || row === 'failed' ? (
        <div className={`${cell} col-span-4 text-sm text-neutral-500`}>{row === 'failed' ? 'Could not measure this picture.' : 'Measuring…'}</div>
      ) : (
        <>
          <button type="button" onClick={onOpen} title="Break down this picture" className={`${cell} hover:border-neutral-400`}>
            <img src={row.picture} alt="" className="max-h-full max-w-full object-contain" draggable={false} />
          </button>
          <div className={`${cell} flex-col items-stretch justify-stretch gap-[2px] border-0 bg-transparent`} aria-label="Colours">
            {[...row.palette, ...row.accents].map((color, n) => {
              const accent = n >= row.palette.length
              return <span key={color.hex + n} title={`${color.hex}${accent ? ' · accent' : ''}`} style={{ background: color.hex, flexGrow: accent ? 0 : color.share, flexBasis: accent ? 10 : 0 }} className="min-h-[3px] rounded-sm" />
            })}
          </div>
          <div className={cell}>
            <img src={row.silhouette} alt="Silhouette" className="max-h-full max-w-full object-contain" draggable={false} />
          </div>
          <div className={cell}>
            <img src={row.scheme} alt="Scheme" className="max-h-full max-w-full object-contain" draggable={false} />
          </div>
        </>
      )}
    </div>
  )
}
