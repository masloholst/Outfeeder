import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, DragEvent as ReactDragEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import {
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  rectIntersection,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import type { CollisionDetection, DragEndEvent } from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ArrowRight, Check, ChevronUp, FolderInput, GripVertical, ImagePlus, Trash2, UnfoldHorizontal, Expand } from 'lucide-react'
import { backend, currentUserId, inProject, isAccount, loadProjects, projectFields, selectBackend, workKey } from './lib/backend'
import type { Project } from './lib/projects'
import { getErrorMessage } from './lib/errors'
import { LOCAL_USER_ID } from './lib/localBackend'
import { supabase } from './lib/supabase'
import { GripSensor } from './lib/gripSensor'
import { deleteDraft, getLastAnalysis, loadDrafts, saveDraft, setLastAnalysis } from './lib/cropDrafts'
import { isItemSaving, trackItemSave, waitForAllItemSaves, waitForItemSave } from './lib/itemSaves'
import CatLoader from './components/CatLoader'
import { startLoading, useIsLoading } from './lib/loading'
import { forgetAllPictures, forgetOtherPictures, getPictureUrl, getThumbnailUrl, rememberPicture } from './lib/storage'
import { cropImage, makeCropPreview, makePreviewSource } from './lib/cropImage'
import type { Area } from './lib/cropImage'
import { THUMBNAIL_HEIGHT } from './lib/thumbnails'
import AccountMenu from './components/AccountMenu'
import AuthScreen from './components/AuthScreen'
import DeviceMenu from './components/DeviceMenu'
import AppHeader from './components/AppHeader'
import VisualView from './components/VisualView'
import { openedOnVisualStudio } from './lib/studio'
import { ProjectsContext } from './lib/projectsContext'
import BackupReminder from './components/BackupReminder'
import GuestViewToggle from './components/GuestViewToggle'
import NavTab, { NavBar } from './components/NavTab'
import CategoryPicker from './components/CategoryPicker'
import DeleteCategoryDialog from './components/DeleteCategoryDialog'
import EditableCategoryName from './components/EditableCategoryName'
import MoveItemDialog from './components/MoveItemDialog'
import IconPicker from './components/IconPicker'
import { useCardRows } from './components/useCardRows'
import { getPictureRatio, usePictureMeasures } from './components/usePictureMeasures'
import { usePinchZoom } from './components/usePinchZoom'
import { useZoomableGallery } from './components/useZoomableGallery'
import { fillRows, getMaxFillScale } from './lib/filledRows'
import type { Size } from './lib/justifiedLayout'
import type { Category, Item, Outfit, OutfitStatus } from './types'

type Tab = 'outfits' | 'library' | 'visual' | 'compare'

const OUTFIT_STATUSES: OutfitStatus[] = ['outfits', 'in_progress', 'analyzed']

function useAppNavigation() {
  const [tab, setTab] = useState<Tab>(() => {
    const view = new URLSearchParams(window.location.search).get('view')
    if (view === 'library' || view === 'compare') return view
    return view === 'visual' || openedOnVisualStudio() ? 'visual' : 'outfits'
  })
  const [selectedStatus, setSelectedStatus] = useState<OutfitStatus>(() => {
    const status = new URLSearchParams(window.location.search).get('status')
    return status === 'in_progress' || status === 'analyzed' ? status : 'outfits'
  })

  useEffect(() => {
    const url = new URL(window.location.href)
    url.searchParams.delete('owner')
    url.searchParams.set('view', tab)
    url.searchParams.set('status', selectedStatus)
    window.history.replaceState(window.history.state, '', url)
  }, [tab, selectedStatus])

  return { tab, setTab, selectedStatus, setSelectedStatus }
}

// A light copy is enough for a picture of this height. Zoomed in pictures need the full one.
function fitsThumbnail(height: number) {
  return height * window.devicePixelRatio <= THUMBNAIL_HEIGHT * 1.1
}

function SignedImage({ path, bucket, thumbnail = false, className, alt, imageRef, imageLoad }: {
  path: string
  bucket: 'outfits' | 'item-crops'
  /** Shows a light copy that opens faster. */
  thumbnail?: boolean
  className?: string
  alt: string
  imageRef?: React.Ref<HTMLImageElement>
  imageLoad?: (image: HTMLImageElement) => void
}) {
  const [url, setUrl] = useState<string | null>(null)
  const [error, setError] = useState(false)
  const finishLoadingRef = useRef<() => void>(() => {})

  useLayoutEffect(() => {
    const finishLoading = startLoading()
    finishLoadingRef.current = finishLoading
    return finishLoading
  }, [path, bucket])

  useEffect(() => {
    let active = true
    setError(false)
    const opening = thumbnail ? getThumbnailUrl(bucket, path) : getPictureUrl(bucket, path)
    opening
      .then((value) => active && setUrl(value))
      .catch(() => {
        if (!active) return
        setError(true)
        finishLoadingRef.current()
      })
    return () => { active = false }
  }, [path, bucket, thumbnail])

  if (error) return <div className={`bg-neutral-100 ${className ?? ''}`} />
  if (!url) return <div className={`animate-pulse bg-neutral-100 ${className ?? ''}`} />
  return (
    <img
      ref={imageRef}
      crossOrigin="anonymous"
      src={url}
      className={className}
      alt={alt}
      draggable={false}
      onLoad={(event) => { finishLoadingRef.current(); imageLoad?.(event.currentTarget) }}
      onError={() => finishLoadingRef.current()}
    />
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

  const actionsClass = actionsVisible
    ? ''
    : 'pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-has-[:focus-visible]:pointer-events-auto group-has-[:focus-visible]:opacity-100'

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
          thumbnail={!size || fitsThumbnail(size.height)}
          alt=""
          imageLoad={onImageLoad}
          className="block h-full w-full object-cover"
        />
      </button>
      <button
        type="button"
        aria-label="Delete outfit"
        title="Delete"
        onClick={(event) => { event.stopPropagation(); onDelete() }}
        className={`absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full bg-white/95 shadow-sm transition ${actionsClass}`}
      >
        <Trash2 size={16} />
      </button>
      {outfit.status === 'outfits' && (
        <button
          type="button"
          aria-label="Move to In progress"
          title="Move to In progress"
          onClick={(event) => { event.stopPropagation(); onStartProcessing() }}
          className={`absolute bottom-2 right-2 flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500 text-white shadow-md transition hover:scale-105 hover:bg-emerald-600 ${actionsClass}`}
        >
          <ArrowRight size={18} strokeWidth={2.5} />
        </button>
      )}
    </article>
  )
}

function EmptyAnalysisHint() {
  return (
    <div className="flex items-end gap-8 pl-[calc(12.5%-8px)] text-neutral-500 sm:pl-[25px]">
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

function EmptyInspoHint({ isNewUser, onAddPhotos }: { isNewUser: boolean; onAddPhotos: () => void }) {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center px-4 text-center">
      <ImagePlus size={44} strokeWidth={1.3} aria-hidden="true" className="text-neutral-400" />
      <p className="mt-4 text-balance text-xl font-semibold">
        {isNewUser ? 'To get started, add outfits you like' : 'Add more outfits you like'}
      </p>
      <p className="mt-1 text-balance text-sm text-neutral-600">Save photos or screenshots of looks that inspire you.</p>
      <button
        type="button"
        onClick={onAddPhotos}
        className="mt-5 rounded-lg bg-emerald-700 px-5 py-3 text-white hover:bg-emerald-800"
      >
        Add photos
      </button>
    </div>
  )
}

function KanbanColumn({ status, outfits, emptyHint, onOpen, onDelete, onStartProcessing }: {
  status: OutfitStatus
  outfits: Outfit[]
  emptyHint: React.ReactNode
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
      {emptyHint || (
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

function StatusTab({ status, selected, onSelect }: {
  status: OutfitStatus
  selected: boolean
  onSelect: () => void
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `status-tab-${status}`, data: { status } })
  return <NavTab section={status} buttonRef={setNodeRef} selected={selected} highlighted={isOver} onSelect={onSelect} />
}

// The tabs are sticky, so their position is read from the page: cached rects go stale when it scrolls.
const detectBoardCollision: CollisionDetection = (args) => {
  const isTab = (id: string | number) => String(id).startsWith('status-tab-')
  const point = args.pointerCoordinates
  const tab = point && args.droppableContainers.find((container) => {
    const bounds = isTab(container.id) ? container.node.current?.getBoundingClientRect() : null
    return bounds && point.x >= bounds.left && point.x <= bounds.right && point.y >= bounds.top && point.y <= bounds.bottom
  })
  if (tab) return [{ id: tab.id }]
  return rectIntersection({
    ...args,
    droppableContainers: args.droppableContainers.filter((container) => !isTab(container.id)),
  })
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
  pendingCrops,
  setPendingCrops,
  onOpen,
  onCompleteAnalysis,
  onLeaveAnalysis,
  onShowLibrary,
  onShowVisual,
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
  pendingCrops: PendingCrop[]
  setPendingCrops: React.Dispatch<React.SetStateAction<PendingCrop[]>>
  onOpen: (outfit: Outfit) => void
  onCompleteAnalysis: () => void
  onLeaveAnalysis: () => void
  onShowLibrary: () => void
  onShowVisual: (tab: 'visual' | 'compare') => void
  addPhotoRequested: boolean
  onAddPhotoRequestHandled: () => void
}) {
  const [uploadingCount, setUploadingCount] = useState(0)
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

  const upload = useCallback(async (file: File, index = 0) => {
    const userId = currentUserId
    const id = crypto.randomUUID()
    const extension = file.name.split('.').pop()?.toLowerCase() || 'jpg'
    const path = `${userId}/${id}.${extension}`
    const uploadResult = await backend.storage.from('outfits').upload(path, file, {
      cacheControl: '3600',
      upsert: false,
      contentType: file.type,
    })
    if (uploadResult.error) throw uploadResult.error
    // New photos go on top. The index keeps photos added together in the order shown on screen.
    const firstOrder = outfits.filter((o) => o.status === 'outfits').reduce((min, o) => Math.min(min, o.sort_order), 0)
    const { data, error } = await backend
      .from('outfits')
      .insert({ id, user_id: userId, image_path: path, status: 'outfits', sort_order: firstOrder - 1 - index, ...projectFields() })
      .select()
      .single()
    if (error) throw error
    rememberPicture('outfits', path, file)
    setOutfits((current) => [data as Outfit, ...current])
  }, [outfits, setOutfits])

  const handleFiles = useCallback(async (files: File[]) => {
    setSelectedStatus('outfits')
    const images = files.filter((file) => file.type.startsWith('image/'))
    setUploadingCount((count) => count + images.length)
    for (const [index, file] of images.entries()) {
      try {
        await upload(file, index)
      } catch {
        setUploadErrors((current) => [...current, { file, key: `${file.name}-${file.lastModified}-${crypto.randomUUID()}` }])
      } finally {
        setUploadingCount((count) => count - 1)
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
    await waitForAllItemSaves()
    const { count, error } = await backend
      .from('items')
      .select('id', { count: 'exact', head: true })
      .eq('source_outfit_id', outfit.id)
    if (error) return
    if ((count ?? 0) > 0) {
      await backend.from('outfits').update({ archived: true }).eq('id', outfit.id)
    } else {
      await backend.storage.from('outfits').remove([outfit.image_path])
      await backend.from('outfits').delete().eq('id', outfit.id)
    }
    setOutfits((current) => current.filter((item) => item.id !== outfit.id))
  }

  async function moveToProcessing(outfit: Outfit) {
    setStatusError(null)
    const { error } = await backend
      .from('outfits')
      .update({ status: 'in_progress' })
      .eq('id', outfit.id)
    if (error) {
      setStatusError('Couldn’t move the outfit to In progress. Please try again.')
      return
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
    if (active.status !== targetStatus) {
      await backend.from('outfits').update({ status: targetStatus }).eq('id', activeId)
    }
    await Promise.all(reordered.map((item, index) =>
      backend.from('outfits').update({ sort_order: index }).eq('id', item.id)
    ))
  }

  function selectStatus(status: OutfitStatus) {
    setSelectedStatus(status)
    if (status !== 'in_progress' || analysisOutfit) return
    const activeOutfits = outfits
      .filter((item) => item.status === 'in_progress' && !item.archived)
      .sort((a, b) => a.sort_order - b.sort_order)
    const lastId = getLastAnalysis(workKey())
    const activeOutfit = activeOutfits.find((item) => item.id === lastId) ?? activeOutfits[0]
    if (activeOutfit) onOpen(activeOutfit)
  }

  const visibleOutfits = outfits
    .filter((item) => item.status === selectedStatus && !item.archived)
    .sort((a, b) => a.sort_order - b.sort_order)
  const isEmpty = outfitsLoaded && visibleOutfits.length === 0
  const emptyHint = isEmpty && selectedStatus === 'outfits'
    ? <EmptyInspoHint isNewUser={outfits.length === 0} onAddPhotos={() => fileInput.current?.click()} />
    : isEmpty && selectedStatus === 'in_progress'
      ? <EmptyAnalysisHint />
      : null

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
      {uploadingCount > 0 && (
        <CatLoader
          showLabel
          size={120}
          label={uploadingCount === 1 ? 'Adding photo' : `Adding ${uploadingCount} photos`}
          className="pointer-events-none fixed bottom-6 left-1/2 z-30 -translate-x-1/2 rounded-2xl border border-neutral-200 bg-white/90 px-6 py-3 shadow-lg"
        />
      )}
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
      <DndContext sensors={sensors} collisionDetection={detectBoardCollision} onDragEnd={onDragEnd}>
        <NavBar>
          {OUTFIT_STATUSES.map((status) => (
            <StatusTab
              key={status}
              status={status}
              selected={selectedStatus === status}
              onSelect={() => selectStatus(status)}
            />
          ))}
          <NavTab section="library" onSelect={onShowLibrary} />
          {isAccount() && <NavTab section="visual" onSelect={() => onShowVisual('visual')} />}
          {isAccount() && <NavTab section="compare" onSelect={() => onShowVisual('compare')} />}
        </NavBar>
        {selectedStatus === 'in_progress' && analysisOutfit ? (
          <AnalysisView
            key={analysisOutfit.id}
            outfit={analysisOutfit}
            categories={categories}
            setCategories={setCategories}
            items={items}
            setItems={setItems}
            pendingCrops={pendingCrops}
            setPendingCrops={setPendingCrops}
            onComplete={onCompleteAnalysis}
            onDelete={() => { const outfit = analysisOutfit; void deleteOutfit(outfit).then(onLeaveAnalysis) }}
          />
        ) : (
          <KanbanColumn
            status={selectedStatus}
            outfits={visibleOutfits}
            emptyHint={emptyHint}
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
  outfitId: string
  createdAt: number
  /** The full quality cut-out. It is still being made when the preview appears. */
  blob: Promise<Blob>
  preview: string
  error?: string
}

// Items are kept oldest first and displayed in reverse, so a new crop appears at the front.
function sortByOutfitOrder(items: Item[]) {
  return [...items].sort((a, b) =>
    (a.outfit_sort_order ?? Infinity) === (b.outfit_sort_order ?? Infinity)
      ? a.created_at.localeCompare(b.created_at)
      : (a.outfit_sort_order ?? Infinity) - (b.outfit_sort_order ?? Infinity)
  )
}

function SortableSavedItem({ item, category, size, onImageLoad, onUpdateIcon, onDelete }: {
  item: Item
  category?: Category
  /** Size of the picture area. Unknown until the list has been measured. */
  size?: Size
  onImageLoad: (image: HTMLImageElement) => void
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
      className={`max-w-full rounded-xl border border-neutral-300 bg-white/70 p-2.5 shadow-md ${
        isDragging ? 'relative z-10 opacity-70' : ''
      }`}
    >
      <div className="flex items-center justify-center" style={size ?? { height: 192 }}>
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
            thumbnail={!size || fitsThumbnail(size.height)}
            alt=""
            imageLoad={onImageLoad}
            className="block h-full w-auto max-w-full rounded-lg object-contain"
          />
          {item.saving && (
            <CatLoader size={60} label="Saving" className="pointer-events-none absolute bottom-1.5 left-1/2 -translate-x-1/2 rounded-full bg-white/85 p-1.5 shadow-sm" />
          )}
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
        <div className="mt-1.5 flex items-center justify-center gap-2 px-1 text-xl text-neutral-700" style={{ width: size?.width }}>
          <IconPicker
            iconKey={category.icon_key}
            label={category.name}
            iconClassName="h-12 w-12 shrink-0"
            buttonClassName="h-12 w-12 shrink-0"
            onSelect={(iconKey) => onUpdateIcon(category, iconKey)}
          />
          <span className="min-w-0 truncate">{category.name}</span>
        </div>
      )}
    </div>
  )
}

const isAlreadySaved = (error: { message: string }) => /already exists|duplicate/i.test(error.message)

// Shows the item right away and saves it in the background. If that fails, the crop comes back.
// Until then the draft stays on the device, so closing the app does not lose the item.
function startItemSave(
  crop: PendingCrop,
  draftItem: { id: string; categoryId: string },
  sortOrder: number,
  setItems: React.Dispatch<React.SetStateAction<Item[]>>,
  setPendingCrops: React.Dispatch<React.SetStateAction<PendingCrop[]>>,
) {
  const target = backend
  const userId = currentUserId
  const { id, categoryId } = draftItem
  const path = `${userId}/${id}.jpg`
  const row = {
    id,
    user_id: userId,
    source_outfit_id: crop.outfitId,
    category_id: categoryId,
    image_path: path,
    sort_order: sortOrder,
    created_at: new Date().toISOString(),
    ...projectFields(),
  }
  const draft = { id: crop.id, userId: workKey(), outfitId: crop.outfitId, blob: crop.blob, createdAt: crop.createdAt }
  saveDraft({ ...draft, item: draftItem })
  rememberPicture('item-crops', path, crop.blob)
  setPendingCrops((current) => current.filter((entry) => entry.id !== crop.id))
  setItems((current) => [...current, { ...row, saving: true }])

  async function save() {
    try {
      const upload = await target.storage.from('item-crops').upload(path, await crop.blob, {
        cacheControl: '3600',
        upsert: false,
        contentType: 'image/jpeg',
      })
      // A resumed save may find that the previous attempt had already got this far.
      if (upload.error && !isAlreadySaved(upload.error)) throw upload.error
      const { error } = await target.from('items').insert(row)
      if (error && !isAlreadySaved(error)) {
        await target.storage.from('item-crops').remove([path])
        throw error
      }
      deleteDraft(crop.id)
      setItems((current) => current.map((item) => item.id === id ? { ...item, saving: false } : item))
    } catch (error) {
      console.error('Could not save item', error)
      saveDraft(draft)
      setItems((current) => current.filter((item) => item.id !== id))
      setPendingCrops((current) => [...current, { ...crop, error: getErrorMessage(error, 'Couldn’t save the item.') }])
    }
  }
  trackItemSave(id, save())
}

// Long enough to see the button fill with green before the analysis closes.
const FINISH_FILL_MS = 250

/** Throws this picture away instead of finishing it; the first tap only asks to tap again. */
function DeleteAnalysisButton({ onDelete, className }: { onDelete: () => void; className: string }) {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!asking) return
    const timer = window.setTimeout(() => setAsking(false), 4000)
    return () => window.clearTimeout(timer)
  }, [asking])
  return (
    <button
      type="button"
      disabled={busy}
      aria-label={asking ? 'Tap again to delete this picture' : 'Delete this picture'}
      title={asking ? 'Tap again to delete' : 'Delete'}
      onClick={() => {
        if (!asking) { setAsking(true); return }
        setBusy(true)
        onDelete()
      }}
      className={`flex min-w-9 items-center justify-center gap-1.5 rounded-full border px-2.5 text-sm ${asking ? 'border-red-600 bg-red-600 text-white' : 'border-neutral-300 bg-white text-neutral-600 hover:bg-neutral-50'} ${className}`}
    >
      <Trash2 size={18} />
      {asking && <span>Tap again to delete</span>}
    </button>
  )
}

function FinishButton({ onComplete, iconSize, className }: {
  onComplete: () => void
  iconSize: number
  className: string
}) {
  const [filled, setFilled] = useState(false)
  const timerRef = useRef<number | null>(null)

  function finish() {
    if (timerRef.current !== null) return
    setFilled(true)
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null
      onComplete()
    }, FINISH_FILL_MS)
  }

  return (
    <button
      type="button"
      onClick={finish}
      aria-label="Finish analysis"
      title="Finish analysis"
      className={`flex shrink-0 items-center justify-center rounded-full border-[2.5px] border-emerald-700 transition-colors duration-150 active:bg-emerald-700 active:text-white ${filled ? 'bg-emerald-700 text-white' : 'bg-white text-emerald-700 hover:bg-emerald-50'} ${className}`}
    >
      <Check size={iconSize} strokeWidth={2.5} />
    </button>
  )
}

// On touch screens a quick swipe over the photo scrolls the page, and a calm movement cuts out an item.
// The first movement decides: after this distance or time. Speeds are in pixels per millisecond.
const DECISION_DISTANCE = 12
const DECISION_MS = 120
const SWIPE_START_SPEED = 0.25
// A whole gesture faster than this is a swipe, even if it started slowly.
const SWIPE_SPEED = 0.7

type Gesture = 'undecided' | 'select' | 'swipe'

function AnalysisView({ outfit, categories, setCategories, items, setItems, pendingCrops, setPendingCrops, onComplete, onDelete }: {
  onDelete: () => void
  outfit: Outfit
  categories: Category[]
  setCategories: React.Dispatch<React.SetStateAction<Category[]>>
  items: Item[]
  setItems: React.Dispatch<React.SetStateAction<Item[]>>
  pendingCrops: PendingCrop[]
  setPendingCrops: React.Dispatch<React.SetStateAction<PendingCrop[]>>
  onComplete: () => void
}) {
  const imageRef = useRef<HTMLImageElement>(null)
  const imagePanelRef = useRef<HTMLDivElement>(null)
  const [imageRatio, setImageRatio] = useState<number | null>(null)
  const previewSourceRef = useRef<HTMLCanvasElement | null>(null)
  const selectionBoxRef = useRef<HTMLDivElement>(null)
  const selectionRef = useRef<Area | null>(null)
  const startRef = useRef<{ x: number; y: number } | null>(null)
  const gestureRef = useRef<Gesture>('select')
  // Where and when the finger came down and when it first moved, in screen coordinates.
  const touchRef = useRef({ x: 0, y: 0, time: 0, movedAt: 0 })
  const lastSaveRef = useRef(0)
  const cropsRef = useRef<HTMLElement>(null)
  const pending = pendingCrops.filter((crop) => crop.outfitId === outfit.id)
  const pendingCount = pending.length
  const lastPendingCountRef = useRef(pendingCount)

  // On phones the photo fills the screen: go down to the categories after cutting out an item,
  // and back to the photo once everything is sorted.
  useEffect(() => {
    const lastCount = lastPendingCountRef.current
    lastPendingCountRef.current = pendingCount
    if (lastCount === pendingCount || window.innerWidth >= 640) return
    if (pendingCount > lastCount) cropsRef.current?.scrollIntoView({ block: 'start' })
    else if (pendingCount === 0) window.scrollTo({ top: 0 })
  }, [pendingCount])
  const saved = sortByOutfitOrder(items.filter((item) => item.source_outfit_id === outfit.id))
  const [cropError, setCropError] = useState<string | null>(null)
  const [categoryError, setCategoryError] = useState<string | null>(null)
  const [itemOrderError, setItemOrderError] = useState<string | null>(null)
  const savedItemSensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  useEffect(() => {
    // The request is only sent once the query is awaited or given a callback.
    backend.from('outfits').update({ status: 'in_progress' }).eq('id', outfit.id)
      .then(({ error }) => { if (error) console.error('Could not move the outfit to In progress', error) })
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

  function onPhotoLoad(image: HTMLImageElement) {
    setImageRatio(image.naturalWidth / image.naturalHeight)
    previewSourceRef.current = null
    // Let the photo appear first.
    window.setTimeout(() => {
      if (imageRef.current !== image) return
      try {
        previewSourceRef.current = makePreviewSource(image)
      } catch (error) {
        console.warn('Could not prepare the photo for quick previews', error)
      }
    }, 100)
  }

  // Moves the frame without rendering the whole screen again on every movement of the finger.
  function showSelection(selection: Area | null) {
    selectionRef.current = selection
    const box = selectionBoxRef.current
    const bounds = selection && getImageBounds()
    if (!box) return
    box.hidden = !bounds
    if (!bounds) return
    box.style.left = `${bounds.left + selection.x}px`
    box.style.top = `${bounds.top + selection.y}px`
    box.style.width = `${selection.width}px`
    box.style.height = `${selection.height}px`
  }

  // The browser scrolls the page unless the first real movement is cancelled, so decide right there.
  useEffect(() => {
    const panel = imagePanelRef.current
    if (!panel) return
    const onTouchMove = (event: TouchEvent) => {
      if (event.touches.length > 1) {
        startRef.current = null
        showSelection(null)
        return
      }
      const touch = touchRef.current
      if (!touch.movedAt) touch.movedAt = event.timeStamp
      if (gestureRef.current === 'undecided') {
        const { clientX, clientY } = event.touches[0]
        const time = Math.max(1, event.timeStamp - touch.time)
        const distance = Math.hypot(clientX - touch.x, clientY - touch.y)
        if (time >= DECISION_MS) gestureRef.current = 'select'
        else if (distance >= DECISION_DISTANCE) {
          gestureRef.current = distance / time >= SWIPE_START_SPEED ? 'swipe' : 'select'
        }
      }
      if (gestureRef.current === 'select' && startRef.current && event.cancelable) event.preventDefault()
    }
    panel.addEventListener('touchmove', onTouchMove, { passive: false })
    return () => panel.removeEventListener('touchmove', onTouchMove)
  })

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
      showSelection(null)
      return
    }
    startRef.current = point
    gestureRef.current = event.pointerType === 'mouse' ? 'select' : 'undecided'
    touchRef.current = { x: event.clientX, y: event.clientY, time: event.timeStamp, movedAt: 0 }
    showSelection({ x: point.x, y: point.y, width: 0, height: 0 })
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const start = startRef.current
    if (!start || gestureRef.current !== 'select') return
    const bounds = getImageBounds()
    const rawPoint = pointerPoint(event)
    if (!bounds || !rawPoint) return
    const point = {
      x: Math.max(0, Math.min(bounds.width, rawPoint.x)),
      y: Math.max(0, Math.min(bounds.height, rawPoint.y)),
    }
    showSelection({
      x: Math.min(start.x, point.x),
      y: Math.min(start.y, point.y),
      width: Math.abs(point.x - start.x),
      height: Math.abs(point.y - start.y),
    })
  }

  function onPointerUp(event: ReactPointerEvent<HTMLDivElement>) {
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
    }
    startRef.current = null
    showSelection(null)
    if (event.pointerType !== 'mouse') {
      if (gestureRef.current !== 'select') return
      const touch = touchRef.current
      const distance = Math.hypot(event.clientX - touch.x, event.clientY - touch.y)
      if (distance / Math.max(1, event.timeStamp - touch.movedAt) > SWIPE_SPEED) {
        window.scrollBy({ top: touch.y - event.clientY, behavior: 'smooth' })
        return
      }
    }
    const image = imageRef.current
    if (!cropSelection || !image || !bounds) return
    if (cropSelection.width < 10 || cropSelection.height < 10) return
    const scaleX = image.naturalWidth / bounds.width
    const scaleY = image.naturalHeight / bounds.height
    const area = {
      x: cropSelection.x * scaleX,
      y: cropSelection.y * scaleY,
      width: cropSelection.width * scaleX,
      height: cropSelection.height * scaleY,
    }
    const id = crypto.randomUUID()
    const showError = (error: unknown) => {
      console.error('Could not create outfit crop', error)
      setPendingCrops((current) => current.filter((crop) => crop.id !== id))
      setCropError('Couldn’t crop the image. Please select the area again.')
    }
    try {
      previewSourceRef.current ??= makePreviewSource(image)
      const preview = makeCropPreview(image, previewSourceRef.current, area)
      const draft = { id, outfitId: outfit.id, blob: cropImage(image, area), createdAt: Date.now() }
      draft.blob.catch(showError)
      saveDraft({ ...draft, userId: workKey() })
      setPendingCrops((current) => [...current, { ...draft, preview }])
      setCropError(null)
    } catch (error) {
      showError(error)
    }
  }

  function onPointerCancel() {
    startRef.current = null
    showSelection(null)
  }

  function saveCrop(crop: PendingCrop, categoryId: string) {
    // The next crop takes this one's place, so a double click must not sort it too.
    if (performance.now() - lastSaveRef.current < 400) return
    lastSaveRef.current = performance.now()
    const sortOrder = saved.filter((item) => item.category_id === categoryId).length
    startItemSave(crop, { id: crypto.randomUUID(), categoryId }, sortOrder, setItems, setPendingCrops)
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
      const { data, error } = await backend
        .from('categories')
        .insert({ user_id: currentUserId, name, sort_order: 0, icon_key: iconKey, ...projectFields() })
        .select()
        .single()
      if (error) throw error
      category = data as Category
    } catch (error) {
      console.error('Could not create category', error)
      setCategoryError(getErrorMessage(error, 'Couldn’t create the category.'))
      return false
    }

    const nextCategories = [
      category,
      ...orderedCategories.map((entry, index) => ({ ...entry, sort_order: index + 1 })),
    ]
    setCategories(nextCategories)
    try {
      const results = await Promise.all(nextCategories.slice(1).map((entry) =>
        backend.from('categories').update({ sort_order: entry.sort_order }).eq('id', entry.id)
      ))
      if (results.some((result) => result.error)) throw new Error('Category order update failed')
    } catch (error) {
      console.error('Could not shift categories after creation', error)
      setCategoryError('Category created, but the order couldn’t be fully saved.')
    }
    return true
  }

  async function reorderCategories(reordered: Category[]) {
    const previous = [...categories].sort((a, b) => a.sort_order - b.sort_order)
    setCategories(reordered)
    setCategoryError(null)
    try {
      const results = await Promise.all(reordered.map((category) =>
        backend.from('categories').update({ sort_order: category.sort_order }).eq('id', category.id)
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
    try {
      const { error } = await backend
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
    await waitForAllItemSaves()
    const results = await Promise.all(reordered.map((item, index) =>
      backend.from('items').update({ outfit_sort_order: index }).eq('id', item.id)
    ))
    const failed = results.find((result) => result.error)
    if (failed) {
      console.error('Could not save item order', failed.error)
      applyOutfitOrder(previous)
      setItemOrderError('Couldn’t save the item order.')
    }
  }

  async function deleteSavedItem(item: Item) {
    await waitForItemSave(item.id)
    await backend.storage.from('item-crops').remove([item.image_path])
    await backend.from('items').delete().eq('id', item.id)
    setItems((current) => current.filter((entry) => entry.id !== item.id))
  }

  function renderCategoryChoices(crop: PendingCrop) {
    return (
      <CategoryPicker
        categories={categories}
        onReorder={(reordered) => void reorderCategories(reordered)}
        onCreate={createCategory}
        onUpdateIcon={(category, iconKey) => void updateCategoryIcon(category, iconKey)}
        onSelect={(category) => saveCrop(crop, category.id)}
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
            onClick={() => {
              deleteDraft(crop.id)
              setPendingCrops((current) => current.filter((item) => item.id !== crop.id))
            }}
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
  // Phones: the photo takes the rest of the screen, minus a strip that shows there are items below it.
  const photoVariables = {
    '--photo-ratio': imageRatio ?? 0.6,
    '--photo-height': `calc(100dvh - ${pending.length + saved.length > 0 ? 171 : 131}px)`,
  } as React.CSSProperties
  const cardRows = useCardRows(displayedItems.map((item) => ({
    imagePath: item.image_path,
    label: categories.find((entry) => entry.id === item.category_id)?.name ?? '',
  })))

  return (
    <main className="-mt-3 flex flex-col bg-[#f7f7f5] max-sm:-mb-5 sm:min-h-[calc(100vh-190px)] lg:mt-0">
      {/* Phones: floats over the photo and sticks below the navigation without taking up space. */}
      <div className="pointer-events-none sticky top-[123px] z-10 flex h-0 justify-end gap-2 sm:top-[64px] lg:hidden">
        <DeleteAnalysisButton onDelete={onDelete} className="pointer-events-auto h-12 shadow-md" />
        <FinishButton onComplete={onComplete} iconSize={26} className="pointer-events-auto h-12 w-12 shadow-md" />
      </div>
      <header className="hidden h-12 shrink-0 items-center justify-end gap-2 border-y border-neutral-200 px-3 lg:flex">
        <DeleteAnalysisButton onDelete={onDelete} className="h-9 shadow-sm" />
        <FinishButton onComplete={onComplete} iconSize={22} className="h-9 w-9 shadow-sm" />
      </header>
      <div className="grid flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(700px,1fr)]">
        <div
          ref={imagePanelRef}
          style={photoVariables}
          className="relative flex min-w-0 items-center justify-center overflow-hidden border-b border-neutral-200 select-none [-webkit-touch-callout:none] sm:h-[42vh] sm:min-h-[220px] sm:touch-pan-y lg:h-[calc(100vh-240px)] lg:min-h-[320px] lg:border-b-0 lg:border-r"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
        >
          <SignedImage
            imageRef={imageRef}
            imageLoad={onPhotoLoad}
            path={outfit.image_path}
            bucket="outfits"
            alt=""
            className="block max-sm:aspect-[var(--photo-ratio)] max-sm:w-[min(100%,calc(var(--photo-height)*var(--photo-ratio)))] max-sm:touch-pan-y sm:h-full sm:w-full sm:object-contain"
          />
          <div
            ref={selectionBoxRef}
            hidden
            className="pointer-events-none absolute border-2 border-white bg-white/20"
          />
        </div>
        <aside ref={cropsRef} className="min-w-0 scroll-mt-[115px] p-4 max-sm:empty:p-0">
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
                <div ref={cardRows.containerRef} className="flex flex-wrap items-start gap-3">
                  {displayedItems.map((item, index) => (
                    <SortableSavedItem
                      key={item.id}
                      item={item}
                      size={cardRows.sizes[index]}
                      onImageLoad={(image) => cardRows.reportImage(item.image_path, image)}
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

function SortableLibraryItem({ item, size, onImageLoad, expanded, actionsVisible, onShowActions, onExpand, onMove, onDelete, categoryName }: {
  item: Item
  /** Set on phones, where the pictures fill whole rows. */
  size?: Size
  onImageLoad: (image: HTMLImageElement) => void
  expanded: boolean
  actionsVisible: boolean
  onShowActions: () => void
  onExpand: () => void
  onMove: () => void
  onDelete: () => void
  categoryName: string
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
    data: { type: 'item', categoryId: item.category_id },
  })
  const [outfitPath, setOutfitPath] = useState<string | null>(null)
  const touchRef = useRef(false)

  useEffect(() => {
    if (!expanded) return
    backend
      .from('outfits')
      .select('image_path')
      .eq('id', item.source_outfit_id)
      .single()
      .then(({ data }) => setOutfitPath(data?.image_path ?? null))
  }, [expanded, item.source_outfit_id])

  return (
    <article
      ref={setNodeRef}
      data-gallery-id={item.id}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`${isDragging ? 'opacity-40' : ''} ${size && expanded ? 'w-full' : ''}`}
    >
      <div
        className={`group relative flex items-center ${size ? '' : 'h-40 w-fit sm:h-48'}`}
        style={size}
        {...attributes}
        {...listeners}
        onPointerDownCapture={(event) => { touchRef.current = event.pointerType === 'touch' }}
        onClick={() => { if (touchRef.current) onShowActions() }}
      >
        <SignedImage
          path={item.image_path}
          bucket="item-crops"
          thumbnail={!size || fitsThumbnail(size.height)}
          alt={categoryName}
          imageLoad={onImageLoad}
          className={`block rounded-lg ${size ? 'h-full w-full object-cover' : 'h-40 w-auto max-w-none object-contain sm:h-48'}`}
        />
        {/* Touch screens have no hover: a tap shows the buttons. Hidden ones must not react to it. */}
        <div className={`absolute bottom-2 left-1 right-2 flex flex-wrap justify-end gap-1 transition ${
          actionsVisible
            ? ''
            : 'pointer-events-none opacity-0 focus-within:pointer-events-auto focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100'
        }`}>
          <button
            type="button"
            aria-label="Move to another category"
            title="Move to another category"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => { e.stopPropagation(); onMove() }}
            className="rounded-full bg-white p-2"
          >
            <FolderInput size={14} />
          </button>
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

const LIBRARY_GAP = 8

const isPhoneWidth = () => window.innerWidth < 640

/** The items of one category. On phones they fill whole rows, about three in each. */
function LibraryItems({ items, scale, expanded, renderItem }: {
  items: Item[]
  scale: number
  expanded: Set<string>
  renderItem: (item: Item, size: Size | undefined, onImageLoad: (image: HTMLImageElement) => void) => React.ReactNode
}) {
  const { containerRef, containerWidth, ratios, reportImage } = usePictureMeasures(items.map((item) => item.image_path))
  const sizes: Size[] = []
  if (containerWidth > 0 && isPhoneWidth()) {
    // An expanded item takes a row of its own, so the rows before and after it are laid out separately.
    let start = 0
    items.forEach((item, index) => {
      if (!expanded.has(item.id)) return
      sizes.push(...fillRows(ratios.slice(start, index), containerWidth, LIBRARY_GAP, scale))
      sizes.push(...fillRows([ratios[index]], containerWidth, LIBRARY_GAP, scale))
      start = index + 1
    })
    sizes.push(...fillRows(ratios.slice(start), containerWidth, LIBRARY_GAP, scale))
  }
  return (
    <div ref={containerRef} className="flex flex-wrap items-start gap-2">
      {items.map((item, index) => renderItem(item, sizes[index], (image) => reportImage(item.image_path, image)))}
    </div>
  )
}

const PREVIEW_COUNT = 4

/** A category is a small tile with its first items. A tap opens it across the whole width. */
function SortableLibraryCategory({ category, items, open, onToggle, isNameTaken, onRename, onUpdateIcon, onDelete, children }: {
  category: Category
  items: Item[]
  open: boolean
  onToggle: () => void
  isNameTaken: (name: string) => boolean
  onRename: (name: string) => void
  onUpdateIcon: (iconKey: string | null) => void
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
  const sectionRef = useRef<HTMLElement | null>(null)
  const wasOpenRef = useRef(open)

  // Opening and closing changes the height of the page, so keep the category in view.
  useEffect(() => {
    if (wasOpenRef.current === open) return
    wasOpenRef.current = open
    // The rows of an open category are measured first, so wait until they are on the screen.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => sectionRef.current?.scrollIntoView({ block: open ? 'start' : 'nearest' }))
    })
    return () => cancelAnimationFrame(frame)
  }, [open])

  const previewItems = items.slice(0, PREVIEW_COUNT)

  return (
    <section
      ref={(element) => { sectionRef.current = element; setNodeRef(element) }}
      aria-label={category.name}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      // The whole tile can be held and dragged. In an open category only the grip moves it.
      {...(open ? {} : listeners)}
      onClick={open ? undefined : (event) => {
        if (event.target instanceof Element && event.target.closest('button, [role="dialog"]')) return
        onToggle()
      }}
      className={`min-w-0 scroll-mb-4 scroll-mt-[123px] rounded-xl border border-neutral-300 bg-white/70 p-2 shadow-sm ${
        open ? 'col-span-full' : 'cursor-pointer select-none [-webkit-touch-callout:none] hover:border-neutral-400'
      } ${isDragging ? 'relative z-10 opacity-60 shadow-lg' : ''}`}
    >
      <div className={`flex items-center ${
        open ? 'sticky top-[115px] z-10 -mx-2 -mt-2 mb-1 gap-1 rounded-t-xl bg-[#fbfbfa] p-2 sm:top-[58px]' : ''
      }`}>
        {open && (
          <button
            type="button"
            onClick={onToggle}
            aria-expanded
            aria-label={`Collapse category ${category.name}`}
            title="Collapse category"
            className="mr-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-neutral-300 bg-white text-emerald-700 transition hover:border-emerald-700"
          >
            <ChevronUp size={20} strokeWidth={2} />
          </button>
        )}
        <button
          ref={setActivatorNodeRef}
          type="button"
          data-grip
          aria-label={`Move category ${category.name}`}
          title="Drag to reorder category"
          className="-ml-1.5 flex h-10 w-8 shrink-0 touch-none cursor-grab items-center justify-center text-neutral-500 hover:text-neutral-700 active:cursor-grabbing"
          {...attributes}
          {...(open ? listeners : {})}
        >
          <GripVertical size={24} />
        </button>
        <IconPicker
          iconKey={category.icon_key}
          label={category.name}
          iconClassName="h-10 w-10"
          buttonClassName="h-11 w-11 shrink-0"
          opensOn="tap"
          onSelect={onUpdateIcon}
        />
        <div className="min-w-0 flex-1">
          {open && <EditableCategoryName name={category.name} isTaken={isNameTaken} onRename={onRename} />}
        </div>
        <button
          type="button"
          onClick={onDelete}
          aria-label={`Delete category ${category.name}`}
          title="Delete category"
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-neutral-500 transition hover:bg-neutral-200 hover:text-red-600 ${open ? '' : '-mr-1.5'}`}
        >
          <Trash2 size={22} strokeWidth={1.6} />
        </button>
      </div>
      {!open && (
        // The name has a line of its own, so that long names fit in a narrow tile.
        <h2 className="mb-1.5 text-lg font-medium leading-6">
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={false}
            title={category.name}
            className="block w-full truncate px-0.5 text-left"
          >
            {category.name}
          </button>
        </h2>
      )}
      {open ? children : (
        <div className="grid grid-cols-2 gap-1">
          {Array.from({ length: PREVIEW_COUNT }, (_, index) => (
            <div key={previewItems[index]?.id ?? index} className="aspect-square overflow-hidden rounded-lg bg-neutral-100">
              {previewItems[index] && (
                <SignedImage
                  path={previewItems[index].image_path}
                  bucket="item-crops"
                  thumbnail
                  alt=""
                  className="block h-full w-full object-cover"
                />
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

// A dragged category only looks for other categories, and an item for items of its own category.
const detectLibraryCollision: CollisionDetection = (args) => {
  const dragged = args.active.data.current
  return closestCenter({
    ...args,
    droppableContainers: args.droppableContainers.filter(({ data }) =>
      data.current?.type === dragged?.type && data.current?.categoryId === dragged?.categoryId
    ),
  })
}

function LibraryView({ categories, setCategories, items, setItems, onSelectStatus, onShowVisual }: {
  categories: Category[]
  setCategories: React.Dispatch<React.SetStateAction<Category[]>>
  items: Item[]
  setItems: React.Dispatch<React.SetStateAction<Item[]>>
  onSelectStatus: (status: OutfitStatus) => void
  onShowVisual: (tab: 'visual' | 'compare') => void
}) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [libraryError, setLibraryError] = useState<string | null>(null)
  const [categoryToDelete, setCategoryToDelete] = useState<Category | null>(null)
  const [itemToMove, setItemToMove] = useState<Item | null>(null)
  const [actionsItemId, setActionsItemId] = useState<string | null>(null)
  const [openIds, setOpenIds] = useState<Set<string>>(new Set())
  const sensors = useSensors(
    useSensor(GripSensor, { activationConstraint: { distance: 4 } }),
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  )
  const galleryRef = useRef<HTMLDivElement>(null)
  const scale = usePinchZoom(galleryRef, () => {
    const width = galleryRef.current?.clientWidth
    const openItems = items.filter((item) => openIds.has(item.category_id))
    if (!width || !isPhoneWidth() || openItems.length === 0) return null
    return getMaxFillScale(openItems.map((item) => getPictureRatio(item.image_path)), width, LIBRARY_GAP)
  })

  async function deleteItem(item: Item) {
    await waitForItemSave(item.id)
    await backend.storage.from('item-crops').remove([item.image_path])
    await backend.from('items').delete().eq('id', item.id)
    setItems((current) => current.filter((entry) => entry.id !== item.id))
  }

  async function moveItem(item: Item, category: Category): Promise<string | null> {
    const lastOrder = items
      .filter((entry) => entry.category_id === category.id)
      .reduce((max, entry) => Math.max(max, entry.sort_order), -1)
    const changes = { category_id: category.id, sort_order: lastOrder + 1 }
    await waitForItemSave(item.id)
    const { error } = await backend.from('items').update(changes).eq('id', item.id)
    if (error) {
      console.error('Could not move item', error)
      return 'Couldn’t move the item. Please try again.'
    }
    setItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, ...changes } : entry))
    setActionsItemId(null)
    return null
  }

  async function updateCategory(
    category: Category,
    changes: Partial<Pick<Category, 'name' | 'icon_key'>>,
    errorMessage: string,
  ) {
    const previous = { name: category.name, icon_key: category.icon_key }
    const apply = (values: Partial<Category>) => setCategories((current) => current.map((entry) =>
      entry.id === category.id ? { ...entry, ...values } : entry
    ))
    apply(changes)
    setLibraryError(null)
    const { error } = await backend.from('categories').update(changes).eq('id', category.id)
    if (error) {
      console.error(errorMessage, error)
      apply(previous)
      setLibraryError(errorMessage)
    }
  }

  async function deleteCategory(category: Category): Promise<string | null> {
    try {
      await waitForAllItemSaves()
      // Rows go first: a failed file cleanup must not leave items pointing at missing images.
      const { data: deletedItems, error: itemsError } = await backend
        .from('items')
        .delete()
        .eq('category_id', category.id)
        .select('image_path')
      if (itemsError) throw itemsError
      setItems((current) => current.filter((item) => item.category_id !== category.id))

      const paths = (deletedItems ?? []).map((item) => item.image_path as string)
      if (paths.length > 0) {
        const { error: storageError } = await backend.storage.from('item-crops').remove(paths)
        if (storageError) console.error('Could not remove category images', storageError)
      }

      const { error: categoryError } = await backend.from('categories').delete().eq('id', category.id)
      if (categoryError) throw categoryError
    } catch (error) {
      console.error('Could not delete category', error)
      return 'Couldn’t fully delete the category. Please try again.'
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
      const results = await Promise.all(reordered.map((category) =>
        backend.from('categories').update({ sort_order: category.sort_order }).eq('id', category.id)
      ))
      if (results.some((result) => result.error)) {
        setCategories(categories)
        setLibraryError('Couldn’t save the category order.')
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
    await waitForAllItemSaves()
    await Promise.all(reordered.map((item, index) =>
      backend.from('items').update({ sort_order: index }).eq('id', item.id)
    ))
  }

  function toggleOpen(id: string) {
    setOpenIds((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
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
      <NavBar>
        {OUTFIT_STATUSES.map((status) => (
          <NavTab key={status} section={status} onSelect={() => onSelectStatus(status)} />
        ))}
        <NavTab section="library" selected />
        {isAccount() && <NavTab section="visual" onSelect={() => onShowVisual('visual')} />}
        {isAccount() && <NavTab section="compare" onSelect={() => onShowVisual('compare')} />}
      </NavBar>
      {libraryError && <p role="alert" className="mb-3 text-sm text-red-700">{libraryError}</p>}
      {categoryToDelete && (
        <DeleteCategoryDialog
          name={categoryToDelete.name}
          itemCount={items.filter((item) => item.category_id === categoryToDelete.id).length}
          onConfirm={() => deleteCategory(categoryToDelete)}
          onClose={() => setCategoryToDelete(null)}
        />
      )}
      {itemToMove && (
        <MoveItemDialog
          categories={categories.filter((category) => category.id !== itemToMove.category_id)}
          onMove={(category) => moveItem(itemToMove, category)}
          onClose={() => setItemToMove(null)}
        />
      )}
      <div ref={galleryRef} className="min-h-[70vh] max-sm:touch-pan-y [overflow-anchor:none]">
        <DndContext sensors={sensors} collisionDetection={detectLibraryCollision} onDragEnd={(event) => void onDragEnd(event)}>
          <SortableContext items={categories.map((category) => category.id)} strategy={rectSortingStrategy}>
            <div className="grid grid-flow-row-dense grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {categories.map((category) => {
                const categoryItems = items
                  .filter((item) => item.category_id === category.id)
                  .sort((a, b) => a.sort_order - b.sort_order)
                return (
                  <SortableLibraryCategory
                    key={category.id}
                    category={category}
                    items={categoryItems}
                    open={openIds.has(category.id)}
                    onToggle={() => toggleOpen(category.id)}
                    isNameTaken={(name) => categories.some((entry) =>
                      entry.id !== category.id && entry.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase()
                    )}
                    onRename={(name) => void updateCategory(category, { name }, 'Couldn’t rename the category.')}
                    onUpdateIcon={(iconKey) =>
                      void updateCategory(category, { icon_key: iconKey }, 'Couldn’t save the category icon.')
                    }
                    onDelete={() => setCategoryToDelete(category)}
                  >
                    {categoryItems.length > 0 && (
                      <SortableContext items={categoryItems.map((item) => item.id)} strategy={rectSortingStrategy}>
                        <LibraryItems
                          items={categoryItems}
                          scale={scale}
                          expanded={expanded}
                          renderItem={(item, size, onImageLoad) => (
                            <SortableLibraryItem
                              key={item.id}
                              item={item}
                              size={size}
                              onImageLoad={onImageLoad}
                              categoryName={category.name}
                              expanded={expanded.has(item.id)}
                              actionsVisible={actionsItemId === item.id}
                              onShowActions={() => setActionsItemId(item.id)}
                              onExpand={() => toggleExpanded(item.id)}
                              onMove={() => setItemToMove(item)}
                              onDelete={() => void deleteItem(item)}
                            />
                          )}
                        />
                      </SortableContext>
                    )}
                  </SortableLibraryCategory>
                )
              })}
            </div>
          </SortableContext>
        </DndContext>
      </div>
    </div>
  )
}

// Remembers that this browser belongs to the owner, so an expired session asks to sign in
// again instead of silently showing an empty on-device library.
const ACCOUNT_MODE_KEY = 'outfeeder:account'

// The sign-in screen has no link in the app: the owner opens it with "?owner" in the address.
// This only keeps it out of sight; access is protected by the password and the database rules.
const isOwnerLink = new URLSearchParams(window.location.search).has('owner')

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(supabase !== null)
  const [guestView, setGuestView] = useState(false)
  const guestViewRef = useRef(false)
  const [signingIn, setSigningIn] = useState(() =>
    supabase !== null && (isOwnerLink || localStorage.getItem(ACCOUNT_MODE_KEY) !== null)
  )

  useEffect(() => {
    if (!supabase) return
    const applySession = (nextSession: Session | null) => {
      if (nextSession) {
        localStorage.setItem(ACCOUNT_MODE_KEY, '1')
        setSigningIn(true)
      } else {
        guestViewRef.current = false
      }
      // A token refresh must not switch the guest view back to the account's data.
      selectBackend(guestViewRef.current ? null : nextSession?.user.id ?? null)
      setGuestView(guestViewRef.current)
      setSession(nextSession)
      setLoading(false)
    }
    supabase.auth.getSession().then(({ data }) => applySession(data.session))
    const { data } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === 'SIGNED_OUT') void forgetAllPictures()
      applySession(nextSession)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  function toggleGuestView() {
    guestViewRef.current = !guestViewRef.current
    selectBackend(guestViewRef.current ? null : session?.user.id ?? null)
    setGuestView(guestViewRef.current)
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f7f7f5]">
        <CatLoader showLabel />
      </div>
    )
  }
  if (session && guestView) {
    return (
      <UserApp
        key={LOCAL_USER_ID}
        userId={LOCAL_USER_ID}
        menu={<><GuestViewToggle pressed onToggle={toggleGuestView} /><DeviceMenu /></>}
        notice="This is what people without an account see. Photos you add here stay on this device, not in your account."
      />
    )
  }
  // The key drops all loaded data when the app switches between the account and the device.
  if (session) {
    return (
      <UserApp
        key={session.user.id}
        userId={session.user.id}
        menu={<><GuestViewToggle pressed={false} onToggle={toggleGuestView} /><AccountMenu email={session.user.email ?? ''} /></>}
      />
    )
  }
  if (signingIn) {
    return (
      <AuthScreen
        onCancel={() => {
          localStorage.removeItem(ACCOUNT_MODE_KEY)
          setSigningIn(false)
        }}
      />
    )
  }
  return (
    <UserApp
      key={LOCAL_USER_ID}
      userId={LOCAL_USER_ID}
      menu={<DeviceMenu />}
    />
  )
}

function UserApp({ userId, menu, notice }: { userId: string; menu: React.ReactNode; notice?: string }) {
  const [outfitsLoaded, setOutfitsLoaded] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const { tab: chosenTab, setTab, selectedStatus, setSelectedStatus } = useAppNavigation()
  // Visual and Compare are the owner's own: without the account (and in the guest view) they are not there.
  const tab = !isAccount() && (chosenTab === 'visual' || chosenTab === 'compare') ? 'outfits' : chosenTab
  const [addPhotoRequested, setAddPhotoRequested] = useState(false)
  const [outfits, setOutfits] = useState<Outfit[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [items, setItems] = useState<Item[]>([])
  const [analysisOutfit, setAnalysisOutfit] = useState<Outfit | null>(null)
  const [pendingCrops, setPendingCrops] = useState<PendingCrop[]>([])
  const [projects, setProjects] = useState<Project[] | null>(null)
  const isLoading = useIsLoading()

  const loadData = useCallback(async () => {
    const finishLoading = startLoading()
    // Items still being saved from a previous view must be in the list when it loads.
    await waitForAllItemSaves()
    const projectList = await loadProjects()
    setProjects(projectList)
    const work = workKey()
    const [
      { data: categoryData, error: categoryError },
      { data: outfitData, error: outfitError },
      { data: itemData, error: itemError },
    ] = await Promise.all([
      inProject(backend.from('categories').select('*').eq('user_id', userId)).order('sort_order', { ascending: true }),
      inProject(backend.from('outfits').select('*').eq('user_id', userId).eq('archived', false))
        .order('sort_order', { ascending: true }),
      inProject(backend.from('items').select('*').eq('user_id', userId)).order('sort_order', { ascending: true }),
    ])
    finishLoading()
    const error = categoryError ?? outfitError ?? itemError
    if (error) {
      console.error('Could not load data', error)
      setLoadError(getErrorMessage(error, 'Couldn’t load your photos. Please try again.'))
      return
    }
    setLoadError(null)
    setCategories((categoryData as Category[]) ?? [])
    setOutfits((outfitData as Outfit[]) ?? [])
    setOutfitsLoaded(true)
    const loadedOutfits = (outfitData as Outfit[]) ?? []
    const loadedItems = (itemData as Item[]) ?? []
    setItems((current) => [
      ...loadedItems,
      ...current.filter((item) => item.saving && !loadedItems.some((loaded) => loaded.id === item.id)),
    ])

    // Bring back the unfinished analysis: the open outfit, unsorted cut-outs and interrupted saves.
    const lastId = getLastAnalysis(work)
    const lastOutfit = loadedOutfits.find((outfit) => outfit.id === lastId && outfit.status === 'in_progress')
    if (lastOutfit) setAnalysisOutfit((current) => current ?? lastOutfit)
    for (const { item, ...draft } of await loadDrafts(work)) {
      const isDone = item && loadedItems.some((loaded) => loaded.id === item.id)
      if (isDone || !loadedOutfits.some((outfit) => outfit.id === draft.outfitId)) {
        deleteDraft(draft.id)
        continue
      }
      const crop: PendingCrop = { ...draft, blob: Promise.resolve(draft.blob), preview: URL.createObjectURL(draft.blob) }
      if (!item) {
        setPendingCrops((current) => current.some((entry) => entry.id === crop.id) ? current : [...current, crop])
      } else if (!isItemSaving(item.id)) {
        const sortOrder = loadedItems.filter((loaded) => loaded.category_id === item.categoryId).length
        startItemSave(crop, item, sortOrder, setItems, setPendingCrops)
      }
    }
    // The pictures of other projects are not in these lists, so keep them while there are projects.
    if (projectList?.length) return
    void forgetOtherPictures(userId, [
      ...loadedOutfits.map((outfit) => ({ bucket: 'outfits' as const, path: outfit.image_path })),
      ...loadedItems.map((item) => ({ bucket: 'item-crops' as const, path: item.image_path })),
    ])
  }, [userId])

  useEffect(() => {
    void loadData()
  }, [loadData])

  async function openAnalysis(outfit: Outfit) {
    setOutfits((current) => current.map((item) =>
      item.id === outfit.id ? { ...item, status: 'in_progress' } : item
    ))
    setLastAnalysis(workKey(), outfit.id)
    setSelectedStatus('in_progress')
    setAnalysisOutfit({ ...outfit, status: 'in_progress' })
    setTab('outfits')
  }

  // A press on Visual or Compare opens its gallery, even while a picture is open there.
  const [visualVisit, setVisualVisit] = useState(0)
  function showVisual(next: 'visual' | 'compare') {
    sessionStorage.removeItem('outfeeder:open-visual')
    setVisualVisit((value) => value + 1)
    setTab(next)
  }

  async function completeAnalysis() {
    if (!analysisOutfit) return
    await backend.from('outfits').update({ status: 'analyzed' }).eq('id', analysisOutfit.id)
    setOutfits((current) => current.map((item) => item.id === analysisOutfit.id ? { ...item, status: 'analyzed' } : item))
    setLastAnalysis(workKey(), null)
    setSelectedStatus('analyzed')
    setAnalysisOutfit(null)
    setTab('outfits')
  }

  // An unfinished analysis keeps its failed cut-outs in place. Only a finished one needs a message,
  // because nobody would look for them there.
  const failedOutfit = outfits.find((outfit) =>
    outfit.status === 'analyzed' && pendingCrops.some((crop) => crop.error && crop.outfitId === outfit.id)
  )
  const firstSavedAt = [...outfits, ...items].map((entry) => entry.created_at).sort()[0]

  return (
    <div className="min-h-screen bg-[#f7f7f5]">
      <AppHeader
        onHome={() => { setTab('outfits'); setAnalysisOutfit(null) }}
        // Visual has its own small plus, next to the name.
        onAddPhoto={tab === 'visual' || tab === 'compare' ? undefined : () => {
          setSelectedStatus('outfits')
          setTab('outfits')
          setAddPhotoRequested(true)
        }}
      >
        <ProjectsContext value={projects}>{menu}</ProjectsContext>
      </AppHeader>
      {notice && <p role="status" className="bg-emerald-100 px-4 py-2 text-center text-sm text-emerald-900">{notice}</p>}
      {loadError && (
        <p role="alert" className="bg-red-50 px-4 py-3 text-center text-sm text-red-800">
          {loadError}
          <button type="button" onClick={() => { setLoadError(null); void loadData() }} className="ml-3 underline underline-offset-4">Try again</button>
        </p>
      )}
      {failedOutfit && (
        <p role="alert" className="bg-red-50 px-4 py-3 text-center text-sm text-red-800">
          An item wasn’t saved.
          <button type="button" onClick={() => void openAnalysis(failedOutfit)} className="ml-3 underline underline-offset-4">
            Open the outfit to try again
          </button>
        </p>
      )}
      {userId === LOCAL_USER_ID && firstSavedAt && <BackupReminder firstSavedAt={firstSavedAt} />}
      {isLoading && !loadError && (
        <CatLoader
          showLabel
          className={`pointer-events-none fixed left-1/2 top-[38vh] z-30 -translate-x-1/2 rounded-2xl px-6 py-3 ${
            outfitsLoaded ? 'bg-white/85 shadow-lg' : ''
          }`}
        />
      )}
      {/* Compare uses all the width the screen has. */}
      <div className={`mx-auto px-3 py-5 md:px-6 ${tab === 'compare' ? 'max-w-none' : 'max-w-[1600px]'}`}>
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
            pendingCrops={pendingCrops}
            setPendingCrops={setPendingCrops}
            onOpen={(outfit) => void openAnalysis(outfit)}
            onCompleteAnalysis={() => void completeAnalysis()}
            onLeaveAnalysis={() => { setLastAnalysis(workKey(), null); setAnalysisOutfit(null) }}
            onShowLibrary={() => setTab('library')}
            onShowVisual={showVisual}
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
            onSelectStatus={(status) => { setSelectedStatus(status); setTab('outfits') }}
            onShowVisual={showVisual}
          />
        )}
        {(tab === 'visual' || tab === 'compare') && (
          <>
            <NavBar>
              {OUTFIT_STATUSES.map((status) => (
                <NavTab key={status} section={status} onSelect={() => { setSelectedStatus(status); setTab('outfits') }} />
              ))}
              <NavTab section="library" onSelect={() => setTab('library')} />
              <NavTab section="visual" selected={tab === 'visual'} onSelect={() => showVisual('visual')} />
              <NavTab section="compare" selected={tab === 'compare'} onSelect={() => showVisual('compare')} />
            </NavBar>
            <VisualView key={visualVisit} layout={tab === 'compare' ? 'rows' : 'grid'} />
          </>
        )}
      </div>
    </div>
  )
}
