import { useEffect, useState } from 'react'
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

  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-[36rem] grid-cols-4 gap-2">
        {COLUMNS.map((name) => (
          <div key={name} className="sticky top-0 z-[1] bg-[#faf9f7] py-1 text-sm font-semibold text-neutral-700">{name}</div>
        ))}
        {pictures.map((picture) => {
          const row = measured[picture.id]
          const cell = 'flex h-40 items-center justify-center overflow-hidden rounded-lg border border-neutral-200 bg-white sm:h-56'
          if (!row || row === 'failed') {
            return (
              <div key={picture.id} className={`${cell} col-span-4 text-sm text-neutral-500`}>
                {row === 'failed' ? 'Could not measure this picture.' : 'Measuring…'}
              </div>
            )
          }
          return (
            <div key={picture.id} className="contents">
              <button type="button" onClick={() => onOpen(picture.id)} title="Break down this picture" className={`${cell} hover:border-neutral-400`}>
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
            </div>
          )
        })}
      </div>
    </div>
  )
}
