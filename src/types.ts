export type OutfitStatus = 'outfits' | 'in_progress' | 'analyzed'

export interface Outfit {
  id: string
  user_id: string
  image_path: string
  status: OutfitStatus
  sort_order: number
  created_at: string
  archived?: boolean
}

export interface Category {
  id: string
  user_id: string
  name: string
  sort_order: number
  icon_key?: string | null
}

export interface Item {
  id: string
  user_id: string
  source_outfit_id: string
  category_id: string
  image_path: string
  sort_order: number
  outfit_sort_order?: number | null
  created_at: string
  /** Only on screen: the item is still being saved. */
  saving?: boolean
}
