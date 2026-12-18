import { Image as ImageIcon } from 'lucide-react'
import { CATEGORY_ICONS, resolveCategoryIconId } from './categoryIcons'

const iconById = new Map(CATEGORY_ICONS.map((icon) => [icon.id, icon.src]))

export default function CategoryIcon({ iconKey, className }: {
  iconKey?: string | null
  className?: string
}) {
  const id = resolveCategoryIconId(iconKey)
  const src = id ? iconById.get(id) : undefined
  if (!src) return <ImageIcon aria-hidden="true" className={className} strokeWidth={1.5} />
  return <img src={src} alt="" aria-hidden="true" className={className} draggable={false} />
}
