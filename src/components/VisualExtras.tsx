import { useEffect, useMemo, useRef, useState } from 'react'
import { ImagePlus, Sparkles } from 'lucide-react'
import { analyzePicture, buildScheme, schemeColorAt, schemeHighlight } from '../lib/visualAnalysis'
import type { PaletteColor, SchemeMap, VisualPassport } from '../lib/visualAnalysis'
import { WHAT_IFS, findTaste, renderWhatIf, transferLook } from '../lib/visualExtras'
import type { Taste, VisualExtras, WhatIf } from '../lib/visualExtras'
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

/** The picture changed in one way each, small; a tap shows it large instead of the picture. */
export function WhatIfPreviews({ image, passport, active, onOpen }: { image: HTMLImageElement; passport: VisualPassport; active: WhatIf | null; onOpen: (kind: WhatIf) => void }) {
  const choices = WHAT_IFS.filter(({ key }) => key !== 'no-accents' || passport.accents.length > 0)
  const previews = useMemo(
    () => choices.map((choice) => ({ ...choice, url: renderWhatIf(image, choice.key, passport, 220).toDataURL('image/jpeg', 0.8) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [image, passport],
  )
  const shown = WHAT_IFS.find(({ key }) => key === active)
  return (
    <div className="rounded-lg border border-neutral-200 bg-white p-3">
      <p className="text-xs text-neutral-500">Change one thing and see what the picture loses. What you miss most is what you like in it.</p>
      <div className="mt-2 grid grid-cols-3 gap-1.5 min-[400px]:grid-cols-5">
        {previews.map(({ key, label, url }) => (
          <button key={key} type="button" aria-pressed={active === key} onClick={() => onOpen(key)} title={`Show the picture: ${label.toLowerCase()}`} className={`flex flex-col items-center gap-1 rounded-md p-0.5 ${active === key ? 'bg-emerald-50 ring-2 ring-emerald-700' : 'hover:bg-neutral-100'}`}>
            <img src={url} alt="" className="block w-full rounded" draggable={false} />
            <span className="text-center text-[11px] leading-tight text-neutral-600">{label}</span>
          </button>
        ))}
      </div>
      {shown && <p className="mt-2 text-sm">{shown.note}. Tap again to see the picture as it is.</p>}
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

export function ExtraSections({ source, extras }: { source: string; extras: VisualExtras }) {
  const { silhouette, edges, light } = extras
  return (
    <>
      <section>
        <h2 className="mb-2 text-lg font-bold">Focus</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          <Card title="Where the eye goes" value={`${extras.eye.length} ${extras.eye.length === 1 ? 'stop' : 'stops'}`} note="First, second and third place that draws the eye">
            <EyePath source={source} extras={extras} />
          </Card>
          <Card title="Silhouette" value={silhouette.label} note={silhouette.note}>
            <img src={silhouette.url} alt="The main shapes of the picture as flat dark patches" className="mx-auto mt-2 block max-h-56 max-w-full rounded border border-neutral-200" draggable={false} />
          </Card>
        </div>
      </section>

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

      <section>
        <h2 className="mb-2 text-lg font-bold">Light and shadow</h2>
        <Card title="Colour of light and shadow" value={light.label.split(':')[0]} note={light.label.split(': ')[1]}>
          <div className="mt-2 flex items-center gap-3">
            {[['Light', light.light], ['Shadow', light.shadow]].map(([label, hex]) => (
              <div key={label} className="flex items-center gap-2 text-sm">
                <span className="h-9 w-9 rounded-md border border-black/10" style={{ background: hex }} />
                <span><span className="block">{label}</span><span className="font-mono text-xs text-neutral-500">{hex}</span></span>
              </div>
            ))}
            {light.from && (
              <div className="ml-auto flex items-center gap-2 text-sm">
                <svg viewBox="-12 -12 24 24" className="h-9 w-9" aria-hidden="true">
                  <circle r={11} fill="#f5f5f5" stroke="#e5e5e5" />
                  <line x1={light.from.x * 60} y1={light.from.y * 60} x2={0} y2={0} stroke="#f59e0b" strokeWidth={2.5} strokeLinecap="round" transform={`scale(${Math.min(1, 9 / Math.hypot(light.from.x * 60, light.from.y * 60))})`} />
                  <circle cx={0} cy={0} r={3} fill="#171717" />
                </svg>
                <span>Light: {light.from.label.replace('From the ', 'from the ')}</span>
              </div>
            )}
          </div>
        </Card>
      </section>
    </>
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
const readOwn = (key: string) => ownStore<Blob | undefined>('readonly', (store) => store.get(key) as IDBRequest<Blob | undefined>)
const saveOwn = (key: string, file: Blob) => ownStore('readwrite', (store) => store.put(file, key))

export function TransferSection({ pictureKey, image, passport, colors, onAddPaints }: { pictureKey: string; image: HTMLImageElement; passport: VisualPassport; colors: PaletteColor[]; onAddPaints: () => void }) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [result, setResult] = useState<{ url: string; scheme: SchemeMap; bySilhouette: boolean } | null>(null)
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
        const { canvas, bySilhouette } = transferLook(own, image, passport)
        const url = canvas.toDataURL('image/jpeg', 0.92)
        URL.revokeObjectURL(own.src)
        const changed = new Image()
        changed.onload = () => {
          const scheme = buildScheme(changed, colors.map((color, n) => ({ hex: color.hex, accent: n >= passport.palette.length })))
          setResult({ url, scheme, bySilhouette })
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
    <section>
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
