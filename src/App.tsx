import { useCallback, useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, DragEvent as ReactDragEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import {
  DndContext,
  KeyboardSensor,
  MouseSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import type { DragEndEvent } from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ArrowRight, Check, GripVertical, ImagePlus, Plus, Trash2, UnfoldHorizontal, Expand } from 'lucide-react'
import { isSupabaseConfigured, supabase } from './lib/supabase'
import { createSignedUrl } from './lib/storage'
import CategoryPicker from './components/CategoryPicker'
import CategoryIcon from './components/CategoryIcon'
import DeleteCategoryDialog from './components/DeleteCategoryDialog'
import EditableCategoryName from './components/EditableCategoryName'
import IconPicker from './components/IconPicker'
import { useZoomableGallery } from './components/useZoomableGallery'
import type { Size } from './lib/justifiedLayout'
import type { Category, Item, Outfit, OutfitStatus } from './types'

type Tab = 'outfits' | 'library'

function useAppNavigation() {
  const [tab, setTab] = useState<Tab>(() =>
    new URLSearchParams(window.location.search).get('view') === 'library' ? 'library' : 'outfits'
  )
  const [selectedStatus, setSelectedStatus] = useState<OutfitStatus>(() => {
    const status = new URLSearchParams(window.location.search).get('status')
    return status === 'in_progress' || status === 'analyzed' ? status : 'outfits'
  })

  useEffect(() => {
    const url = new URL(window.location.href)
    url.searchParams.set('view', tab)
    url.searchParams.set('status', selectedStatus)
    window.history.replaceState(window.history.state, '', url)
  }, [tab, selectedStatus])

  return { tab, setTab, selectedStatus, setSelectedStatus }
}

function SignedImage({ path, bucket, className, alt, imageRef, imageLoad }: {
  path: string
  bucket: 'outfits' | 'item-crops'
  className?: string
  alt: string
  imageRef?: React.Ref<HTMLImageElement>
  imageLoad?: (image: HTMLImageElement) => void
}) {
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    let active = true
    setError(false)
    createSignedUrl(path, 7200, bucket)
      .then((value) => active && setUrl(value))
      .catch(() => active && setError(true))
    return () => { active = false }
  }, [path, bucket])

  if (error) return <div className={`bg-neutral-100 ${className ?? ''}`} />
  if (!url) return <div className={`animate-pulse bg-neutral-100 ${className ?? ''}`} />
  return <img ref={imageRef} crossOrigin="anonymous" src={url} className={className} alt={alt} draggable={false} onLoad={(event) => imageLoad?.(event.currentTarget)} />
}

function AuthScreen() {
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  async function signIn(e: React.FormEvent) {
    e.preventDefault()
    if (!supabase) return

    setBusy(true)
    setMessage('')
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: new URL(import.meta.env.BASE_URL, window.location.origin).toString() },
    })
    setBusy(false)
    setMessage(error ? error.message : 'Sign-in link sent. Check your email.')
  }

  return (
    <main className="min-h-screen bg-[#f7f7f5] flex items-center justify-center p-6">
      <form onSubmit={signIn} className="w-full max-w-sm">
        <h1 className="text-3xl font-semibold">outfeeder</h1>
        <label className="mt-8 block text-sm text-neutral-600">Email</label>
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="mt-2 w-full rounded-none border-x-0 border-t-0 border-b border-neutral-400 bg-transparent px-0 py-3 outline-none focus:border-neutral-900"
        />
        <button disabled={busy} className="mt-6 w-full border border-neutral-900 px-4 py-3 text-sm hover:bg-neutral-900 hover:text-white disabled:opacity-50">
          {busy ? 'Sending…' : 'Email me a sign-in link'}
        </button>
        {message && <p className="mt-4 text-sm text-neutral-600">{message}</p>}
      </form>
    </main>
  )
}

function SortableOutfitCard({ outfit, size, actionsVisible, onShowActions, onImageLoad, onOpen, onDelete, onStartProcessing }: {
  outfit: Outfit
  size?: Size
  actionsVisible: boolean
  onShowActions: () => void
  onImageLoad: (image: HTMLImageElement) => void
  onOpen: () => void
  onDelete: () => void
  onStartProcessing: () => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: outfit.id,
    data: { status: outfit.status },
  })
  const touchRef = useRef(false)

  // Touch screens have no hover: the first tap reveals the buttons, the next one opens the outfit.
  function activate() {
    if (touchRef.current && !actionsVisible) onShowActions()
    else onOpen()
  }

  return (
    <article
      ref={setNodeRef}
      data-gallery-id={outfit.id}
      style={{
        ...size,
        transform: CSS.Translate.toString(transform),
        transition,
        opacity: isDragging ? 0.35 : 1,
      }}
      className="group relative max-w-full select-none overflow-hidden rounded-lg [-webkit-touch-callout:none]"
      onPointerDownCapture={(event) => { touchRef.current = event.pointerType === 'touch' }}
    >
      <button
        type="button"
        className="block h-full w-full"
        onClick={activate}
        {...attributes}
        {...listeners}
      >
        <SignedImage
          path={outfit.image_path}
          bucket="outfits"
          alt=""
          imageLoad={onImageLoad}
          className="block h-full w-full object-cover"
        />
      </button>
      <div
        className={`absolute right-2 top-2 flex flex-col gap-1 transition ${
          actionsVisible
            ? 'opacity-100'
            : 'pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-has-[:focus-visible]:pointer-events-auto group-has-[:focus-visible]:opacity-100'
        }`}
      >
        <button
          type="button"
          aria-label="Delete outfit"
          title="Delete"
          onClick={(event) => { event.stopPropagation(); onDelete() }}
          className="rounded-full bg-white/95 p-2 shadow-sm"
        >
          <Trash2 size={14} />
        </button>
        {outfit.status === 'outfits' && (
          <button
            type="button"
            aria-label="Move to In progress"
            title="Move to In progress"
            onClick={(event) => { event.stopPropagation(); onStartProcessing() }}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500 text-white shadow-md transition hover:scale-105 hover:bg-emerald-600"
          >
            <ArrowRight size={18} strokeWidth={2.5} />
          </button>
        )}
      </div>
    </article>
  )
}

function EmptyAnalysisHint() {
  return (
    <div className="flex items-end gap-8 pl-[19px] text-neutral-500">
      <svg
        aria-hidden="true"
        width="16"
        height="80"
        viewBox="0 0 16 80"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="shrink-0"
      >
        <path d="M8 79V1M1 9l7-8 7 8" />
      </svg>
      <p className="pb-6 text-sm">Choose an outfit to start analyzing</p>
    </div>
  )
}

function KanbanColumn({ status, outfits, showEmptyHint, onOpen, onDelete, onStartProcessing }: {
  status: OutfitStatus
  outfits: Outfit[]
  showEmptyHint: boolean
  onOpen: (outfit: Outfit) => void
  onDelete: (outfit: Outfit) => void
  onStartProcessing: (outfit: Outfit) => void
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `column-${status}`, data: { status } })
  const { containerRef, sizes, reportImage } = useZoomableGallery(outfits.map((outfit) => outfit.image_path))
  const [activeOutfitId, setActiveOutfitId] = useState<string | null>(null)

  useEffect(() => {
    if (!activeOutfitId) return
    const hideActions = (event: PointerEvent) => {
      const card = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-gallery-id]') : null
      if (card?.dataset.galleryId !== activeOutfitId) setActiveOutfitId(null)
    }
    document.addEventListener('pointerdown', hideActions)
    return () => document.removeEventListener('pointerdown', hideActions)
  }, [activeOutfitId])

  return (
    <section
      ref={setNodeRef}
      className={`min-h-[70vh] border-t border-neutral-300 pt-3 transition ${isOver ? 'bg-neutral-100' : ''}`}
    >
      {showEmptyHint ? <EmptyAnalysisHint /> : (
        <div className="mb-3 flex justify-end">
          <span className="text-xs text-neutral-400">{outfits.length}</span>
        </div>
      )}
      <SortableContext items={outfits.map((item) => item.id)} strategy={rectSortingStrategy}>
        <div
          ref={containerRef}
          className="flex touch-pan-y flex-wrap items-start gap-[5px] [overflow-anchor:none]"
        >
          {outfits.map((outfit, index) => (
            <SortableOutfitCard
              key={outfit.id}
              outfit={outfit}
              size={sizes[index]}
              actionsVisible={activeOutfitId === outfit.id}
              onShowActions={() => setActiveOutfitId(outfit.id)}
              onImageLoad={(image) => reportImage(outfit.image_path, image)}
              onOpen={() => onOpen(outfit)}
              onDelete={() => onDelete(outfit)}
              onStartProcessing={() => onStartProcessing(outfit)}
            />
          ))}
        </div>
      </SortableContext>
    </section>
  )
}

function StatusTab({ status, label, selected, onSelect }: {
  status: OutfitStatus
  label: string
  selected: boolean
  onSelect: () => void
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `status-tab-${status}`, data: { status } })
  return (
    <button
      ref={setNodeRef}
      type="button"
      onClick={onSelect}
      className={`border-b-2 px-1 pb-2 text-sm transition ${
        selected ? 'border-neutral-900 font-medium text-neutral-900' : 'border-transparent text-neutral-500 hover:text-neutral-900'
      } ${isOver ? 'bg-neutral-200' : ''}`}
    >
      {label}
    </button>
  )
}

function OutfitsView({
  outfits,
  outfitsLoaded,
  setOutfits,
  selectedStatus,
  setSelectedStatus,
  analysisOutfit,
  categories,
  setCategories,
  items,
  setItems,
  onOpen,
  onCompleteAnalysis,
  onShowLibrary,
  addPhotoRequested,
  onAddPhotoRequestHandled,
}: {
  outfits: Outfit[]
  outfitsLoaded: boolean
  setOutfits: React.Dispatch<React.SetStateAction<Outfit[]>>
  selectedStatus: OutfitStatus
  setSelectedStatus: React.Dispatch<React.SetStateAction<OutfitStatus>>
  analysisOutfit: Outfit | null
  categories: Category[]
  setCategories: React.Dispatch<React.SetStateAction<Category[]>>
  items: Item[]
  setItems: React.Dispatch<React.SetStateAction<Item[]>>
  onOpen: (outfit: Outfit) => void
  onCompleteAnalysis: () => void
  onShowLibrary: () => void
  addPhotoRequested: boolean
  onAddPhotoRequestHandled: () => void
}) {
  const [uploadErrors, setUploadErrors] = useState<{ file: File; key: string }[]>([])
  const [statusError, setStatusError] = useState<string | null>(null)
  const [draggingFile, setDraggingFile] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const handledAddPhotoRequest = useRef(false)
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  )

  useEffect(() => {
    if (!addPhotoRequested) {
      handledAddPhotoRequest.current = false
      return
    }
    if (handledAddPhotoRequest.current) return
    handledAddPhotoRequest.current = true
    fileInput.current?.click()
    onAddPhotoRequestHandled()
  }, [addPhotoRequested, onAddPhotoRequestHandled])

  const upload = useCallback(async (file: File) => {
    if (!supabase) {
      const id = crypto.randomUUID()
      const maxOrder = outfits.filter((o) => o.status === 'outfits').reduce((max, o) => Math.max(max, o.sort_order), -1)
      setOutfits((current) => [{
        id,
        user_id: 'demo',
        image_path: URL.createObjectURL(file),
        status: 'outfits',
        sort_order: maxOrder + 1,
        created_at: new Date().toISOString(),
      }, ...current])
      return
    }
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    const id = crypto.randomUUID()
    const extension = file.name.split('.').pop()?.toLowerCase() || 'jpg'
    const path = `${user.id}/${id}.${extension}`
    const uploadResult = await supabase.storage.from('outfits').upload(path, file, {
      cacheControl: '3600',
      upsert: false,
      contentType: file.type,
    })
    if (uploadResult.error) throw uploadResult.error
    const maxOrder = outfits.filter((o) => o.status === 'outfits').reduce((max, o) => Math.max(max, o.sort_order), -1)
    const { data, error } = await supabase
      .from('outfits')
      .insert({ id, user_id: user.id, image_path: path, status: 'outfits', sort_order: maxOrder + 1 })
      .select()
      .single()
    if (error) throw error
    setOutfits((current) => [data as Outfit, ...current])
  }, [outfits, setOutfits])

  const handleFiles = useCallback(async (files: File[]) => {
    setSelectedStatus('outfits')
    for (const file of files) {
      if (!file.type.startsWith('image/')) continue
      try {
        await upload(file)
      } catch {
        setUploadErrors((current) => [...current, { file, key: `${file.name}-${file.lastModified}-${crypto.randomUUID()}` }])
      }
    }
  }, [setSelectedStatus, upload])

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target
      if (target instanceof HTMLElement && target.closest('input, textarea, [contenteditable="true"]')) return
      const clipboard = event.clipboardData
      if (!clipboard) return
      const itemImages = Array.from(clipboard.items)
        .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
        .map((item) => item.getAsFile())
        .filter((file): file is File => file !== null)
      const files = itemImages.length
        ? itemImages
        : Array.from(clipboard.files).filter((file) => file.type.startsWith('image/'))
      if (files.length) {
        event.preventDefault()
        void handleFiles(files)
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [handleFiles])

  const onDrop = (event: ReactDragEvent) => {
    event.preventDefault()
    setDraggingFile(false)
    void handleFiles(Array.from(event.dataTransfer.files))
  }

  async function deleteOutfit(outfit: Outfit) {
    if (!supabase) {
      if (outfit.image_path.startsWith('blob:')) URL.revokeObjectURL(outfit.image_path)
      setOutfits((current) => current.filter((item) => item.id !== outfit.id))
      return
    }
    const { count, error } = await supabase
      .from('items')
      .select('id', { count: 'exact', head: true })
      .eq('source_outfit_id', outfit.id)
    if (error) return
    if ((count ?? 0) > 0) {
      await supabase.from('outfits').update({ archived: true }).eq('id', outfit.id)
    } else {
      await supabase.storage.from('outfits').remove([outfit.image_path])
      await supabase.from('outfits').delete().eq('id', outfit.id)
    }
    setOutfits((current) => current.filter((item) => item.id !== outfit.id))
  }

  async function moveToProcessing(outfit: Outfit) {
    setStatusError(null)
    if (supabase) {
      const { error } = await supabase
        .from('outfits')
        .update({ status: 'in_progress' })
        .eq('id', outfit.id)
      if (error) {
        setStatusError('Couldn’t move the outfit to In progress. Please try again.')
        return
      }
    }
    setOutfits((current) => current.map((item) =>
      item.id === outfit.id ? { ...item, status: 'in_progress' } : item
    ))
    setSelectedStatus('in_progress')
    onOpen({ ...outfit, status: 'in_progress' })
  }

  async function onDragEnd(event: DragEndEvent) {
    const activeId = String(event.active.id)
    const overId = event.over?.id ? String(event.over.id) : null
    if (!overId) return
    const active = outfits.find((item) => item.id === activeId)
    if (!active) return
    const targetStatus = (event.over?.data.current?.status as OutfitStatus | undefined)
      ?? (overId.startsWith('column-') ? overId.replace('column-', '') as OutfitStatus : active.status)
    const targetColumn = outfits.filter((item) => item.status === targetStatus && !item.archived)
    let reordered = targetColumn
    if (active.status === targetStatus) {
      const oldIndex = targetColumn.findIndex((item) => item.id === activeId)
      const newIndex = overId.startsWith('column-')
        ? targetColumn.length
        : overId.startsWith('status-tab-')
          ? targetColumn.length
        : targetColumn.findIndex((item) => item.id === overId)
      reordered = arrayMove(targetColumn, oldIndex, Math.max(0, newIndex))
    } else {
      reordered = [...targetColumn, { ...active, status: targetStatus }]
    }
    const orderById = new Map(reordered.map((item, index) => [item.id, index]))
    const next = outfits.map((item) => ({
      ...item,
      status: item.id === activeId ? targetStatus : item.status,
      sort_order: orderById.get(item.id) ?? item.sort_order,
    }))
    setOutfits(next)
    setSelectedStatus(targetStatus)
    if (supabase) {
      if (active.status !== targetStatus) {
        await supabase.from('outfits').update({ status: targetStatus }).eq('id', activeId)
      }
      await Promise.all(reordered.map((item, index) =>
        supabase!.from('outfits').update({ sort_order: index }).eq('id', item.id)
      ))
    }
  }

  const statuses: { status: OutfitStatus; label: string }[] = [
    { status: 'outfits', label: 'Outfits' },
    { status: 'in_progress', label: 'In progress' },
    { status: 'analyzed', label: 'Analyzed' },
  ]

  function selectStatus(status: OutfitStatus) {
    setSelectedStatus(status)
    if (status !== 'in_progress' || analysisOutfit) return
    const activeOutfit = outfits
      .filter((item) => item.status === 'in_progress' && !item.archived)
      .sort((a, b) => a.sort_order - b.sort_order)[0]
    if (activeOutfit) onOpen(activeOutfit)
  }

  const visibleOutfits = outfits
    .filter((item) => item.status === selectedStatus && !item.archived)
    .sort((a, b) => a.sort_order - b.sort_order)

  return (
    <div
      className="relative"
      onDragEnter={(event) => { event.preventDefault(); setDraggingFile(true) }}
      onDragOver={(event) => event.preventDefault()}
      onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setDraggingFile(false) }}
      onDrop={onDrop}
    >
      {draggingFile && (
        <div className="pointer-events-none fixed inset-4 z-40 border-2 border-dashed border-neutral-500 bg-white/90 flex items-center justify-center">
          <ImagePlus size={28} />
        </div>
      )}
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? [])
          event.target.value = ''
          void handleFiles(files)
        }}
      />
      {uploadErrors.length > 0 && (
        <div className="mb-4 border-y border-red-200 py-3 text-sm text-red-700">
          Couldn’t upload {uploadErrors.length} {uploadErrors.length === 1 ? 'file' : 'files'}.
          <button
            type="button"
            className="ml-3 underline"
            onClick={async () => {
              const errors = [...uploadErrors]
              setUploadErrors([])
              await handleFiles(errors.map((entry) => entry.file))
            }}
          >
            Retry
          </button>
        </div>
      )}
      {statusError && <p role="alert" className="mb-4 text-sm text-red-700">{statusError}</p>}
      <DndContext sensors={sensors} onDragEnd={onDragEnd}>
        <div className="mb-5 flex items-end gap-5 border-b border-neutral-200">
          {statuses.map((status) => (
            <div key={status.status} className="flex items-center gap-1">
              <StatusTab
                {...status}
                selected={selectedStatus === status.status}
                onSelect={() => selectStatus(status.status)}
              />
              {status.status === 'outfits' && (
                <button
                  type="button"
                  aria-label="Add photos to Outfits"
                  title="Add photos to Outfits"
                  onClick={() => {
                    setSelectedStatus('outfits')
                    fileInput.current?.click()
                  }}
                  className="mb-1 flex h-6 w-6 items-center justify-center rounded-full text-neutral-500 hover:bg-neutral-200 hover:text-neutral-900"
                >
                  <Plus size={16} />
                </button>
              )}
            </div>
          ))}
          <button
            type="button"
            onClick={onShowLibrary}
            className="border-b-2 border-transparent px-1 pb-2 text-sm text-neutral-500 transition hover:text-neutral-900"
          >
            Item Gallery
          </button>
        </div>
        {selectedStatus === 'in_progress' && analysisOutfit ? (
          <AnalysisView
            key={analysisOutfit.id}
            outfit={analysisOutfit}
            categories={categories}
            setCategories={setCategories}
            items={items}
            setItems={setItems}
            onComplete={onCompleteAnalysis}
          />
        ) : (
          <KanbanColumn
            status={selectedStatus}
            outfits={visibleOutfits}
            showEmptyHint={outfitsLoaded && selectedStatus === 'in_progress' && visibleOutfits.length === 0}
            onOpen={(outfit) => {
              setSelectedStatus('in_progress')
              onOpen(outfit)
            }}
            onDelete={deleteOutfit}
            onStartProcessing={moveToProcessing}
          />
        )}
      </DndContext>
    </div>
  )
}

interface PendingCrop {
  id: string
  blob: Blob
  preview: string
  categoryId?: string
  saving?: boolean
  error?: string
  saved?: boolean
}

// Items are kept oldest first and displayed in reverse, so a new crop appears at the front.
function sortByOutfitOrder(items: Item[]) {
  return [...items].sort((a, b) =>
    (a.outfit_sort_order ?? Infinity) === (b.outfit_sort_order ?? Infinity)
      ? a.created_at.localeCompare(b.created_at)
      : (a.outfit_sort_order ?? Infinity) - (b.outfit_sort_order ?? Infinity)
  )
}

function SortableSavedItem({ item, category, onUpdateIcon, onDelete }: {
  item: Item
  category?: Category
  onUpdateIcon: (category: Category, iconKey: string | null) => void
  onDelete: () => void
}) {
  const {
    attributes,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: item.id })

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`max-w-full ${isDragging ? 'relative z-10 opacity-70' : ''}`}
    >
      <div className="flex h-48 items-center justify-center">
        <div
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label={`Move item${category ? `: ${category.name}` : ''}`}
          className={`group relative flex h-full max-w-full select-none items-center [-webkit-touch-callout:none] ${
            isDragging ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          <SignedImage
            path={item.image_path}
            bucket="item-crops"
            alt=""
            className="block h-48 w-auto max-w-full rounded-lg object-contain"
          />
          <button
            type="button"
            onClick={onDelete}
            aria-label="Delete item"
            title="Delete"
            className="absolute right-[6px] top-[6px] flex h-[26px] w-[26px] items-center justify-center rounded-full bg-white/80 text-neutral-500 shadow-sm transition hover:bg-white hover:text-red-600"
          >
            <Trash2 size={14} strokeWidth={1.6} />
          </button>
        </div>
      </div>
      {category && (
        <div className="mt-2 flex items-center justify-center gap-2.5 text-xl text-neutral-700">
          <IconPicker
            iconKey={category.icon_key}
            label={category.name}
            iconClassName="h-12 w-12 shrink-0"
            buttonClassName="h-12 w-12 shrink-0"
            onSelect={(iconKey) => onUpdateIcon(category, iconKey)}
          />
          {category.name}
        </div>
      )}
    </div>
  )
}

function AnalysisView({ outfit, categories, setCategories, items, setItems, onComplete }: {
  outfit: Outfit
  categories: Category[]
  setCategories: React.Dispatch<React.SetStateAction<Category[]>>
  items: Item[]
  setItems: React.Dispatch<React.SetStateAction<Item[]>>
  onComplete: () => void
}) {
  const imageRef = useRef<HTMLImageElement>(null)
  const imagePanelRef = useRef<HTMLDivElement>(null)
  const [imageReady, setImageReady] = useState(false)
  const [imageBounds, setImageBounds] = useState<{
    left: number
    top: number
    width: number
    height: number
    scale: number
  } | null>(null)
  const [selection, setSelection] = useState<{ x: number; y: number; width: number; height: number } | null>(null)
  const selectionRef = useRef<{ x: number; y: number; width: number; height: number } | null>(null)
  const startRef = useRef<{ x: number; y: number } | null>(null)
  const [pending, setPending] = useState<PendingCrop[]>([])
  const [saved, setSaved] = useState<Item[]>([])
  const [cropError, setCropError] = useState<string | null>(null)
  const [categoryError, setCategoryError] = useState<string | null>(null)
  const [itemOrderError, setItemOrderError] = useState<string | null>(null)
  const savedItemSensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  useEffect(() => {
    if (!supabase) {
      setSaved(sortByOutfitOrder(items.filter((item) => item.source_outfit_id === outfit.id)))
      return
    }
    supabase
      .from('items')
      .select('*')
      .eq('source_outfit_id', outfit.id)
      .then(({ data }) => setSaved(sortByOutfitOrder((data as Item[]) ?? [])))
  }, [outfit.id])

  useEffect(() => {
    supabase?.from('outfits').update({ status: 'in_progress' }).eq('id', outfit.id)
  }, [outfit.id])

  const getImageBounds = useCallback(() => {
    const image = imageRef.current
    const panel = imagePanelRef.current
    if (!image || !panel || !image.naturalWidth || !image.naturalHeight) return null
    const panelRect = panel.getBoundingClientRect()
    const imageRect = image.getBoundingClientRect()
    const scale = Math.min(imageRect.width / image.naturalWidth, imageRect.height / image.naturalHeight)
    const width = image.naturalWidth * scale
    const height = image.naturalHeight * scale
    return {
      left: imageRect.left - panelRect.left + (imageRect.width - width) / 2,
      top: imageRect.top - panelRect.top + (imageRect.height - height) / 2,
      width,
      height,
      scale,
    }
  }, [])

  useEffect(() => {
    if (!imageReady) return
    let frame = 0
    const measure = () => {
      if (frame) cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => setImageBounds(getImageBounds()))
    }
    measure()
    const observer = new ResizeObserver(measure)
    if (imagePanelRef.current) observer.observe(imagePanelRef.current)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [getImageBounds, imageReady])

  const pointerPoint = (event: ReactPointerEvent) => {
    const panel = imagePanelRef.current
    const bounds = getImageBounds()
    if (!panel || !bounds) return null
    const panelRect = panel.getBoundingClientRect()
    return {
      x: event.clientX - panelRect.left - bounds.left,
      y: event.clientY - panelRect.top - bounds.top,
    }
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    const point = pointerPoint(event)
    const bounds = getImageBounds()
    if (!point || !bounds || point.x < 0 || point.y < 0 || point.x > bounds.width || point.y > bounds.height) {
      startRef.current = null
      selectionRef.current = null
      setSelection(null)
      return
    }
    startRef.current = point
    const initialSelection = { x: point.x, y: point.y, width: 0, height: 0 }
    selectionRef.current = initialSelection
    setSelection(initialSelection)
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const start = startRef.current
    if (!start) return
    const bounds = getImageBounds()
    const rawPoint = pointerPoint(event)
    if (!bounds || !rawPoint) return
    const point = {
      x: Math.max(0, Math.min(bounds.width, rawPoint.x)),
      y: Math.max(0, Math.min(bounds.height, rawPoint.y)),
    }
    const nextSelection = {
      x: Math.min(start.x, point.x),
      y: Math.min(start.y, point.y),
      width: Math.abs(point.x - start.x),
      height: Math.abs(point.y - start.y),
    }
    selectionRef.current = nextSelection
    setSelection(nextSelection)
  }

  async function onPointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    const start = startRef.current
    const bounds = getImageBounds()
    const point = pointerPoint(event)
    let cropSelection = selectionRef.current
    if (start && bounds && point) {
      const end = {
        x: Math.max(0, Math.min(bounds.width, point.x)),
        y: Math.max(0, Math.min(bounds.height, point.y)),
      }
      cropSelection = {
        x: Math.min(start.x, end.x),
        y: Math.min(start.y, end.y),
        width: Math.abs(end.x - start.x),
        height: Math.abs(end.y - start.y),
      }
      selectionRef.current = cropSelection
      setSelection(cropSelection)
    }
    startRef.current = null
    if (!cropSelection || !imageRef.current || !bounds) {
      selectionRef.current = null
      setSelection(null)
      return
    }
    if (cropSelection.width < 10 || cropSelection.height < 10) {
      selectionRef.current = null
      setSelection(null)
      return
    }
    const image = imageRef.current
    const scaleX = image.naturalWidth / bounds.width
    const scaleY = image.naturalHeight / bounds.height
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(cropSelection.width * scaleX)
    canvas.height = Math.round(cropSelection.height * scaleY)
    try {
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Canvas context is unavailable')
      context.drawImage(
        image,
        cropSelection.x * scaleX,
        cropSelection.y * scaleY,
        cropSelection.width * scaleX,
        cropSelection.height * scaleY,
        0,
        0,
        canvas.width,
        canvas.height,
      )
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92))
      if (!blob) throw new Error('Canvas crop encoding failed')
      const id = crypto.randomUUID()
      setPending((current) => [...current, { id, blob, preview: URL.createObjectURL(blob) }])
      setCropError(null)
    } catch (error) {
      console.error('Could not create outfit crop', error)
      setCropError('Couldn’t crop the image. Please select the area again.')
    } finally {
      selectionRef.current = null
      setSelection(null)
    }
  }

  function onPointerCancel() {
    startRef.current = null
    selectionRef.current = null
    setSelection(null)
  }

  async function savePending(crop: PendingCrop, categoryId: string) {
    if (!supabase) {
      const id = crypto.randomUUID()
      const item: Item = {
        id,
        user_id: 'demo',
        source_outfit_id: outfit.id,
        category_id: categoryId,
        image_path: URL.createObjectURL(crop.blob),
        sort_order: saved.filter((entry) => entry.category_id === categoryId).length,
        created_at: new Date().toISOString(),
      }
      setSaved((current) => [...current, item])
      setItems((current) => [...current, item])
      setPending((current) => current.filter((entry) => entry.id !== crop.id))
      return
    }
    if (!supabase) return
    setPending((current) => current.map((item) => item.id === crop.id ? { ...item, saving: true, error: undefined } : item))
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error('You’re not signed in')
      const id = crypto.randomUUID()
      const path = `${user.id}/${id}.jpg`
      const upload = await supabase.storage.from('item-crops').upload(path, crop.blob, {
        cacheControl: '3600',
        upsert: false,
        contentType: 'image/jpeg',
      })
      if (upload.error) throw upload.error
      const maxOrder = saved.filter((item) => item.category_id === categoryId).length
      const { data, error } = await supabase
        .from('items')
        .insert({
          id,
          user_id: user.id,
          source_outfit_id: outfit.id,
          category_id: categoryId,
          image_path: path,
          sort_order: maxOrder,
        })
        .select()
        .single()
      if (error) {
        await supabase.storage.from('item-crops').remove([path])
        throw error
      }
      setSaved((current) => [...current, data as Item])
      setItems((current) => current.some((item) => item.id === (data as Item).id)
        ? current
        : [...current, data as Item])
      setPending((current) => current.filter((item) => item.id !== crop.id))
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Upload failed'
      setPending((current) => current.map((item) =>
        item.id === crop.id ? { ...item, categoryId: undefined, saving: false, error: message } : item
      ))
    }
  }

  async function createCategory(name: string, iconKey: string | null): Promise<boolean> {
    const normalizedName = name.trim().toLocaleLowerCase()
    if (!normalizedName || categories.some((category) => category.name.trim().toLocaleLowerCase() === normalizedName)) {
      setCategoryError('Enter a unique category name.')
      return false
    }

    setCategoryError(null)
    const orderedCategories = [...categories].sort((a, b) => a.sort_order - b.sort_order)
    let category: Category
    try {
      if (!supabase) {
        category = {
          id: `demo-category-${crypto.randomUUID()}`,
          user_id: 'demo',
          name,
          sort_order: 0,
          icon_key: iconKey,
        }
      } else {
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) throw new Error('You’re not signed in')
        const { data, error } = await supabase
          .from('categories')
          .insert({ user_id: user.id, name, sort_order: 0, icon_key: iconKey })
          .select()
          .single()
        if (error) throw error
        category = data as Category
      }
    } catch (error) {
      console.error('Could not create category', error)
      setCategoryError('Couldn’t create the category.')
      return false
    }

    const nextCategories = [
      category,
      ...orderedCategories.map((entry, index) => ({ ...entry, sort_order: index + 1 })),
    ]
    setCategories(nextCategories)
    if (supabase) {
      try {
        const results = await Promise.all(nextCategories.slice(1).map((entry) =>
          supabase!.from('categories').update({ sort_order: entry.sort_order }).eq('id', entry.id)
        ))
        if (results.some((result) => result.error)) throw new Error('Category order update failed')
      } catch (error) {
        console.error('Could not shift categories after creation', error)
        setCategoryError('Category created, but the order couldn’t be fully saved.')
      }
    }
    return true
  }

  async function reorderCategories(reordered: Category[]) {
    const previous = [...categories].sort((a, b) => a.sort_order - b.sort_order)
    setCategories(reordered)
    setCategoryError(null)
    if (!supabase) return
    try {
      const results = await Promise.all(reordered.map((category) =>
        supabase!.from('categories').update({ sort_order: category.sort_order }).eq('id', category.id)
      ))
      if (results.some((result) => result.error)) throw new Error('Couldn’t save the category order.')
    } catch (error) {
      console.error('Could not save category order', error)
      setCategories(previous)
      setCategoryError('Couldn’t save the category order.')
    }
  }

  async function updateCategoryIcon(category: Category, iconKey: string | null) {
    setCategories((current) => current.map((entry) =>
      entry.id === category.id ? { ...entry, icon_key: iconKey } : entry
    ))
    setCategoryError(null)
    if (!supabase) return
    try {
      const { error } = await supabase
        .from('categories')
        .update({ icon_key: iconKey })
        .eq('id', category.id)
      if (error) throw error
    } catch (error) {
      console.error('Could not save category icon', error)
      setCategories((current) => current.map((entry) =>
        entry.id === category.id ? { ...entry, icon_key: category.icon_key } : entry
      ))
      setCategoryError('Couldn’t save the category icon.')
    }
  }

  function applyOutfitOrder(order: Map<string, number | null | undefined>) {
    const update = (item: Item) => order.has(item.id) ? { ...item, outfit_sort_order: order.get(item.id) } : item
    setSaved((current) => sortByOutfitOrder(current.map(update)))
    setItems((current) => current.map(update))
  }

  async function reorderSavedItems(event: DragEndEvent) {
    const oldIndex = saved.findIndex((item) => item.id === String(event.active.id))
    const newIndex = saved.findIndex((item) => item.id === String(event.over?.id))
    if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return
    const previous = new Map(saved.map((item) => [item.id, item.outfit_sort_order]))
    const reordered = arrayMove(saved, oldIndex, newIndex)
    applyOutfitOrder(new Map(reordered.map((item, index) => [item.id, index])))
    setItemOrderError(null)
    if (!supabase) return
    const results = await Promise.all(reordered.map((item, index) =>
      supabase!.from('items').update({ outfit_sort_order: index }).eq('id', item.id)
    ))
    const failed = results.find((result) => result.error)
    if (failed) {
      console.error('Could not save item order', failed.error)
      applyOutfitOrder(previous)
      setItemOrderError('Couldn’t save the item order.')
    }
  }

  async function deleteSavedItem(item: Item) {
    if (!supabase) {
      if (item.image_path.startsWith('blob:')) URL.revokeObjectURL(item.image_path)
      setSaved((current) => current.filter((entry) => entry.id !== item.id))
      setItems((current) => current.filter((entry) => entry.id !== item.id))
      return
    }
    await supabase.storage.from('item-crops').remove([item.image_path])
    await supabase.from('items').delete().eq('id', item.id)
    setSaved((current) => current.filter((entry) => entry.id !== item.id))
    setItems((current) => current.filter((entry) => entry.id !== item.id))
  }

  function renderCategoryChoices(crop: PendingCrop) {
    return (
      <CategoryPicker
        categories={categories}
        selectedCategoryId={crop.categoryId}
        selectionDisabled={Boolean(crop.saving)}
        onReorder={(reordered) => void reorderCategories(reordered)}
        onCreate={createCategory}
        onUpdateIcon={(category, iconKey) => void updateCategoryIcon(category, iconKey)}
        onSelect={(category) => {
          const selectedCrop = { ...crop, categoryId: category.id }
          setPending((current) => current.map((item) => item.id === crop.id ? selectedCrop : item))
          void savePending(selectedCrop, category.id)
        }}
      />
    )
  }

  function renderPendingForm(crop: PendingCrop) {
    return crop.error ? <div role="alert" className="mt-2 text-xs text-red-700">{crop.error}</div> : null
  }

  function renderCropPreview(crop: PendingCrop) {
    return (
      <div className="flex h-48 w-full shrink-0 items-center justify-center sm:w-[220px]">
        <div className="group relative flex h-full max-w-full items-center">
          <img src={crop.preview} alt="" className="block h-full max-w-full rounded-lg object-contain" />
          <button
            type="button"
            onClick={() => setPending((current) => current.filter((item) => item.id !== crop.id))}
            aria-label="Delete crop"
            title="Delete"
            className="absolute right-[6px] top-[6px] flex h-[26px] w-[26px] items-center justify-center rounded-full bg-white/80 text-neutral-500 shadow-sm transition hover:bg-white hover:text-red-600"
          >
            <Trash2 size={14} strokeWidth={1.6} />
          </button>
        </div>
      </div>
    )
  }

  const featuredCrop = pending[pending.length - 1]
  const otherPendingCrops = pending.slice(0, -1).reverse()
  const displayedItems = [...saved].reverse()

  return (
    <main className="flex min-h-[calc(100vh-190px)] flex-col bg-[#f7f7f5]">
      <header className="flex h-12 shrink-0 items-center justify-end border-y border-neutral-200 px-3">
        <button
          type="button"
          onClick={onComplete}
          aria-label="Finish analysis"
          title="Finish analysis"
          className="flex h-8 w-8 items-center justify-center rounded-full text-emerald-700 hover:bg-emerald-50"
        >
          <Check size={18} />
        </button>
      </header>
      <div className="grid flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(700px,1fr)]">
        <div
          ref={imagePanelRef}
          className="relative flex h-[42vh] min-h-[220px] min-w-0 touch-none items-center justify-center overflow-hidden border-b border-neutral-200 lg:h-[calc(100vh-240px)] lg:min-h-[320px] lg:border-b-0 lg:border-r"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
        >
          <SignedImage
            imageRef={imageRef}
            imageLoad={() => setImageReady(true)}
            path={outfit.image_path}
            bucket="outfits"
            alt=""
            className="block h-full w-full object-contain"
          />
          {selection && imageBounds && (
            <div
              className="pointer-events-none absolute border-2 border-white bg-white/20"
              style={{
                left: imageBounds.left + selection.x,
                top: imageBounds.top + selection.y,
                width: selection.width,
                height: selection.height,
              }}
            />
          )}
        </div>
        <aside className="min-w-0 p-4">
          {cropError && <p role="alert" className="text-sm text-red-700">{cropError}</p>}
          {categoryError && <p role="alert" className="mb-2 text-xs text-red-700">{categoryError}</p>}
          {featuredCrop && (
            <div className="mb-4 border-b border-neutral-200 pb-4">
              <div className="flex flex-col items-start gap-4 sm:flex-row">
                {renderCropPreview(featuredCrop)}
                <div className="w-full min-w-0 flex-1">{renderCategoryChoices(featuredCrop)}</div>
              </div>
              {renderPendingForm(featuredCrop)}
            </div>
          )}
          {otherPendingCrops.map((crop) => (
            <div key={crop.id} className="mb-4 border-b border-neutral-200 pb-4">
              <div className="flex flex-col items-start gap-4 sm:flex-row">
                {renderCropPreview(crop)}
                <div className="w-full min-w-0 flex-1">{renderCategoryChoices(crop)}</div>
              </div>
              {renderPendingForm(crop)}
            </div>
          ))}
          {itemOrderError && <p role="alert" className="mb-2 text-sm text-red-700">{itemOrderError}</p>}
          {saved.length > 0 && (
            <DndContext
              sensors={savedItemSensors}
              collisionDetection={closestCenter}
              onDragEnd={(event) => void reorderSavedItems(event)}
            >
              <SortableContext items={displayedItems.map((item) => item.id)} strategy={rectSortingStrategy}>
                <div className="flex flex-wrap items-start gap-x-2 gap-y-4">
                  {displayedItems.map((item) => (
                    <SortableSavedItem
                      key={item.id}
                      item={item}
                      category={categories.find((entry) => entry.id === item.category_id)}
                      onUpdateIcon={(category, iconKey) => void updateCategoryIcon(category, iconKey)}
                      onDelete={() => void deleteSavedItem(item)}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          )}
        </aside>
      </div>
    </main>
  )
}

function SortableLibraryItem({ item, expanded, onExpand, onDelete, categoryName, outfitPath: sourceOutfitPath }: {
  item: Item
  expanded: boolean
  onExpand: () => void
  onDelete: () => void
  categoryName: string
  outfitPath?: string
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
    data: { type: 'item', categoryId: item.category_id },
  })
  const [outfitPath, setOutfitPath] = useState<string | null>(null)

  useEffect(() => {
    if (!supabase) {
      setOutfitPath(sourceOutfitPath ?? null)
      return
    }
    if (!expanded) return
    supabase
      .from('outfits')
      .select('image_path')
      .eq('id', item.source_outfit_id)
      .single()
      .then(({ data }) => setOutfitPath(data?.image_path ?? null))
  }, [expanded, item.source_outfit_id])

  return (
    <article
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={isDragging ? 'opacity-40' : ''}
    >
      <div className="group relative inline-flex h-40 w-fit items-center sm:h-48" {...attributes} {...listeners}>
        <SignedImage path={item.image_path} bucket="item-crops" alt={categoryName} className="block h-40 w-auto max-w-none rounded-lg object-contain sm:h-48" />
        <div className="absolute bottom-2 right-2 flex gap-1 opacity-0 transition group-hover:opacity-100">
          <button
            type="button"
            aria-label={expanded ? 'Collapse source outfit' : 'Expand source outfit'}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); onExpand() }}
            className="rounded-full bg-white p-2"
          >
            {expanded ? <UnfoldHorizontal size={14} /> : <Expand size={14} />}
          </button>
          <button
            type="button"
            aria-label="Delete item"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); onDelete() }}
            className="rounded-full bg-white p-2"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>
      {expanded && outfitPath && (
        <div className="mt-1">
          <SignedImage path={outfitPath} bucket="outfits" alt="Source outfit" className="block max-h-96 w-full object-contain" />
        </div>
      )}
    </article>
  )
}

function SortableLibraryCategory({ category, count, isNameTaken, onRename, onDelete, children }: {
  category: Category
  count: number
  isNameTaken: (name: string) => boolean
  onRename: (name: string) => void
  onDelete: () => void
  children: React.ReactNode
}) {
  const {
    attributes,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: category.id, data: { type: 'category' } })

  return (
    <section
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 }}
      className="mb-10 border-t border-neutral-300 pt-3"
    >
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-1">
          <button
            ref={setActivatorNodeRef}
            type="button"
            aria-label={`Move category ${category.name}`}
            title="Drag to reorder category"
            className="touch-none cursor-grab text-neutral-400 hover:text-neutral-700 active:cursor-grabbing"
            {...attributes}
            {...listeners}
          >
            <GripVertical size={16} />
          </button>
          <CategoryIcon iconKey={category.icon_key} className="h-5 w-5" />
          <EditableCategoryName name={category.name} isTaken={isNameTaken} onRename={onRename} />
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onDelete}
            aria-label={`Delete category ${category.name}`}
            title="Delete category"
            className="flex h-7 w-7 items-center justify-center rounded-full text-neutral-400 transition hover:bg-neutral-200 hover:text-red-600"
          >
            <Trash2 size={15} strokeWidth={1.6} />
          </button>
          <span className="min-w-4 text-right text-xs text-neutral-400">{count}</span>
        </div>
      </div>
      {children}
    </section>
  )
}

function LibraryView({ categories, setCategories, items, setItems, outfits = [], onSelectStatus, onAddPhoto }: {
  categories: Category[]
  setCategories: React.Dispatch<React.SetStateAction<Category[]>>
  items: Item[]
  setItems: React.Dispatch<React.SetStateAction<Item[]>>
  outfits?: Outfit[]
  onSelectStatus: (status: OutfitStatus) => void
  onAddPhoto: () => void
}) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [libraryError, setLibraryError] = useState<string | null>(null)
  const [categoryToDelete, setCategoryToDelete] = useState<Category | null>(null)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }))

  async function deleteItem(item: Item) {
    if (!supabase) {
      if (item.image_path.startsWith('blob:')) URL.revokeObjectURL(item.image_path)
      setItems((current) => current.filter((entry) => entry.id !== item.id))
      return
    }
    await supabase.storage.from('item-crops').remove([item.image_path])
    await supabase.from('items').delete().eq('id', item.id)
    setItems((current) => current.filter((entry) => entry.id !== item.id))
  }

  async function renameCategory(category: Category, name: string) {
    const setName = (value: string) => setCategories((current) => current.map((entry) =>
      entry.id === category.id ? { ...entry, name: value } : entry
    ))
    setName(name)
    setLibraryError(null)
    if (!supabase) return
    const { error } = await supabase.from('categories').update({ name }).eq('id', category.id)
    if (error) {
      console.error('Could not rename category', error)
      setName(category.name)
      setLibraryError('Couldn’t rename the category.')
    }
  }

  async function deleteCategory(category: Category): Promise<string | null> {
    if (supabase) {
      try {
        // Rows go first: a failed file cleanup must not leave items pointing at missing images.
        const { data: deletedItems, error: itemsError } = await supabase
          .from('items')
          .delete()
          .eq('category_id', category.id)
          .select('image_path')
        if (itemsError) throw itemsError
        setItems((current) => current.filter((item) => item.category_id !== category.id))

        const paths = (deletedItems ?? []).map((item) => item.image_path as string)
        if (paths.length > 0) {
          const { error: storageError } = await supabase.storage.from('item-crops').remove(paths)
          if (storageError) console.error('Could not remove category images', storageError)
        }

        const { error: categoryError } = await supabase.from('categories').delete().eq('id', category.id)
        if (categoryError) throw categoryError
      } catch (error) {
        console.error('Could not delete category', error)
        return 'Couldn’t fully delete the category. Please try again.'
      }
    } else {
      items
        .filter((item) => item.category_id === category.id && item.image_path.startsWith('blob:'))
        .forEach((item) => URL.revokeObjectURL(item.image_path))
      setItems((current) => current.filter((item) => item.category_id !== category.id))
    }
    setCategories((current) => current.filter((entry) => entry.id !== category.id))
    return null
  }

  async function onDragEnd(event: DragEndEvent) {
    const overId = event.over?.id ? String(event.over.id) : null
    if (!overId) return
    if (event.active.data.current?.type === 'category') {
      const activeId = String(event.active.id)
      const overCategoryId = event.over?.data.current?.type === 'category'
        ? overId
        : String(event.over?.data.current?.categoryId ?? '')
      const oldIndex = categories.findIndex((category) => category.id === activeId)
      const newIndex = categories.findIndex((category) => category.id === overCategoryId)
      if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return
      const reordered = arrayMove(categories, oldIndex, newIndex)
        .map((category, index) => ({ ...category, sort_order: index }))
      setCategories(reordered)
      setLibraryError(null)
      if (supabase) {
        const results = await Promise.all(reordered.map((category) =>
          supabase!.from('categories').update({ sort_order: category.sort_order }).eq('id', category.id)
        ))
        if (results.some((result) => result.error)) {
          setCategories(categories)
          setLibraryError('Couldn’t save the category order.')
        }
      }
      return
    }

    const categoryId = String(event.active.data.current?.categoryId ?? '')
    if (!categoryId || event.over?.data.current?.type !== 'item') return
    const categoryItems = items
      .filter((item) => item.category_id === categoryId)
      .sort((a, b) => a.sort_order - b.sort_order)
    const oldIndex = categoryItems.findIndex((item) => item.id === String(event.active.id))
    const newIndex = categoryItems.findIndex((item) => item.id === overId)
    if (oldIndex < 0 || newIndex < 0) return
    const reordered = arrayMove(categoryItems, oldIndex, newIndex).map((item, index) => ({
      ...item,
      sort_order: index,
    }))
    setItems((current) => {
      const withoutCategory = current.filter((item) => item.category_id !== categoryId)
      return [...withoutCategory, ...reordered]
    })
    if (supabase) {
      await Promise.all(reordered.map((item, index) =>
        supabase!.from('items').update({ sort_order: index }).eq('id', item.id)
      ))
    }
  }

  function toggleExpanded(id: string) {
    setExpanded((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return (
    <div className="pb-16">
      <nav className="mb-5 flex items-end gap-5 border-b border-neutral-200">
        {([
          { status: 'outfits', label: 'Outfits' },
          { status: 'in_progress', label: 'In progress' },
          { status: 'analyzed', label: 'Analyzed' },
        ] as const).map(({ status, label }) => (
          <div key={status} className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onSelectStatus(status)}
              className="border-b-2 border-transparent px-1 pb-2 text-sm text-neutral-500 transition hover:text-neutral-900"
            >
              {label}
            </button>
            {status === 'outfits' && (
              <button
                type="button"
                aria-label="Add photos to Outfits"
                title="Add photos to Outfits"
                onClick={onAddPhoto}
                className="mb-1 flex h-6 w-6 items-center justify-center rounded-full text-neutral-500 hover:bg-neutral-200 hover:text-neutral-900"
              >
                <Plus size={16} />
              </button>
            )}
          </div>
        ))}
        <span className="border-b-2 border-neutral-900 px-1 pb-2 text-sm font-medium text-neutral-900">
          Item Gallery
        </span>
      </nav>
      {libraryError && <p role="alert" className="mb-3 text-sm text-red-700">{libraryError}</p>}
      {categoryToDelete && (
        <DeleteCategoryDialog
          name={categoryToDelete.name}
          itemCount={items.filter((item) => item.category_id === categoryToDelete.id).length}
          onConfirm={() => deleteCategory(categoryToDelete)}
          onClose={() => setCategoryToDelete(null)}
        />
      )}
      <DndContext sensors={sensors} onDragEnd={(event) => void onDragEnd(event)}>
        <SortableContext items={categories.map((category) => category.id)} strategy={verticalListSortingStrategy}>
          {categories.map((category) => {
            const categoryItems = items
              .filter((item) => item.category_id === category.id)
              .sort((a, b) => a.sort_order - b.sort_order)
            return (
              <SortableLibraryCategory
                key={category.id}
                category={category}
                count={categoryItems.length}
                isNameTaken={(name) => categories.some((entry) =>
                  entry.id !== category.id && entry.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase()
                )}
                onRename={(name) => void renameCategory(category, name)}
                onDelete={() => setCategoryToDelete(category)}
              >
                {categoryItems.length > 0 && (
                  <SortableContext items={categoryItems.map((item) => item.id)} strategy={rectSortingStrategy}>
                    <div className="flex flex-wrap items-start gap-2">
                      {categoryItems.map((item) => (
                        <SortableLibraryItem
                          key={item.id}
                          item={item}
                          categoryName={category.name}
                          outfitPath={outfits.find((outfit) => outfit.id === item.source_outfit_id)?.image_path}
                          expanded={expanded.has(item.id)}
                          onExpand={() => toggleExpanded(item.id)}
                          onDelete={() => void deleteItem(item)}
                        />
                      ))}
                    </div>
                  </SortableContext>
                )}
              </SortableLibraryCategory>
            )
          })}
        </SortableContext>
      </DndContext>
    </div>
  )
}

export default function App() {
  if (!isSupabaseConfigured) return <DemoApp />

  return <AuthenticatedApp />
}

function DemoApp() {
  const { tab, setTab, selectedStatus, setSelectedStatus } = useAppNavigation()
  const [addPhotoRequested, setAddPhotoRequested] = useState(false)
  const [outfits, setOutfits] = useState<Outfit[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [items, setItems] = useState<Item[]>([])
  const [analysisOutfit, setAnalysisOutfit] = useState<Outfit | null>(null)

  async function completeAnalysis() {
    if (!analysisOutfit) return
    setOutfits((current) => current.map((item) =>
      item.id === analysisOutfit.id ? { ...item, status: 'analyzed' } : item
    ))
    setSelectedStatus('analyzed')
    setAnalysisOutfit(null)
    setTab('outfits')
  }

  return (
    <div className="min-h-screen bg-[#f7f7f5]">
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-neutral-200 bg-[#f7f7f5]/95 px-4 backdrop-blur md:px-6">
        <button type="button" onClick={() => { setTab('outfits'); setAnalysisOutfit(null) }} className="text-lg font-semibold">outfeeder</button>
      </header>
      <div className="mx-auto max-w-[1600px] px-3 py-5 md:px-6">
        {tab === 'outfits' && (
          <OutfitsView
            outfits={outfits}
            outfitsLoaded
            setOutfits={setOutfits}
            selectedStatus={selectedStatus}
            setSelectedStatus={setSelectedStatus}
            analysisOutfit={analysisOutfit}
            categories={categories}
            setCategories={setCategories}
            items={items}
            setItems={setItems}
            onOpen={(outfit) => {
              setOutfits((current) => current.map((item) =>
                item.id === outfit.id ? { ...item, status: 'in_progress' } : item
              ))
              setAnalysisOutfit({ ...outfit, status: 'in_progress' })
            }}
            onCompleteAnalysis={() => void completeAnalysis()}
            onShowLibrary={() => setTab('library')}
            addPhotoRequested={addPhotoRequested}
            onAddPhotoRequestHandled={() => setAddPhotoRequested(false)}
          />
        )}
        {tab === 'library' && (
          <LibraryView
            categories={categories}
            setCategories={setCategories}
            items={items}
            setItems={setItems}
            outfits={outfits}
            onSelectStatus={(status) => { setSelectedStatus(status); setTab('outfits') }}
            onAddPhoto={() => { setAddPhotoRequested(true); setTab('outfits') }}
          />
        )}
      </div>
    </div>
  )
}

function AuthenticatedApp() {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [outfitsLoaded, setOutfitsLoaded] = useState(false)
  const { tab, setTab, selectedStatus, setSelectedStatus } = useAppNavigation()
  const [addPhotoRequested, setAddPhotoRequested] = useState(false)
  const [outfits, setOutfits] = useState<Outfit[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [items, setItems] = useState<Item[]>([])
  const [analysisOutfit, setAnalysisOutfit] = useState<Outfit | null>(null)

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setLoading(false)
    })
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
      setLoading(false)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const loadData = useCallback(async () => {
    if (!supabase || !session) return
    const userId = session.user.id
    const { data: categoryData } = await supabase
      .from('categories')
      .select('*')
      .eq('user_id', userId)
      .order('sort_order', { ascending: true })
    const { data: outfitData } = await supabase
      .from('outfits')
      .select('*')
      .eq('user_id', userId)
      .eq('archived', false)
      .order('sort_order', { ascending: true })
    const { data: itemData } = await supabase
      .from('items')
      .select('*')
      .eq('user_id', userId)
      .order('sort_order', { ascending: true })

    setCategories((categoryData as Category[]) ?? [])
    setOutfits((outfitData as Outfit[]) ?? [])
    setOutfitsLoaded(outfitData !== null)
    setItems((itemData as Item[]) ?? [])
  }, [session])

  useEffect(() => {
    if (session) void loadData()
  }, [session, loadData])

  async function openAnalysis(outfit: Outfit) {
    setOutfits((current) => current.map((item) =>
      item.id === outfit.id ? { ...item, status: 'in_progress' } : item
    ))
    setSelectedStatus('in_progress')
    setAnalysisOutfit({ ...outfit, status: 'in_progress' })
    setTab('outfits')
  }

  async function completeAnalysis() {
    if (!analysisOutfit || !supabase) return
    await supabase.from('outfits').update({ status: 'analyzed' }).eq('id', analysisOutfit.id)
    setOutfits((current) => current.map((item) => item.id === analysisOutfit.id ? { ...item, status: 'analyzed' } : item))
    setSelectedStatus('analyzed')
    setAnalysisOutfit(null)
    setTab('outfits')
  }

  if (loading) return <div className="min-h-screen bg-[#f7f7f5]" />
  if (!session) return <AuthScreen />

  return (
    <div className="min-h-screen bg-[#f7f7f5]">
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-neutral-200 bg-[#f7f7f5]/95 px-4 backdrop-blur md:px-6">
        <button type="button" onClick={() => { setTab('outfits'); setAnalysisOutfit(null) }} className="text-lg font-semibold">outfeeder</button>
      </header>
      <div className="mx-auto max-w-[1600px] px-3 py-5 md:px-6">
        {tab === 'outfits' && (
          <OutfitsView
            outfits={outfits}
            outfitsLoaded={outfitsLoaded}
            setOutfits={setOutfits}
            selectedStatus={selectedStatus}
            setSelectedStatus={setSelectedStatus}
            analysisOutfit={analysisOutfit}
            categories={categories}
            setCategories={setCategories}
            items={items}
            setItems={setItems}
            onOpen={(outfit) => void openAnalysis(outfit)}
            onCompleteAnalysis={() => void completeAnalysis()}
            onShowLibrary={() => setTab('library')}
            addPhotoRequested={addPhotoRequested}
            onAddPhotoRequestHandled={() => setAddPhotoRequested(false)}
          />
        )}
        {tab === 'library' && (
          <LibraryView
            categories={categories}
            setCategories={setCategories}
            items={items}
            setItems={setItems}
            outfits={outfits}
            onSelectStatus={(status) => { setSelectedStatus(status); setTab('outfits') }}
            onAddPhoto={() => { setAddPhotoRequested(true); setTab('outfits') }}
          />
        )}
      </div>
    </div>
  )
}
