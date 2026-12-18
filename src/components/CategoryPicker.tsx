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

function SortableCategoryCell({ category, selected, selectionDisabled, draggedRef, onSelect, onUpdateIcon }: {
  category: Category
  selected: boolean
  selectionDisabled: boolean
  draggedRef: React.RefObject<boolean>
  onSelect: () => void
  onUpdateIcon: (iconKey: string | null) => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging, isOver } = useSortable({
    id: category.id,
    data: { type: 'category' },
  })

  function selectIfClick() {
    if (!draggedRef.current && !selectionDisabled) onSelect()
  }

  return (
    <div
      ref={setNodeRef}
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
      className={`relative flex h-[66px] min-w-0 flex-col items-center justify-center rounded-[4px] border bg-white px-1 text-center transition-colors ${
        isOver
          ? 'z-10 border-emerald-500 bg-emerald-50'
          : selected
            ? 'border-emerald-200 bg-emerald-50'
            : 'border-neutral-200 hover:border-neutral-300'
      } ${isDragging ? 'cursor-grabbing shadow-md' : 'cursor-grab'}`}
    >
      <IconPicker
        iconKey={category.icon_key}
        label={category.name}
        iconClassName="h-7 w-7"
        onSelect={onUpdateIcon}
      />
      <button
        type="button"
        aria-pressed={selected}
        disabled={selectionDisabled}
        onClick={(event) => {
          event.stopPropagation()
          selectIfClick()
        }}
        style={{ fontSize: '11px', lineHeight: '13px' }}
        className="mt-0.5 w-full truncate text-[11px] leading-[13px] text-neutral-800 disabled:cursor-default"
      >
        {category.name}
      </button>
    </div>
  )
}

function NewCategoryCell({ categories, onCreate }: {
  categories: Category[]
  onCreate: (name: string, iconKey: string | null) => Promise<boolean>
}) {
  const [name, setName] = useState('')
  const [iconKey, setIconKey] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const normalizedName = name.trim().toLocaleLowerCase()
  const duplicate = categories.some((category) => category.name.trim().toLocaleLowerCase() === normalizedName)
  const canCreate = Boolean(normalizedName) && !duplicate && !saving

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canCreate) return
    setSaving(true)
    try {
      if (await onCreate(name.trim(), iconKey)) {
        setName('')
        setIconKey(null)
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="relative flex h-[66px] min-w-0 flex-col items-center justify-center rounded-[4px] border border-neutral-200 bg-white px-1 text-center"
    >
      <IconPicker
        iconKey={iconKey}
        label="новой категории"
        iconClassName="h-7 w-7"
        onSelect={setIconKey}
      />
      <input
        value={name}
        onChange={(event) => setName(event.target.value)}
        aria-label="Название новой категории"
        placeholder="+ New"
        autoComplete="off"
        style={{ fontSize: '11px', lineHeight: '13px' }}
        className="mt-0.5 w-full border-none bg-transparent p-0 text-center text-[11px] leading-[13px] outline-none placeholder:text-neutral-500"
      />
      <button
        type="submit"
        disabled={!canCreate}
        aria-label="Создать категорию"
        title={duplicate ? 'Категория уже существует' : 'Создать категорию'}
        className={`absolute right-1 top-1 flex h-[14px] w-[14px] items-center justify-center rounded-full transition ${
          canCreate ? 'text-emerald-600 hover:bg-emerald-50' : 'text-neutral-300'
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

export default function CategoryPicker({ categories, selectedCategoryId, selectionDisabled, onSelect, onCreate, onUpdateIcon, onReorder }: {
  categories: Category[]
  selectedCategoryId?: string
  selectionDisabled: boolean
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
        <NewCategoryCell categories={categories} onCreate={onCreate} />
        <SortableContext items={orderedCategories.map((category) => category.id)} strategy={rectSortingStrategy}>
          {orderedCategories.map((category) => (
            <SortableCategoryCell
              key={category.id}
              category={category}
              selected={category.id === selectedCategoryId}
              selectionDisabled={selectionDisabled}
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
