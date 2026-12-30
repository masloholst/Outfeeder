import { Fragment, useEffect, useLayoutEffect, useCallback, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, Check, Copy, Plus, Sparkles, Trash2 } from 'lucide-react'
import { WHAT_IFS, analyzeExtras, inListOrder, readSavedVersions, renderHidden, renderWhatIf, savedVersionsKey, setShapeTaps } from '../lib/visualExtras'
import type { ShapeTap } from '../lib/visualExtras'
import { loadTaps, saveTaps, tapsOf } from '../lib/silhouetteTaps'
import type { Chosen, HiddenPart, IfChoice, VisualExtras, WhatIf } from '../lib/visualExtras'
import { ClosestSection, ExtraSections, HideParts, TastePanel, TransferSection, WhatIfPreviews } from './VisualExtras'
import { SortableBlocks } from './SortableBlocks'
import CategoryChooser from './CategoryChooser'
import { loadCategories, readCategories, writeCategories } from '../lib/visualCategories'
import { CompareGallery } from './CompareGallery'
import SideBySide from './SideBySide'
import { orderedSections } from '../lib/compareOrder'
import type { Block } from './SortableBlocks'
import { getPictureUrl, getThumbnailUrl } from '../lib/storage'
import { analyzePicture, buildScheme, renderMono, schemeColorAt, schemeHighlight } from '../lib/visualAnalysis'
import type { SchemeMap } from '../lib/visualAnalysis'
import { LINE_COLORS, wheelPosition } from '../lib/visualAnalysis'
import { MixPanel, RecipeFor, RecipeList } from './MixPanel'
import type { PaletteColor, VisualPassport } from '../lib/visualAnalysis'
import CatLoader from './CatLoader'
import { getErrorMessage } from '../lib/errors'
import { addVisual, deleteVisual, isMasterpiece, listVisuals } from '../lib/visuals'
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

const OPEN_KEY = 'outfeeder:open-visual'
const PANEL_KEY = 'outfeeder:open-visual-panel'
const SCROLL_KEY = 'outfeeder:open-visual-scroll'

const percent = (value: number) => `${Math.round(value * 100)}%`

/** Pictures of the project, and the breakdown of one of them for sketching. */

export default function VisualView({ layout }: { layout: 'grid' | 'rows' }) {
  const [open, setOpen] = useState<{ id: string; url: Promise<string>; visual?: Visual } | null>(null)
  const [visuals, setVisuals] = useState<Visual[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tasteOpen, setTasteOpen] = useState(false)
  // The small tools sit in the top panel, next to the name.
  const [tools, setTools] = useState<HTMLElement | null>(null)
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useLayoutEffect(() => { setTools(document.getElementById('header-tools')) }, [])
  // The painter's groups, and the one shown: every picture, those with no group, or one group.
  const [categories, setCategories] = useState(readCategories)
  useEffect(() => {
    let active = true
    void loadCategories().then((loaded) => { if (active) setCategories(loaded) })
    void loadTaps().catch((cause) => console.error('Could not read the silhouette taps', cause))
    return () => { active = false }
  }, [])
  function saveCategories(next: typeof categories) {
    setCategories(next)
    writeCategories(next)
  }
  function addCategory(name: string) {
    return categories.names.includes(name) ? categories : { ...categories, names: [...categories.names, name] }
  }
  function setCategoryOf(id: string, name: string, base = categories) {
    const of = { ...base.of }
    if (name) of[id] = name
    else delete of[id]
    saveCategories({ ...base, of })
  }
  const shownVisuals = useMemo(() => visuals ?? [], [visuals])
  const tastePictures = useMemo(() => shownVisuals.map((visual) => ({ id: visual.id, url: () => openShown(visual), thumb: () => shownPictures.get(visual.id) ? openShown(visual) : getThumbnailUrl('outfits', visual.image_path), version: visual.image_path })), [shownVisuals])
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let active = true
    void listVisuals().then((list) => {
      if (!active) return
      setVisuals(list)
      // Pictures just taken from the inbox may have been put into categories.
      setCategories(readCategories())
      // The picture that was open before the page was reloaded opens again.
      const id = sessionStorage.getItem(OPEN_KEY)
      const visual = id ? list.find((entry) => entry.id === id) : undefined
      if (visual) setOpen((current) => current ?? { id: visual.id, url: openShown(visual), visual })
    })
    return () => { active = false }
  }, [])

  // The open picture is remembered for this tab, so a reload keeps it open. It is forgotten only
  // when the picture is closed, not while the pictures are still loading after a reload.
  const openId = open?.visual?.id ?? null
  useEffect(() => {
    if (openId) sessionStorage.setItem(OPEN_KEY, openId)
  }, [openId])
  function close() {
    sessionStorage.removeItem(OPEN_KEY)
    setOpen(null)
  }

  const [saving, setSaving] = useState(0)

  /** Several pictures at once are only saved to the gallery, one after another. */
  async function saveFiles(files: File[], category = '') {
    setSaving((count) => count + files.length)
    let failed = 0
    for (const file of files) {
      try {
        const visual = await addVisual(file, file.name)
        setVisuals((current) => [visual, ...(current ?? [])])
        if (category) {
          setCategories((current) => {
            const next = { ...current, of: { ...current.of, [visual.id]: category } }
            writeCategories(next)
            return next
          })
        }
      } catch (cause) {
        console.error('Could not save a picture to Visual', cause)
        failed++
      }
      setSaving((count) => count - 1)
    }
    if (failed) setError(`Couldn’t save ${failed} of ${files.length} pictures. Please try those again.`)
  }

  // Ctrl+V puts the pictures into Visual, into the category under the mouse.
  const hoverCategory = useRef('')
  const pasteRef = useRef<(files: File[]) => void>(() => undefined)
  useEffect(() => {
    pasteRef.current = (files) => { setError(null); void saveFiles(files, hoverCategory.current) }
  })
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target
      if (target instanceof HTMLElement && target.closest('input, textarea, [contenteditable="true"]')) return
      const clipboard = event.clipboardData
      if (!clipboard) return
      const fromItems = Array.from(clipboard.items).filter((item) => item.kind === 'file' && item.type.startsWith('image/')).map((item) => item.getAsFile()).filter((file): file is File => file !== null)
      const files = fromItems.length ? fromItems : Array.from(clipboard.files).filter((file) => file.type.startsWith('image/'))
      if (!files.length) return
      // Before the app's own paste, which would add the picture to the outfits.
      event.preventDefault()
      event.stopImmediatePropagation()
      pasteRef.current(files)
    }
    window.addEventListener('paste', onPaste, true)
    return () => window.removeEventListener('paste', onPaste, true)
  }, [])

  function openFile(event: React.ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])]
    event.target.value = ''
    const file = files[0]
    if (!file) return
    setError(null)
    if (files.length > 1) { void saveFiles(files); return }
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

  const [deleting, setDeleting] = useState<string | null>(null)
  // Two pictures chosen in the gallery are shown large, side by side. A third replaces the first.
  const [chosen, setChosen] = useState<string[]>([])
  const choose = (id: string) => setChosen((current) => (current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id].slice(-2)))
  // The two are shown with the other pictures of the first one's category, which share one masterpiece.
  const compareCategory = chosen.length ? categories.of[chosen[0]] ?? '' : ''
  const compareList = useMemo(() => (chosen.length ? orderedSections(shownVisuals.filter((visual) => (categories.of[visual.id] ?? '') === compareCategory)).flatMap((section) => section.items) : []), [chosen.length, shownVisuals, categories, compareCategory])
  const closeCompare = useCallback(() => setChosen([]), [])

  async function remove(visual: Visual) {
    setError(null)
    try {
      await deleteVisual(visual)
      setVisuals((current) => (current ?? []).filter((entry) => entry.id !== visual.id))
      close()
    } catch (cause) {
      console.error('Could not delete the picture from Visual', cause)
      setError(getErrorMessage(cause, 'Couldn’t delete the picture. Please try again.'))
    }
  }

  return (
    <div className="pb-16">
      <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={openFile} />
      {tools && createPortal(
        <>
          <button type="button" onClick={() => { setTasteOpen(false); fileRef.current?.click() }} title="Open pictures" aria-label="Open pictures" className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-700 text-white hover:bg-emerald-800">
            <Plus size={18} />
          </button>
          {visuals && visuals.length >= 2 && (
            <button type="button" aria-pressed={tasteOpen} onClick={() => { close(); setTasteOpen((value) => !value) }} title="Your taste" aria-label="Your taste" className={`flex h-8 w-8 items-center justify-center rounded-full ${tasteOpen ? 'bg-neutral-900 text-white' : 'text-neutral-700 hover:bg-neutral-200'}`}>
              <Sparkles size={18} />
            </button>
          )}
        </>,
        tools,
      )}
      {tasteOpen && !open ? (
        <>
          <button type="button" onClick={() => setTasteOpen(false)} className="mb-3 flex items-center gap-1.5 rounded-full py-1.5 pr-3 text-sm font-medium text-neutral-700 hover:text-neutral-950">
            <ArrowLeft size={18} /> Back
          </button>
          <TastePanel pictures={tastePictures} />
        </>
      ) : open ? (
        <>
          {error && <p role="alert" className="mb-3 text-sm text-red-700">{error}</p>}
          <VisualBreakdown
            key={open.id}
            pictureKey={open.visual?.id ?? open.id}
            url={open.url}
            onBack={close}
            onDelete={open.visual ? () => void remove(open.visual!) : undefined}
            category={open.visual && (
              <CategoryChooser
                value={categories.of[open.visual.id] ?? ''}
                names={categories.names}
                label="Category of this picture"
                onChange={(value) => setCategoryOf(open.visual!.id, value)}
                onAdd={(name) => setCategoryOf(open.visual!.id, name, addCategory(name))}
              />
            )}
          />
        </>
      ) : (
        <>
          {error && <p role="alert" className="mb-3 text-sm text-red-700">{error}</p>}
          {saving > 0 && <p role="status" className="mb-3 text-sm text-neutral-600">Saving {saving} {saving === 1 ? 'picture' : 'pictures'}…</p>}
          {!visuals?.length && <p className="py-6 text-center text-neutral-600">Press + at the top to open a picture and break it down into colours, tones and composition.</p>}
          {visuals && visuals.length > 0 && layout === 'rows' && (
            <CompareGallery
              pictures={tastePictures}
              groups={categories.names.length > 0 ? categories : undefined}
              onCategory={(id, name) => setCategoryOf(id, name)}
              onOpen={(id) => { const visual = visuals.find((entry) => entry.id === id); if (visual) setOpen({ id: visual.id, url: openShown(visual), visual }) }}
              onDelete={(id) => { const visual = visuals.find((entry) => entry.id === id); if (visual) void remove(visual) }}
            />
          )}
          {visuals && visuals.length > 0 && layout === 'grid' && (
            <>
            {chosen.length === 2 && compareList.length > 0 && <SideBySide list={compareList} start={[chosen[0], chosen[1]]} category={compareCategory} urlOf={openShown} onClose={closeCompare} onDelete={(visual) => void remove(visual)} onMasterpiece={(visual, removed) => {
              if (removed) { setVisuals((current) => (current ?? []).filter((entry) => entry.id !== removed.id)); return }
              if (!visual) return
              setVisuals((current) => (current?.some((entry) => entry.id === visual.id) ? current.map((entry) => (entry.id === visual.id ? visual : entry)) : [visual, ...(current ?? [])]))
              if ((categories.of[visual.id] ?? '') !== compareCategory) setCategoryOf(visual.id, compareCategory)
            }} />}
            {orderedSections(shownVisuals, categories.names.length > 0 ? categories : undefined).map((section) => (
            <section key={section.name ?? 'all'} aria-label={section.name === null ? undefined : section.name || 'No category'} className="mb-4" onPointerEnter={() => { hoverCategory.current = section.name ?? '' }} onPointerLeave={() => { hoverCategory.current = '' }}>
              {section.name !== null && (
                <h3 className="mb-1.5 text-sm font-semibold text-neutral-900">
                  {section.name || 'No category'} <span className="font-normal text-neutral-500">{section.items.length}</span>
                </h3>
              )}
            <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
              {section.items.map((visual) => (
                <div key={visual.id} className="group relative">
                  <button
                    type="button"
                    aria-label="Break down this picture"
                    onClick={() => setOpen({ id: visual.id, url: openShown(visual), visual })}
                    className="block aspect-square w-full overflow-hidden rounded-lg bg-neutral-200"
                  >
                    <Thumbnail path={visual.image_path} />
                  </button>
                  {section.name === '' && (
                    // Pictures with no category get one right under them.
                    <div className="mt-1 [&_select]:w-full [&_select]:max-w-none">
                      <CategoryChooser
                        value=""
                        names={categories.names}
                        label="Category of this picture"
                        onChange={(value) => setCategoryOf(visual.id, value)}
                        onAdd={(name) => setCategoryOf(visual.id, name, addCategory(name))}
                      />
                    </div>
                  )}
                  {isMasterpiece(visual) && (
                    <span title="Masterpiece" className="pointer-events-none absolute bottom-1 left-1 flex h-6 items-center gap-1 rounded-full bg-neutral-900/80 px-2 text-[11px] text-white">
                      <Sparkles size={12} /> Masterpiece
                    </span>
                  )}
                  {/* The first tap asks, the second deletes. */}
                  <button
                    type="button"
                    aria-label={deleting === visual.id ? 'Tap again to delete this picture' : 'Delete this picture'}
                    title={deleting === visual.id ? 'Tap again to delete' : 'Delete'}
                    onClick={() => {
                      if (deleting !== visual.id) { setDeleting(visual.id); return }
                      setDeleting(null)
                      void remove(visual)
                    }}
                    onBlur={() => setDeleting((current) => (current === visual.id ? null : current))}
                    className={`absolute right-1 top-1 flex h-7 items-center gap-1 rounded-full px-1.5 text-xs shadow-sm transition-opacity ${deleting === visual.id ? 'bg-red-600 text-white opacity-100' : 'bg-white/90 text-neutral-700 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100'}`}
                  >
                    <Trash2 size={14} />
                    {deleting === visual.id && <span>Tap again</span>}
                  </button>
                  <button
                    type="button"
                    aria-pressed={chosen.includes(visual.id)}
                    aria-label="Choose to compare large"
                    title="Choose two pictures to see them large, side by side"
                    onClick={() => choose(visual.id)}
                    className={`absolute left-1 top-1 flex h-7 w-7 items-center justify-center rounded-full border-2 shadow-sm transition-opacity ${chosen.includes(visual.id) ? 'border-white bg-emerald-700 text-white opacity-100' : `border-white bg-black/25 text-transparent ${chosen.length ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100'}`}`}
                  >
                    <Check size={15} strokeWidth={3} />
                  </button>
                </div>
              ))}
            </div>
            </section>
            ))}
            </>
          )}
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

function VisualBreakdown({ pictureKey, url, onBack, onDelete, category }: { pictureKey: string; url: Promise<string>; onBack: () => void; onDelete?: () => void; category?: React.ReactNode }) {
  const [confirming, setConfirming] = useState(false)
  const [source, setSource] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [image, setImage] = useState<HTMLImageElement | null>(null)
  const [passport, setPassport] = useState<VisualPassport | null>(null)
  const [panel, setPanel] = useState<Panel>(() => (sessionStorage.getItem(PANEL_KEY) === 'paints' ? 'paints' : 'passport'))
  // Grids drawn over the picture, switched on and off from Passport.
  const [grids, setGrids] = useState<Set<Grid>>(new Set())
  // The picture in tones instead of colour: off, Grey (null) or 2–5 tones. Switched from Passport.
  const [tones, setTones] = useState<number | null | undefined>(undefined)
  const [squint, setSquint] = useState(false)
  const [mono, setMono] = useState<string | null>(null)
  const [picked, setPicked] = useState<number | null>(null)
  const [extras, setExtras] = useState<VisualExtras | null>(null)
  // The picture changed in one way, to see what that part does; off when null.
  // Up to two changed pictures, or the original, chosen to see side by side.
  // The original stays chosen until it is taken off, so a new change is seen next to it.
  const [chosenIfs, setChosenIfs] = useState<IfChoice[]>(['original'])
  const setWhatIf = (value: null) => { if (value === null) setChosenIfs(['original']) }
  // The last changed picture made, with which change it shows.
  // Changed pictures already made, kept while this picture is open.
  const [ifUrls, setIfUrls] = useState<Partial<Record<WhatIf, string>>>({})
  // Taps hide parts of the picture, to see what it does without them.
  const [hiding, setHiding] = useState(false)
  const [hiddenParts, setHiddenParts] = useState<HiddenPart[]>([])
  const [hiddenUrl, setHiddenUrl] = useState<string | null>(null)
  // Saved versions with parts hidden, and up to two of them (or the original) chosen to see large.
  const [savedVersions, setSavedVersions] = useState<HiddenPart[][]>(() => readSavedVersions(pictureKey))
  const [chosenVersions, setChosenVersions] = useState<Chosen[]>([])
  function keepVersions(next: HiddenPart[][]) {
    setSavedVersions(next)
    localStorage.setItem(savedVersionsKey(pictureKey), JSON.stringify(next))
  }
  function toggleVersion(key: Chosen) {
    setWhatIf(null)
    setChosenVersions((current) => (current.includes(key) ? current.filter((entry) => entry !== key) : [...current, key].slice(-2)))
  }
  // The line being drawn round an area to hide, in parts of the picture.
  const [stroke, setStroke] = useState<[number, number][] | null>(null)

  const pointAt = (event: React.PointerEvent<HTMLElement>): [number, number] => {
    const box = event.currentTarget.getBoundingClientRect()
    return [Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)), Math.min(1, Math.max(0, (event.clientY - box.top) / box.height))]
  }
  function strokeStart(event: React.PointerEvent<HTMLElement>) {
    if (!hiding) return
    event.currentTarget.setPointerCapture(event.pointerId)
    setStroke([pointAt(event)])
  }
  function strokeMove(event: React.PointerEvent<HTMLElement>) {
    if (!hiding || !stroke) return
    const point = pointAt(event)
    const last = stroke[stroke.length - 1]
    if (Math.hypot(point[0] - last[0], point[1] - last[1]) > 0.004) setStroke([...stroke, point])
  }
  function strokeEnd() {
    if (!hiding || !stroke) return
    const xs = stroke.map(([x]) => x), ys = stroke.map(([, y]) => y)
    const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))
    // A short touch hides the patch under it; a line drawn round hides what it encloses.
    const part: HiddenPart = size < 0.03 || stroke.length < 4 ? { x: stroke[0][0], y: stroke[0][1] } : { outline: stroke }
    setHiddenParts((current) => [...current, part])
    setChosenVersions([])
    setStroke(null)
  }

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
  const chosenViews = useMemo(() => {
    if (!image || !scheme || chosenVersions.length === 0) return []
    // Left to right as they stand in the list: the original first, then the versions by number.
    const views = [...chosenVersions].sort((a, b) => (a === 'original' ? -1 : a) - (b === 'original' ? -1 : b)).map((key) => key === 'original'
      ? { label: 'Original', url: source! }
      : { label: `Version ${key + 1}`, url: renderHidden(image, scheme, savedVersions[key] ?? []).toDataURL('image/jpeg', 0.9) })
    // One version alone is seen next to the original.
    return views.length === 1 && chosenVersions[0] !== 'original' ? [{ label: 'Original', url: source! }, ...views] : views
  }, [image, scheme, chosenVersions, savedVersions, source])
  const highlight = useMemo(() => (scheme && picked !== null ? schemeHighlight(scheme, picked) : null), [scheme, picked])
  const pickable = passport !== null && panel === 'passport'

  // The tab and the place on the page come back after a reload, once the breakdown is drawn again.
  useEffect(() => { sessionStorage.setItem(PANEL_KEY, panel) }, [panel])
  useEffect(() => {
    const save = () => sessionStorage.setItem(SCROLL_KEY, String(Math.round(window.scrollY)))
    window.addEventListener('pagehide', save)
    return () => { window.removeEventListener('pagehide', save); sessionStorage.removeItem(SCROLL_KEY); sessionStorage.removeItem(PANEL_KEY) }
  }, [])
  useEffect(() => {
    if (!extras) return
    const saved = Number(sessionStorage.getItem(SCROLL_KEY))
    if (saved > 0) window.requestAnimationFrame(() => window.scrollTo(0, saved))
    sessionStorage.removeItem(SCROLL_KEY)
  }, [extras])

  function pick(event: React.MouseEvent<HTMLImageElement>) {
    if (!scheme) return
    const box = event.currentTarget.getBoundingClientRect()
    if (hiding) return
    if (!pickable) return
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
      setShapeTaps(picture, tapsOf(pictureKey))
      setImage(picture)
      // Let the picture appear first: the measuring takes a moment on slow phones.
      window.setTimeout(() => {
        if (!active) return
        setPassport(analyzePicture(picture))
        window.setTimeout(() => { if (active) setExtras(analyzeExtras(picture)) }, 30)
      }, 30)
    }
    picture.onerror = () => { if (active) setFailed(true) }
    picture.src = source
    return () => { active = false }
  }, [source, pictureKey])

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

  // The changed picture replaces the one shown only once it is ready, so nothing jumps meanwhile.
  useEffect(() => {
    if (!image || !passport) return
    const missing = chosenIfs.filter((entry): entry is WhatIf => entry !== 'original' && !ifUrls[entry])
    if (!missing.length) return
    let active = true
    for (const kind of missing) {
      renderWhatIf(image, kind, passport).toBlob((blob) => {
        if (!active || !blob) return
        const created = URL.createObjectURL(blob)
        setIfUrls((current) => ({ ...current, [kind]: created }))
      })
    }
    return () => { active = false }
  }, [image, passport, chosenIfs, ifUrls])

  // What is seen side by side: two chosen, or the original next to one change.
  const ifViews = (() => {
    const views = inListOrder(pictureKey, chosenIfs).map((entry) => entry === 'original'
      ? { key: 'original', label: 'Original', url: source, waiting: false }
      : { key: entry, label: WHAT_IFS.find((item) => item.key === entry)?.label ?? entry, url: ifUrls[entry] ?? source, waiting: !ifUrls[entry] })
    return views.length === 1 && chosenIfs[0] !== 'original' ? [{ key: 'original', label: 'Original', url: source, waiting: false }, ...views] : views
  })()


  useEffect(() => {
    if (!image || !scheme || hiddenParts.length === 0) return
    let active = true
    renderHidden(image, scheme, hiddenParts).toBlob((blob) => {
      if (!active || !blob) return
      const created = URL.createObjectURL(blob)
      setHiddenUrl((old) => { if (old) URL.revokeObjectURL(old); return created })
    })
    return () => { active = false }
  }, [image, scheme, hiddenParts])


  const shown = showMono && mono ? mono : source

  // A tap on an empty place, away from the pictures and the controls, lets go of the chosen colour.
  function letGo(event: React.MouseEvent) {
    if (!(event.target as HTMLElement).closest('img, button, a, input, textarea, label, summary, details, [role=tab]')) setPicked(null)
  }

  return (
    <div onClick={letGo}>
      {/* Back stays in sight while the breakdown scrolls. */}
      <div className="sticky top-[6.9rem] z-[14] -mx-2 -mt-2 mb-3 flex sm:top-14 items-center justify-between gap-3 bg-[#f7f7f5] px-2 py-1.5">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1.5 rounded-full py-1.5 pr-3 text-sm font-medium text-neutral-700 hover:text-neutral-950"
        >
          <ArrowLeft size={18} /> Back
        </button>
        <div className="ml-auto">{category}</div>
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
          {image && shown && (() => {
            // With a "what if" chosen, the picture as it is and the changed one side by side.
            const ifsShown = ifViews.length === 2
            const versionsShown = !ifsShown && chosenViews.length > 1
            const hidingShown = !ifsShown && !versionsShown && hiddenParts.length > 0 && hiddenUrl !== null
            const compare = ifsShown || versionsShown || hidingShown
            const one = (src: string, label?: string, waiting = false) => (
              <figure className="m-0 min-w-0">
                {/* The name above the picture, so it does not change how the picture looks. */}
                {label && <figcaption className="mb-1 text-xs font-semibold text-neutral-700">{label}</figcaption>}
                <div
                className={`relative ${hiding ? 'touch-none' : ''}`}
                onPointerDown={strokeStart}
                onPointerMove={strokeMove}
                onPointerUp={strokeEnd}
                onPointerCancel={() => setStroke(null)}
              >
                <img
                  src={src}
                  alt={label ? `Picture: ${label.toLowerCase()}` : 'Picture being broken down'}
                  draggable={false}
                  style={{ filter: squint ? 'blur(4px)' : undefined, opacity: waiting ? 0.45 : undefined }}
                  onClick={pick}
                  title={pickable ? 'Tap a place to see its colour and how to mix it' : undefined}
                  className={`block h-auto w-full rounded-md ${pickable || hiding ? 'cursor-crosshair' : ''}`}
                />
                {grids.size > 0 && <GridOverlay grids={grids} />}
                {grids.has('weight') && passport && <WeightMark passport={passport} />}
                {hiding && stroke && stroke.length > 1 && (
                  <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
                    <polygon points={stroke.map(([x, y]) => `${x * 100},${y * 100}`).join(' ')} fill="rgba(255,255,255,0.25)" stroke="#fff" strokeWidth={2} strokeDasharray="5 3" vectorEffect="non-scaling-stroke" />
                  </svg>
                )}
                </div>
              </figure>
            )
            return (
              <div
                // As large as there is room for, small pictures too, without changing its shape.
                className={compare
                  ? 'grid w-[min(100%,calc(2*52vh*var(--ratio)))] grid-cols-2 gap-2 lg:w-[min(100%,calc(2*(100dvh-11rem)*var(--ratio)))]'
                  : 'w-[min(100%,calc(52vh*var(--ratio)))] lg:w-[min(100%,calc((100dvh-11rem)*var(--ratio)))]'}
                style={{ '--ratio': image.naturalWidth / image.naturalHeight } as React.CSSProperties}
              >
                {ifsShown ? (
                  <>{ifViews.map((view) => <Fragment key={view.key}>{one(view.url!, view.label, view.waiting)}</Fragment>)}</>
                ) : versionsShown ? (
                  <>{chosenViews.map((view) => <Fragment key={view.label}>{one(view.url, view.label)}</Fragment>)}</>
                ) : compare ? (
                  <>
                    {one(showMono && mono ? mono : source!, 'Original')}
                    {one(hiddenUrl!, 'Parts hidden')}
                  </>
                ) : one(shown)}
              </div>
            )
          })()}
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
          <div role="tablist" aria-label="Breakdown" className="sticky top-[9.6rem] z-10 mb-4 grid grid-cols-2 rounded-lg bg-neutral-200 p-1 shadow-[0_0_0_6px_#f7f7f5,0_6px_12px_-4px_rgba(0,0,0,0.3)] sm:top-[6.25rem]">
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
          {panel === 'passport' && (passport ? <PassportTable onShapeTaps={(taps) => {
            if (!image) return
            saveTaps(pictureKey, taps)
            setShapeTaps(image, taps)
            setExtras(analyzeExtras(image))
          }} pictureKey={pictureKey} passport={passport} source={source!} image={image!} scheme={scheme} highlight={highlight} tones={tones} squint={squint} onTones={(value) => { setWhatIf(null); setTones((current) => (current === value ? undefined : value)) }} extras={extras} chosenIfs={chosenIfs} onWhatIf={(kind) => { setTones(undefined); setChosenVersions([]); setChosenIfs((current) => (current.includes(kind) ? current.filter((entry) => entry !== kind)
        : kind !== 'original' && current.includes('original') ? ['original', kind]
        : [...current, kind].slice(-2))) }} hiding={hiding} hiddenParts={hiddenParts} savedVersions={savedVersions} chosenVersions={chosenVersions} onToggleVersion={toggleVersion} onSaveVersion={() => { keepVersions([...savedVersions, hiddenParts]); setHiddenParts([]) }} onDeleteVersion={(n) => { keepVersions(savedVersions.filter((_, m) => m !== n)); setChosenVersions([]) }} onHiding={() => { setWhatIf(null); setPicked(null); setHiding((value) => !value) }} onUndoHide={() => setHiddenParts((current) => current.slice(0, -1))} onShowAll={() => setHiddenParts([])} onSquint={() => setSquint((value) => !value)} grids={grids} onOpenGrid={toggleGrid} pickedHex={picked !== null ? pickColors[picked]?.hex : undefined} onPick={(hex) => { setPicked(hex ? pickColors.findIndex((color) => color.hex === hex) : null) }} onAddPaints={() => setPanel('paints')} /> : image && <p className="text-neutral-600">Measuring…</p>)}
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
export function ColorWheel({ colors }: { colors: { color: PaletteColor; accent: boolean }[] }) {
  const size = 160, middle = size / 2, outer = 74, inner = 62, field = 56
  const placed = colors.map(({ color, accent }) => ({ color, accent, ...wheelPosition(color.hex) }))
  // Muted pictures would sit in a crowd in the middle: the wheel zooms to the most colourful one.
  const reach = Math.max(25, ...placed.map((entry) => entry.chroma))
  const coloured = placed.filter((entry) => entry.chroma >= 6)
  const point = (angle: number, distance: number) => [middle + distance * Math.cos((angle - 90) * Math.PI / 180), middle + distance * Math.sin((angle - 90) * Math.PI / 180)]
  const arc = (from: number, to: number, r1: number, r2: number) => {
    const [ax, ay] = point(from, r2), [bx, by] = point(to, r2), [cx, cy] = point(to, r1), [dx, dy] = point(from, r1)
    const large = (to - from + 360) % 360 > 180 ? 1 : 0
    return `M ${ax} ${ay} A ${r2} ${r2} 0 ${large} 1 ${bx} ${by} L ${cx} ${cy} A ${r1} ${r1} 0 ${large} 0 ${dx} ${dy} Z`
  }
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className="mx-auto mt-2 block h-44 w-44" role="img" aria-label="Hues of the picture on a colour wheel">
      {Array.from({ length: 36 }, (_, i) => (
        // The same hue scale as the measured colours, so each colour points at its own hue.
        <path key={i} d={arc(i * 10, i * 10 + 10.5, inner, outer)} fill={`lch(66% 55 ${i * 10 + 5})`} />
      ))}
      <circle cx={middle} cy={middle} r={field} fill="#fafafa" stroke="#e5e5e5" />
      <circle cx={middle} cy={middle} r={field / 2} fill="none" stroke="#ececec" />
      {coloured.map(({ color, hue, chroma }) => {
        const [x, y] = point(hue, Math.min(field, 8 + chroma / reach * (field - 8)))
        const [rx, ry] = point(hue, inner - 2)
        return <line key={`spoke${color.hex}`} x1={x} y1={y} x2={rx} y2={ry} stroke="#a3a3a3" strokeWidth={1} strokeDasharray="2 2" />
      })}
      {coloured.map(({ color, hue, accent }) => {
        const [x, y] = point(hue, (inner + outer) / 2)
        return <circle key={`mark${color.hex}`} cx={x} cy={y} r={accent ? 4 : 3 + Math.sqrt(color.share) * 6} fill="none" stroke="#171717" strokeWidth={2} />
      })}
      {placed.map(({ color, accent, hue, chroma }) => {
        const [x, y] = chroma < 6 ? [middle, middle] : point(hue, Math.min(field, 8 + chroma / reach * (field - 8)))
        return (
          <circle key={color.hex + accent} cx={x} cy={y} r={accent ? 6 : 4.5 + Math.sqrt(color.share) * 13} fill={color.hex} stroke={accent ? '#171717' : '#ffffff'} strokeWidth={2}>
            <title>{`${color.hex}${accent ? ' (accent)' : ''}`}</title>
          </circle>
        )
      })}
    </svg>
  )
}

/** How much of the picture has each lightness, dark on the left, light on the right. */
export function ToneHistogram({ histogram }: { histogram: number[] }) {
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
export function CompositionMap({ source, passport }: { source: string; passport: VisualPassport }) {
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
      <div className="w-full max-w-40" title={`${axis === 'left-right' ? 'Left and right' : 'Top and bottom'}: ${percent(value)}`}>
        <div className="h-2 overflow-hidden rounded-full bg-neutral-200">
          <div className="h-full rounded-full bg-emerald-700" style={{ width: percent(value) }} />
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

function PassportTable({ onShapeTaps, pictureKey, hiding, hiddenParts, savedVersions, chosenVersions, onToggleVersion, onSaveVersion, onDeleteVersion, onHiding, onUndoHide, onShowAll, passport, source, image, scheme, highlight, grids, tones, squint, onTones, onSquint, onOpenGrid, pickedHex, onPick, onAddPaints, extras, chosenIfs, onWhatIf }: { onShapeTaps: (taps: ShapeTap[]) => void; pictureKey: string; hiding: boolean; hiddenParts: HiddenPart[]; savedVersions: HiddenPart[][]; chosenVersions: Chosen[]; onToggleVersion: (key: Chosen) => void; onSaveVersion: () => void; onDeleteVersion: (n: number) => void; onHiding: () => void; onUndoHide: () => void; onShowAll: () => void; extras: VisualExtras | null; chosenIfs: IfChoice[]; onWhatIf: (kind: IfChoice) => void; passport: VisualPassport; source: string; image: HTMLImageElement; scheme: SchemeMap | null; highlight: string | null; grids: Set<Grid>; tones: number | null | undefined; squint: boolean; onTones: (tones: number | null) => void; onSquint: () => void; onOpenGrid: (grid: Grid) => void; pickedHex?: string; onPick: (hex: string | null) => void; onAddPaints: () => void }) {
  const [copied, setCopied] = useState<string | null>(null)
  const [recipesOpen, setRecipesOpen] = useState(false)
  // A reference photo chosen in "Which is closest", to put this picture's look on.
  const [incoming, setIncoming] = useState<Blob | null>(null)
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

  const blocks: Block[] = [
    { key: 'palette', title: 'Palette', node: (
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
    ) },
    { key: 'what-if', title: 'What if', node: (
        <section>
          <h2 className="mb-2 text-lg font-bold">What if</h2>
          <WhatIfPreviews pictureKey={pictureKey} image={image} source={source} passport={passport} chosen={chosenIfs} onOpen={onWhatIf} />
          {scheme && <HideParts source={source} image={image} scheme={scheme} hiding={hiding} parts={hiddenParts} saved={savedVersions} chosen={chosenVersions} onToggle={onToggleVersion} onSave={onSaveVersion} onDelete={onDeleteVersion} onHiding={onHiding} onUndo={onUndoHide} onShowAll={onShowAll} />}
        </section>
    ) },
    { key: 'colour', title: 'Colour', node: (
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
    ) },
    { key: 'tone', title: 'Tone', node: (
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
    ) },
    { key: 'composition', title: 'Grids', node: (
      <section className="rounded-lg border border-neutral-200 bg-white p-2 pt-8">
        <GridPreviews source={source} passport={passport} active={grids} onOpen={onOpenGrid} />
      </section>
    ) },
    { key: 'weight', title: 'Visual weight', half: true, node: (
      <section className="rounded-lg border border-neutral-200 bg-white p-2 pt-8" title={`Visual weight: ${passport.weightCenter.label}. Empty space ${percent(passport.emptySpace)}, shaded`}>
        <CompositionMap source={source} passport={passport} />
      </section>
    ) },
    { key: 'detail', title: 'Detail', half: true, node: (
      <section className="rounded-lg border border-neutral-200 bg-white p-2 pt-8" title={`Detail: ${passport.detail.label}`}>
        <img src={passport.edgeMap} alt="Detail: edges of the picture" className="mx-auto block max-h-44 max-w-full rounded" draggable={false} />
      </section>
    ) },
    ...(extras ? [{ key: 'silhouette', title: 'Silhouette', half: true, node: <ExtraSections source={source} extras={extras} part="silhouette" taps={tapsOf(pictureKey)} onShapeTaps={onShapeTaps} /> }] : []),
    ...(extras ? [{ key: 'edges', title: 'Edges', half: true, node: <ExtraSections source={source} extras={extras} part="edges" /> }] : []),
    { key: 'symmetry', title: 'Symmetry', node: (
        <section className="rounded-lg border border-neutral-200 bg-white p-2 pt-8" title="The picture with its mirror image over it: the sharper it looks, the more symmetrical">
          <div className="grid grid-cols-2 gap-3">
            <MirrorView source={source} value={symmetry.leftRight} axis="left-right" />
            <MirrorView source={source} value={symmetry.topBottom} axis="top-bottom" />
          </div>
        </section>
    ) },
    { key: 'lines', title: 'Lines and rhythm', node: (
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
    ) },
    { key: 'closest', title: 'Which is closest', node: (
        <ClosestSection pictureKey={pictureKey} image={image} passport={passport} onUse={(file) => { setIncoming(file); window.setTimeout(() => document.getElementById('use-on-my-picture')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50) }} />
    ) },
    { key: 'transfer', title: 'Use on my picture', node: (
        <TransferSection incoming={incoming} pictureKey={pictureKey} image={image} passport={passport} colors={[...palette, ...accents]} onAddPaints={onAddPaints} />
    ) },
  ]

  return (
    <>
      <SortableBlocks blocks={blocks} />
      {!extras && <p className="mt-5 text-sm text-neutral-500">Measuring silhouette and edges…</p>}
    </>
  )
}
