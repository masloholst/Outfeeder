import { useState } from 'react'
import type { ReactNode } from 'react'
import { DndContext, KeyboardSensor, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors } from '@dnd-kit/core'
import type { DragEndEvent } from '@dnd-kit/core'
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical } from 'lucide-react'

/** A half block takes half the width, so two stand side by side. */
export interface Block { key: string; title: string; node: ReactNode; half?: boolean }

const ORDER_KEY = 'outfeeder:passport-order'

function readOrder(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(ORDER_KEY) ?? '[]')
    return Array.isArray(saved) ? saved.filter((key): key is string => typeof key === 'string') : []
  } catch {
    return []
  }
}

/** Blocks the painter can put in any order by dragging the handle; the order is kept on this device for every picture. */
export function SortableBlocks({ blocks }: { blocks: Block[] }) {
  const [order, setOrder] = useState(readOrder)
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  // Saved blocks first, in their saved order; new blocks keep their place after the one before them.
  const rank = (key: string) => {
    const at = order.indexOf(key)
    if (at >= 0) return at
    const index = blocks.findIndex((block) => block.key === key)
    for (let back = index - 1; back >= 0; back--) {
      const before = order.indexOf(blocks[back].key)
      if (before >= 0) return before + 0.5 + index / 1000
    }
    return -1 + index / 1000
  }
  const sorted = [...blocks].sort((a, b) => rank(a.key) - rank(b.key))

  function end({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return
    const keys = sorted.map((block) => block.key)
    const next = arrayMove(keys, keys.indexOf(String(active.id)), keys.indexOf(String(over.id)))
    // Keep blocks that are not shown now (still measuring) in the saved order too.
    const merged = [...next, ...order.filter((key) => !next.includes(key))]
    setOrder(merged)
    localStorage.setItem(ORDER_KEY, JSON.stringify(merged))
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={end}>
      <SortableContext items={sorted.map((block) => block.key)} strategy={rectSortingStrategy}>
        <div className="grid grid-flow-row-dense grid-cols-2 gap-x-3 gap-y-5">
          {sorted.map((block) => <SortableBlock key={block.key} block={block} />)}
        </div>
      </SortableContext>
    </DndContext>
  )
}

function SortableBlock({ block }: { block: Block }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: block.key })
  return (
    <div
      ref={setNodeRef}
      data-block={block.key}
      className={`relative min-w-0 ${block.half ? 'col-span-1' : 'col-span-2'} ${isDragging ? 'z-10 rounded-lg bg-[#faf9f7] opacity-90 shadow-lg' : ''}`}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      <button
        ref={setActivatorNodeRef}
        type="button"
        {...attributes}
        {...listeners}
        title={`Move ${block.title}`}
        aria-label={`Move ${block.title}`}
        className="absolute right-0 top-0 z-[1] flex h-8 w-8 cursor-grab touch-none items-center justify-center rounded-md text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 active:cursor-grabbing"
      >
        <GripVertical size={18} />
      </button>
      {block.node}
    </div>
  )
}
