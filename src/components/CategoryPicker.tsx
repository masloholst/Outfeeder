import { useRef, useState } from 'react'
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import type { DragEndEvent, DragStartEvent } from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Check } from 'lucide-react'
import type { Category } from '../types'
import CategoryIcon from './CategoryIcon'
import IconPicker from './IconPicker'

function SortableCategoryCell({ category, draggedRef, onSelect, onUpdateIcon }: {
  category: Category
  draggedRef: React.RefObject<boolean>
  onSelect: () => void
  onUpdateIcon: (iconKey: string | null) => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging, isOver } = useSortable({
    id: category.id,
    data: { type: 'category' },
  })

  const cellRef = useRef<HTMLDivElement | null>(null)

  function selectIfClick() {
    if (!draggedRef.current) onSelect()
  }

  return (
    <div
      ref={(element) => { cellRef.current = element; setNodeRef(element) }}
      {...attributes}
      {...listeners}
      role="group"
      aria-label={category.name}
      onClick={(event) => {
        if (event.target instanceof Element && event.target.closest('button, input')) return
        selectIfClick()
      }}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.3 : 1,
        touchAction: 'pan-y',
      }}
      className={`relative flex h-[66px] min-w-0 select-none flex-col items-center justify-center rounded-[4px] border px-1 text-center transition-colors [-webkit-touch-callout:none] ${
        isOver
          ? 'z-10 border-emerald-500 bg-emerald-50'
          : 'border-neutral-200 bg-white hover:border-neutral-300 active:border-emerald-600 active:bg-emerald-50 active:ring-2 active:ring-inset active:ring-emerald-600'
      } ${isDragging ? 'cursor-grabbing shadow-md' : 'cursor-grab'}`}
    >
      <IconPicker
        iconKey={category.icon_key}
        label={category.name}
        iconClassName="h-7 w-7"
        onSelect={onUpdateIcon}
        onTap={selectIfClick}
        holdAreaRef={cellRef}
      />
      <button
        type="button"
        onClick={(event) => {
          event.stopPropagation()
          selectIfClick()
        }}
        style={{ fontSize: '11px', lineHeight: '13px' }}
        className="mt-0.5 w-full truncate text-[11px] leading-[13px] text-neutral-800"
      >
        {category.name}
      </button>
    </div>
  )
}

function NewCategoryCell({ categories, onCreate, onUpdateIcon }: {
  categories: Category[]
  onCreate: (name: string, iconKey: string | null) => Promise<boolean>
  onUpdateIcon: (category: Category, iconKey: string | null) => void
}) {
  const [name, setName] = useState('')
  const [iconKey, setIconKey] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const normalizedName = name.trim().toLocaleLowerCase()
  const existing = categories.find((category) => category.name.trim().toLocaleLowerCase() === normalizedName)
  const canSubmit = Boolean(normalizedName) && (!existing || iconKey !== null) && !saving
  const submitLabel = !existing
    ? 'Create category'
    : iconKey
      ? `Change icon of “${existing.name}”`
      : 'Category already exists'

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canSubmit) return
    if (existing) {
      onUpdateIcon(existing, iconKey)
      setName('')
      setIconKey(null)
      return
    }
    // Clear the field at once, or the new category would be reported as already existing.
    setSaving(true)
    setName('')
    setIconKey(null)
    try {
      if (!(await onCreate(name.trim(), iconKey))) {
        setName((current) => current || name)
        setIconKey((current) => current ?? iconKey)
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className={`relative flex h-[66px] min-w-0 flex-col items-center justify-center rounded-[4px] border bg-white px-1 text-center ${existing ? 'border-red-300' : 'border-neutral-200'}`}
    >
      {existing && (
        <p
          role="status"
          className="pointer-events-none absolute bottom-full left-0 z-20 mb-1 w-max max-w-[calc(100vw-2rem)] rounded-[4px] border border-red-200 bg-white px-2 py-0.5 text-xs text-red-700 shadow-sm"
        >
          This category already exists{iconKey ? '. Click the check mark to change its icon' : ''}
        </p>
      )}
      <IconPicker
        iconKey={iconKey}
        label="new category"
        iconClassName="h-7 w-7"
        onSelect={setIconKey}
        opensOn="tap"
      />
      <input
        value={name}
        onChange={(event) => setName(event.target.value)}
        aria-label="New category name"
        placeholder="+ New"
        autoComplete="off"
        style={{ fontSize: '11px', lineHeight: '13px' }}
        className="mt-0.5 w-full border-none bg-transparent p-0 text-center text-[11px] leading-[13px] outline-none placeholder:text-neutral-500"
        aria-invalid={Boolean(existing)}
      />
      <button
        type="submit"
        disabled={!canSubmit}
        aria-label={submitLabel}
        title={submitLabel}
        className={`absolute right-1 top-1 flex h-[14px] w-[14px] items-center justify-center rounded-full transition ${
          canSubmit ? 'text-emerald-600 hover:bg-emerald-50' : 'text-neutral-300'
        }`}
      >
        <Check size={13} strokeWidth={2} />
      </button>
    </form>
  )
}

function DraggedCategory({ category }: { category: Category }) {
  return (
    <div className="flex h-[66px] w-[74px] flex-col items-center justify-center rounded-[4px] border border-neutral-300 bg-white/80 text-center opacity-80 shadow-lg">
      <CategoryIcon iconKey={category.icon_key} className="h-7 w-7" />
      <span style={{ fontSize: '11px', lineHeight: '13px' }} className="mt-0.5 w-full truncate px-1 text-[11px] leading-[13px]">{category.name}</span>
    </div>
  )
}

export default function CategoryPicker({ categories, onSelect, onCreate, onUpdateIcon, onReorder }: {
  categories: Category[]
  onSelect: (category: Category) => void
  onCreate: (name: string, iconKey: string | null) => Promise<boolean>
  onUpdateIcon: (category: Category, iconKey: string | null) => void
  onReorder: (categories: Category[]) => void
}) {
  const draggedRef = useRef(false)
  const [activeId, setActiveId] = useState<string | null>(null)
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 300, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const orderedCategories = [...categories].sort((a, b) => a.sort_order - b.sort_order)
  const activeCategory = orderedCategories.find((category) => category.id === activeId)

  function handleDragStart(event: DragStartEvent) {
    draggedRef.current = true
    setActiveId(String(event.active.id))
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveId(null)
    window.setTimeout(() => { draggedRef.current = false }, 0)
    if (!event.over) return
    const oldIndex = orderedCategories.findIndex((category) => category.id === String(event.active.id))
    const newIndex = orderedCategories.findIndex((category) => category.id === String(event.over?.id))
    if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return
    onReorder(arrayMove(orderedCategories, oldIndex, newIndex)
      .map((category, index) => ({ ...category, sort_order: index })))
  }

  return (
    <DndContext
      sensors={sensors}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => {
        setActiveId(null)
        window.setTimeout(() => { draggedRef.current = false }, 0)
      }}
    >
      <div className="grid w-full grid-cols-4 gap-1 lg:grid-cols-5">
        <NewCategoryCell categories={categories} onCreate={onCreate} onUpdateIcon={onUpdateIcon} />
        <SortableContext items={orderedCategories.map((category) => category.id)} strategy={rectSortingStrategy}>
          {orderedCategories.map((category) => (
            <SortableCategoryCell
              key={category.id}
              category={category}
              draggedRef={draggedRef}
              onSelect={() => onSelect(category)}
              onUpdateIcon={(iconKey) => onUpdateIcon(category, iconKey)}
            />
          ))}
        </SortableContext>
      </div>
      <DragOverlay dropAnimation={null}>
        {activeCategory ? <DraggedCategory category={activeCategory} /> : null}
      </DragOverlay>
    </DndContext>
  )
}
