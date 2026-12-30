import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, RotateCcw, Sparkles, Trash2, Undo2, X } from 'lucide-react'
import CatLoader from './CatLoader'
import { getErrorMessage } from '../lib/errors'
import { loadOldMasterpiece, removeOldMasterpiece } from '../lib/masterpiece'
import { addMasterpiece, deleteVisual, isMasterpiece, replaceMasterpiece } from '../lib/visuals'
import type { Visual } from '../lib/visuals'

type Point = { x: number; y: number }
/** The part just cut, still loose over the masterpiece: it can be moved, made smaller or larger and turned.
 * x and y are its centre and width and height its own size, in pixels of the masterpiece; angle in radians. */
interface Piece { canvas: HTMLCanvasElement; url: string; x: number; y: number; width: number; height: number; scale: number; angle: number }
// The longest side of a masterpiece, so it stays light enough to save after each part.
const MASTER_SIDE = 2000

function loadImage(url: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = reject
    image.src = url
  })
}

const toBlob = (canvas: HTMLCanvasElement) => new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not draw the masterpiece'))), 'image/png'))

/**
 * Two pictures of a category, large and side by side. Each side can be turned to the next or the
 * previous picture, or to the category's masterpiece: a part drawn around on a picture is added to the
 * masterpiece at the same place, over what is already there.
 */
export default function SideBySide({ list: all, start, category, urlOf, onClose, onDelete, onMasterpiece }: {
  list: Visual[]
  start: [string, string]
  category: string
  urlOf: (visual: Visual) => Promise<string>
  onClose: () => void
  onDelete: (visual: Visual) => void
  /** The masterpiece picture was made, changed (visual) or removed (null; removed holds the one gone). */
  onMasterpiece: (visual: Visual | null, removed?: Visual) => void
}) {
  // The masterpiece is a picture of the category, but it is not turned to like the others.
  const list = all.filter((visual) => !isMasterpiece(visual))
  const masterVisual = useRef<Visual | null>(all.find(isMasterpiece) ?? null)
  // Closing puts a loose part in its place first, so it is saved.
  const closeRef = useRef(onClose)
  useEffect(() => {
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') closeRef.current() }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])

  // Each side shows a picture, by its id, or the masterpiece.
  const [sides, setSides] = useState<string[]>(start)
  const [masterSide, setMasterSide] = useState<number | null>(null)

  // The masterpiece, drawn on a canvas; each change is saved, and the steps of this visit can be undone.
  const canvas = useRef<HTMLCanvasElement | null>(null)
  const [masterUrl, setMasterUrl] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const steps = useRef<Blob[]>([])
  const [canUndo, setCanUndo] = useState(false)
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)
  const [piece, setPiece] = useState<Piece | null>(null)
  const pieceRef = useRef<Piece | null>(null)
  const putPiece = (next: Piece | null) => { pieceRef.current = next; setPiece(next) }

  const show = useCallback((blob: Blob | null) => {
    setMasterUrl((old) => { if (old) URL.revokeObjectURL(old); return blob ? URL.createObjectURL(blob) : null })
  }, [])

  useEffect(() => {
    let active = true
    const found = masterVisual.current
    const opening = found
      ? urlOf(found).then((url) => fetch(url)).then((response) => response.blob())
      : loadOldMasterpiece(category).then((blob) => { if (blob) carryOld.current = true; return blob })
    void opening.then(async (blob) => {
      if (!active) return
      if (blob) {
        const image = await loadImage(URL.createObjectURL(blob))
        const drawn = document.createElement('canvas')
        drawn.width = image.naturalWidth
        drawn.height = image.naturalHeight
        drawn.getContext('2d')!.drawImage(image, 0, 0)
        canvas.current = drawn
        setSize({ width: drawn.width, height: drawn.height })
      } else {
        canvas.current = null
      }
      show(blob)
    }).catch((cause) => {
      console.error('Could not open the masterpiece', cause)
      if (active) setError('Couldn’t open the masterpiece. Please try again.')
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [category, show, urlOf])

  // Saves run one after another, so a quick second change never races the first.
  const saving = useRef<Promise<void>>(Promise.resolve())
  const carryOld = useRef(false)
  const queue = (job: () => Promise<void>) => {
    saving.current = saving.current.then(job).catch((cause) => {
      console.error('Could not save the masterpiece', cause)
      setError(getErrorMessage(cause, 'Couldn’t save the masterpiece. It is shown, but not saved.'))
    })
    return saving.current
  }

  async function keep(drawn: HTMLCanvasElement) {
    const blob = await toBlob(drawn)
    show(blob)
    await queue(async () => {
      const found = masterVisual.current
      const saved = found ? await replaceMasterpiece(found, blob) : await addMasterpiece(blob)
      masterVisual.current = saved
      onMasterpiece(saved)
      if (carryOld.current) { carryOld.current = false; await removeOldMasterpiece(category) }
      setError(null)
    })
  }

  /** The masterpiece is emptied: its picture leaves the gallery. */
  function drop() {
    void queue(async () => {
      const found = masterVisual.current
      if (carryOld.current) { carryOld.current = false; await removeOldMasterpiece(category) }
      if (!found) return
      masterVisual.current = null
      await deleteVisual(found)
      onMasterpiece(null, found)
    })
  }

  /** Draws the loose part into the masterpiece where it is now, and saves. */
  async function settle() {
    const loose = pieceRef.current
    const drawn = canvas.current
    if (!loose || !drawn) return
    putPiece(null)
    const context = drawn.getContext('2d')!
    context.save()
    context.translate(loose.x, loose.y)
    context.rotate(loose.angle)
    context.scale(loose.scale, loose.scale)
    context.drawImage(loose.canvas, -loose.width / 2, -loose.height / 2)
    context.restore()
    URL.revokeObjectURL(loose.url)
    await keep(drawn)
  }

  /** Cuts the outlined part of the picture and puts it, loose, on the masterpiece at the same place. */
  async function addPart(visual: Visual, outline: Point[], side: number) {
    await settle()
    const image = await loadImage(await urlOf(visual))
    let drawn = canvas.current
    if (drawn) {
      steps.current.push(await toBlob(drawn))
    } else {
      // The first part sets the size of the masterpiece.
      const scale = Math.min(1, MASTER_SIDE / Math.max(image.naturalWidth, image.naturalHeight))
      drawn = document.createElement('canvas')
      drawn.width = Math.round(image.naturalWidth * scale)
      drawn.height = Math.round(image.naturalHeight * scale)
      canvas.current = drawn
      setSize({ width: drawn.width, height: drawn.height })
      show(await toBlob(drawn))
      steps.current.push(new Blob())
    }
    setCanUndo(true)
    const W = drawn.width, H = drawn.height
    const xs = outline.map((point) => point.x * W), ys = outline.map((point) => point.y * H)
    const left = Math.floor(Math.min(...xs)), top = Math.floor(Math.min(...ys))
    const width = Math.max(1, Math.ceil(Math.max(...xs)) - left), height = Math.max(1, Math.ceil(Math.max(...ys)) - top)
    const cut = document.createElement('canvas')
    cut.width = width
    cut.height = height
    const context = cut.getContext('2d')!
    context.translate(-left, -top)
    context.beginPath()
    outline.forEach((_, n) => (n ? context.lineTo(xs[n], ys[n]) : context.moveTo(xs[n], ys[n])))
    context.closePath()
    context.clip()
    context.drawImage(image, 0, 0, W, H)
    putPiece({ canvas: cut, url: URL.createObjectURL(await toBlob(cut)), x: left + width / 2, y: top + height / 2, width, height, scale: 1, angle: 0 })
    // The masterpiece opens on the other side, to place the part.
    setMasterSide((current) => current ?? 1 - side)
  }

  async function undo() {
    const loose = pieceRef.current
    const previous = steps.current.pop()
    setCanUndo(steps.current.length > 0)
    if (loose) {
      // A loose part is not in the masterpiece yet: it is simply taken away.
      putPiece(null)
      URL.revokeObjectURL(loose.url)
      if (previous && !previous.size) { canvas.current = null; setSize(null); show(null) }
      return
    }
    if (!previous) return
    if (!previous.size) {
      // Before the first part there was no masterpiece.
      canvas.current = null
      setSize(null)
      show(null)
      drop()
      return
    }
    const image = await loadImage(URL.createObjectURL(previous))
    const drawn = canvas.current!
    const context = drawn.getContext('2d')!
    context.clearRect(0, 0, drawn.width, drawn.height)
    context.drawImage(image, 0, 0)
    await keep(drawn)
  }

  const [clearing, setClearing] = useState(false)
  async function clear() {
    if (!canvas.current) return
    if (pieceRef.current) { URL.revokeObjectURL(pieceRef.current.url); putPiece(null) }
    steps.current.push(await toBlob(canvas.current))
    setCanUndo(true)
    canvas.current = null
    setSize(null)
    show(null)
    setClearing(false)
    drop()
  }

  const turn = (side: number, by: number) => setSides(() => {
    // The picture of the other side is stepped over.
    const other = shown[1 - side]
    let at = Math.max(0, list.findIndex((visual) => visual.id === shown[side]))
    do at = (at + by + list.length) % list.length
    while (list[at]?.id === other && list.length > 2)
    const next = list[at]
    return shown.map((id, n) => (n === side && next ? next.id : id))
  })

  // The two sides never show the same picture. One deleted here, not of this category, or the same
  // as on the other side, gives its place to the first picture not shown yet.
  const shown: string[] = []
  for (const id of sides) {
    const fits = list.some((visual) => visual.id === id) && !shown.includes(id)
    shown.push(fits ? id : list.find((visual) => !shown.includes(visual.id))?.id ?? id)
  }

  useEffect(() => { closeRef.current = () => { void settle().then(() => saving.current).finally(onClose) } })

  return (
    <div role="dialog" aria-label="Two pictures side by side" className="fixed inset-0 z-50 flex flex-col bg-[#faf9f7] p-3">
      <div className="mb-2 flex items-center gap-3">
        <span className="text-sm font-semibold text-neutral-900">{category || 'No category'}</span>
        <span className="text-xs text-neutral-500">Draw around a part of a picture to add it to the masterpiece</span>
        {error && <span role="alert" className="text-xs text-red-700">{error}</span>}
        <button type="button" onClick={() => closeRef.current()} aria-label="Close" title="Close" className="ml-auto flex h-9 w-9 items-center justify-center rounded-full border border-neutral-300 bg-white text-neutral-800 hover:border-neutral-500">
          <X size={20} />
        </button>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-2 gap-3">
        {shown.map((id, side) => {
          const visual = list.find((entry) => entry.id === id)
          const master = masterSide === side
          const at = list.findIndex((entry) => entry.id === id)
          const arrow = 'flex h-8 w-8 items-center justify-center rounded-full border border-neutral-300 bg-white text-neutral-800 hover:border-neutral-500 disabled:opacity-30'
          return (
            <div key={side} className="flex min-h-0 flex-col gap-2" data-side={side}>
              {(() => { const bar = (
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => turn(side, -1)} disabled={master || list.length < 3} aria-label="Previous picture" title="Previous picture" className={arrow}><ChevronLeft size={18} /></button>
                <span className="min-w-12 text-center text-xs text-neutral-600">{master ? '' : `${at + 1} / ${list.length}`}</span>
                <button type="button" onClick={() => turn(side, 1)} disabled={master || list.length < 3} aria-label="Next picture" title="Next picture" className={arrow}><ChevronRight size={18} /></button>
                <button
                  type="button"
                  aria-pressed={master}
                  onClick={() => setMasterSide(master ? null : side)}
                  className={`ml-auto flex h-8 items-center gap-1.5 rounded-full px-3 text-sm ${master ? 'bg-neutral-900 text-white' : 'border border-neutral-300 bg-white text-neutral-800 hover:border-neutral-500'}`}
                >
                  <Sparkles size={15} /> Masterpiece
                </button>
              </div>
              )
              return master ? (
                <>
                  {loading ? <>{bar}<div className="flex min-h-0 flex-1 items-center justify-center"><CatLoader /></div></> : masterUrl && size
                    ? <MasterView url={masterUrl} size={size} piece={piece} onPiece={putPiece} bar={bar} />
                    : <>{bar}<div className="flex min-h-0 flex-1 items-center justify-center rounded-lg bg-neutral-100"><p className="max-w-xs px-4 text-center text-sm text-neutral-600">Empty yet. Draw around a part of the picture on the other side: it comes here, at the same place.</p></div></>}
                  <div className="flex shrink-0 justify-center gap-2">
                    {piece && (
                      <button type="button" onClick={() => void settle()} className="flex h-9 items-center gap-1.5 rounded-full bg-emerald-700 px-3 text-sm text-white hover:bg-emerald-800">
                        <Check size={16} /> Place
                      </button>
                    )}
                    <button type="button" onClick={() => void undo()} disabled={!canUndo} className="flex h-9 items-center gap-1.5 rounded-full border border-neutral-300 bg-white px-3 text-sm text-neutral-700 hover:border-neutral-500 disabled:opacity-40">
                      <Undo2 size={16} /> Undo
                    </button>
                    <button
                      type="button"
                      disabled={!masterUrl}
                      onClick={() => (clearing ? void clear() : setClearing(true))}
                      onBlur={() => setClearing(false)}
                      className={`flex h-9 items-center gap-1.5 rounded-full px-3 text-sm disabled:opacity-40 ${clearing ? 'bg-red-600 text-white' : 'border border-neutral-300 bg-white text-neutral-700 hover:border-neutral-500'}`}
                    >
                      <RotateCcw size={16} /> {clearing ? 'Tap again to start over' : 'Start over'}
                    </button>
                  </div>
                </>
              ) : visual ? (
                <PictureSide key={visual.id} visual={visual} urlOf={urlOf} onCut={(outline) => void addPart(visual, outline, side).catch((cause) => {
                  console.error('Could not add the part to the masterpiece', cause)
                  setError('Couldn’t add the part. Please try again.')
                })} onDelete={() => onDelete(visual)} bar={bar} />
              ) : bar })()}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** A picture as large as its side allows; drawing around a part of it cuts that part. */
/** The bar, with the arrows and the Masterpiece button, sits right over the picture, as wide as it. */
const barStyle = (width: number | undefined) => (width ? { width, minWidth: 'min(100%, 17rem)' } : { width: '100%' })
/** The room the bar takes above the picture, with its gap. */
const BAR = 42

function PictureSide({ visual, urlOf, onCut, onDelete, bar }: { visual: Visual; urlOf: (visual: Visual) => Promise<string>; onCut: (outline: Point[]) => void; onDelete: () => void; bar: React.ReactNode }) {
  const [url, setUrl] = useState<string | null>(null)
  const [asking, setAsking] = useState(false)
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null)
  useEffect(() => {
    let active = true
    urlOf(visual).then((value) => { if (active) setUrl(value) }).catch(() => undefined)
    return () => { active = false }
  }, [visual, urlOf])

  // The picture is fitted into its side by hand, so the drawing lies exactly on it.
  const box = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const element = box.current
    if (!element) return
    const observer = new ResizeObserver(() => setRoom({ width: element.clientWidth, height: element.clientHeight }))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const scale = natural ? Math.max(0, Math.min(room.width / natural.width, (room.height - BAR) / natural.height)) : 0
  const size = natural ? { width: natural.width * scale, height: natural.height * scale } : null

  const [outline, setOutline] = useState<Point[]>([])
  const drawing = useRef(false)
  const pointOf = (event: React.PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    return { x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)), y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)) }
  }
  function finish() {
    if (!drawing.current) return
    drawing.current = false
    // A tap or a short stroke is not a part.
    let area = 0
    outline.forEach((p, n) => { const q = outline[(n + 1) % outline.length]; area += p.x * q.y - q.x * p.y })
    if (outline.length >= 3 && Math.abs(area) / 2 > 0.0004) onCut(outline)
    setOutline([])
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col items-center gap-2">
      <div ref={box} className="flex min-h-0 w-full flex-1 flex-col items-center justify-center gap-2">
        <div className="shrink-0" style={barStyle(size?.width)}>{bar}</div>
        {url ? (
          <div className="relative" style={size ? { width: size.width, height: size.height } : undefined}>
            <img src={url} alt="" draggable={false} onLoad={(event) => setNatural({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} className={size ? 'block h-full w-full select-none' : 'invisible absolute'} />
            {size && (
              <svg
                viewBox="0 0 1 1"
                preserveAspectRatio="none"
                aria-label="Draw around a part to add it to the masterpiece"
                className="absolute inset-0 h-full w-full cursor-crosshair touch-none"
                onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); drawing.current = true; setOutline([pointOf(event)]) }}
                onPointerMove={(event) => { if (drawing.current) { const point = pointOf(event); setOutline((current) => [...current, point]) } }}
                onPointerUp={finish}
                onPointerCancel={() => { drawing.current = false; setOutline([]) }}
              >
                {outline.length > 1 && (
                  <polygon points={outline.map((p) => `${p.x},${p.y}`).join(' ')} fill="rgba(16,185,129,0.18)" stroke="#10b981" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeDasharray="6 4" />
                )}
              </svg>
            )}
          </div>
        ) : <CatLoader />}
      </div>
      {/* The first tap asks, the second deletes the picture from the library. */}
      <button
        type="button"
        onClick={() => { if (asking) onDelete(); else setAsking(true) }}
        onBlur={() => setAsking(false)}
        aria-label={asking ? 'Tap again to delete this picture' : 'Delete this picture'}
        title={asking ? 'Tap again to delete' : 'Delete'}
        className={`flex h-9 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm ${asking ? 'bg-red-600 text-white' : 'border border-neutral-300 bg-white text-neutral-700 hover:border-neutral-500'}`}
      >
        <Trash2 size={16} />
        {asking ? 'Tap again to delete' : 'Delete'}
      </button>
    </div>
  )
}

/** The masterpiece fitted into its side, with the loose part over it. */
function MasterView({ url, size, piece, onPiece, bar }: { url: string; size: { width: number; height: number }; piece: Piece | null; onPiece: (piece: Piece) => void; bar: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const element = box.current
    if (!element) return
    const observer = new ResizeObserver(() => setRoom({ width: element.clientWidth, height: element.clientHeight }))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const k = Math.max(0, Math.min(room.width / size.width, (room.height - BAR) / size.height)) || 0
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center gap-2">
    <div ref={box} className="flex min-h-0 w-full flex-1 flex-col items-center justify-center gap-2 overflow-hidden rounded-lg">
    <div className="shrink-0" style={barStyle(k ? size.width * k : undefined)}>{bar}</div>
      <div data-master-frame className="relative bg-[repeating-conic-gradient(#ececea_0_25%,#f6f6f4_0_50%)] bg-[length:24px_24px]" style={{ width: size.width * k, height: size.height * k }}>
        <img src={url} alt="The masterpiece" draggable={false} className="block h-full w-full select-none" />
        {piece && k > 0 && <LoosePiece piece={piece} k={k} onChange={onPiece} />}
      </div>
    </div>
    </div>
  )
}

type Grip = 'move' | 'scale' | 'rotate'

/** The loose part: drag it to move it, the corner to make it smaller or larger, the top handle to turn it. */
function LoosePiece({ piece, k, onChange }: { piece: Piece; k: number; onChange: (piece: Piece) => void }) {
  const start = useRef<{ grip: Grip; x: number; y: number; cx: number; cy: number; piece: Piece } | null>(null)
  const down = (grip: Grip) => (event: React.PointerEvent<HTMLElement>) => {
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    const frame = event.currentTarget.closest('[data-master-frame]')!.getBoundingClientRect()
    start.current = { grip, x: event.clientX, y: event.clientY, cx: frame.left + piece.x * k, cy: frame.top + piece.y * k, piece }
  }
  const move = (event: React.PointerEvent<HTMLElement>) => {
    const at = start.current
    if (!at) return
    if (at.grip === 'move') {
      onChange({ ...at.piece, x: at.piece.x + (event.clientX - at.x) / k, y: at.piece.y + (event.clientY - at.y) / k })
    } else if (at.grip === 'scale') {
      const from = Math.hypot(at.x - at.cx, at.y - at.cy) || 1
      onChange({ ...at.piece, scale: Math.max(0.05, at.piece.scale * Math.hypot(event.clientX - at.cx, event.clientY - at.cy) / from) })
    } else {
      const turn = Math.atan2(event.clientY - at.cy, event.clientX - at.cx) - Math.atan2(at.y - at.cy, at.x - at.cx)
      onChange({ ...at.piece, angle: at.piece.angle + turn })
    }
  }
  const up = () => { start.current = null }
  const handlers = { onPointerMove: move, onPointerUp: up, onPointerCancel: up }
  const dot = 'absolute h-4 w-4 rounded-full border-2 border-white bg-emerald-600 shadow touch-none'
  return (
    <div
      aria-label="The part just added: drag to move it"
      className="absolute cursor-move touch-none outline outline-2 outline-dashed outline-emerald-500"
      style={{ left: piece.x * k, top: piece.y * k, width: piece.width * piece.scale * k, height: piece.height * piece.scale * k, transform: `translate(-50%, -50%) rotate(${piece.angle}rad)` }}
      onPointerDown={down('move')}
      onWheel={(event) => onChange({ ...piece, scale: Math.max(0.05, piece.scale * Math.exp(-event.deltaY * 0.001)) })}
      {...handlers}
    >
      <img src={piece.url} alt="" draggable={false} className="pointer-events-none block h-full w-full select-none" />
      <span aria-hidden className="pointer-events-none absolute -top-7 left-1/2 h-7 w-0.5 -translate-x-1/2 bg-emerald-500" />
      <span role="button" aria-label="Turn the part" title="Turn" className={`${dot} -top-9 left-1/2 -translate-x-1/2 cursor-grab`} onPointerDown={down('rotate')} {...handlers} />
      <span role="button" aria-label="Make the part smaller or larger" title="Smaller or larger" className={`${dot} -bottom-2 -right-2 cursor-nwse-resize`} onPointerDown={down('scale')} {...handlers} />
    </div>
  )
}
