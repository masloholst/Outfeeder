-- Position of an item inside its source outfit. Separate from items.sort_order,
-- which is the position inside a category in the gallery. Null = never reordered.
alter table public.items
  add column if not exists outfit_sort_order integer;
