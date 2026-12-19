# ARCHITECTURE.md

## Целевая схема backend

- React 19 / TypeScript / Vite
- Tailwind CSS
- dnd-kit
- Canvas API
- GitHub Pages (статический хостинг, деплой через GitHub Actions)

На первом этапе Supabase используется как готовая backend-платформа, чтобы быстрее реализовать и проверить пользовательские сценарии. В дальнейшем Supabase должен заменяться собственным backend без переписывания экранов.

## Граница между интерфейсом и backend

UI и сценарии приложения должны работать через прикладные интерфейсы, а не напрямую через SDK конкретного провайдера:

- `AuthProvider` — текущий пользователь, вход и выход;
- `OutfitRepository` — загрузка, изменение статуса/порядка и архивирование аутфитов;
- `ItemRepository` — создание, удаление и сортировка вещей;
- `CategoryRepository` — чтение и добавление категорий;
- `ImageStorage` — загрузка, удаление и получение временного URL изображения.

Реализации интерфейсов размещаются в адаптерах. Первая реализация — Supabase; будущая — HTTP API собственного backend и выбранное объектное хранилище. Компоненты React не должны зависеть от Supabase SDK, `auth.uid()`, названий bucket'ов или формата signed URL.

На текущем этапе часть запросов Supabase находится непосредственно в `src/App.tsx`. Перед расширением функциональности это следует вынести за указанную границу, сохранив поведение интерфейса и покрыв адаптеры проверками.

## Текущая структура кода

```text
src/
  App.tsx                      все экраны: навигация, OutfitsView (канбан),
                               AnalysisView (crop), LibraryView, UserApp
  types.ts                     доменные типы Outfit, Item, Category, OutfitStatus
  lib/supabase.ts              клиент Supabase; isSupabaseConfigured → иначе demo-режим
  lib/storage.ts               signed URL для приватных файлов и их копии в браузере
  components/CategoryPicker.tsx  сетка категорий: выбор, создание, иконка, сортировка
  components/IconPicker.tsx      выбор иконки с поиском
  components/CategoryIcon.tsx    отображение иконки по icon_key
  components/categoryIcons.ts    реестр иконок + маппинг устаревших ключей
  assets/icons/custom-clothing/  собственные SVG-иконки категорий (используются)
  assets/icons/clothing/         прежний набор (не используется)
supabase/migrations/
  001_initial.sql              таблицы, buckets, RLS
  002_category_icons.sql       categories.icon_key
  003_custom_category_icons.sql  перевод старых icon_key на новый набор
  004_item_outfit_order.sql    items.outfit_sort_order
```

Без переменных `VITE_SUPABASE_*` приложение работает только в локальном режиме. `lib/backend.ts` выбирает хранилище: IndexedDB на устройстве (`lib/localBackend.ts`, повторяет используемую часть API Supabase) или Supabase после входа владельца.

## Модель данных

Схема приложения является независимым контрактом домена; SQL и правила конкретного провайдера — деталь адаптера.

```text
users
  1:N categories
  1:N outfits
  1:N items
categories 1:N items
outfits 1:N items
```

Основные поля:

- `outfits`: `id`, `user_id`, `image_path`, `status`, `sort_order`, `created_at`;
- `items`: `id`, `user_id`, `source_outfit_id`, `category_id`, `image_path`, `sort_order` (порядок в категории), `outfit_sort_order` (порядок внутри аутфита в разборе), `created_at`;
- `categories`: `id`, `user_id`, `name`, `sort_order`, `icon_key` (ключ иконки из `categoryIcons.ts`; устаревшие ключи разрешаются через `resolveCategoryIconId`).

`outfits.status`: `outfits | in_progress | analyzed`. Над доской находится переключатель этих трёх статусов; одновременно отображаются только карточки выбранного статуса. Перетаскивание карточки на другую вкладку меняет статус. Разбор выбранного аутфита встраивается прямо во вкладку `In progress`, сохраняя статусные вкладки на экране. Идентификаторы и связи должны сохраняться при миграции. Поле `archived` используется для сокрытия исходника из доски, пока с ним связаны вещи.

## Первый backend: Supabase

- Supabase Auth для разработки и первоначального запуска.
- Таблицы `outfits`, `items`, `categories`.
- Приватные buckets `outfits` и `item-crops`.
- RLS для пользовательских строк и storage objects.
- Клиент обращается к приватным файлам через signed URLs.

Переменные Supabase принадлежат реализации адаптера и конфигурации окружения. Service-role key не используется в браузере.

## Переход на собственный backend

1. Реализовать собственные endpoint'ы и серверные адаптеры, соответствующие тем же интерфейсам.
2. Реализовать серверную аутентификацию и проверку владельца для каждой записи и файла.
3. Перенести таблицы, сохранив UUID, `user_id`, связи и `sort_order`; перенести файлы и обновить только storage-пути.
4. Сверить количества записей, ссылки `items.source_outfit_id`, категории и доступность файлов.
5. Переключить конфигурацию на собственный адаптер; предусмотреть откат на Supabase до подтверждения целостности.
6. После проверки отключить старые Supabase credentials и storage policies.

Миграция данных не должна менять поведение интерфейса или требовать повторной разметки вещей. Не добавлять Supabase-специфичные поля в доменные типы без адаптации/маппинга.

## Основные экраны

- `Inspo / In progress / Outfits` (статусы `outfits / in_progress / analyzed`): статусные вкладки доски; загрузка изображений — кнопка `+` в шапке
- Разбор (внутри `In progress`): исходное фото, выделение, `CategoryPicker` и сохранённые crop-изображения
- `Items` (Library): все категории с открытыми компактными галереями
- `Stats` (планируется): статистика коллекции, см. [docs/STATISTICS.md](./docs/STATISTICS.md)

## Безопасность

- В Supabase-адаптере RLS ограничивает операции по `auth.uid() = user_id`.
- Storage policies ограничивают доступ по пользовательскому prefix и ownership.
- В собственном backend авторизация и ownership проверяются сервером для каждой операции.
- Секретные ключи и credentials хранилища доступны только серверу.

## Поведение

- Загрузка исходника создаёт record только после успешной загрузки файла.
- Crop создаётся Canvas API в native resolution и загружается автоматически после выбора категории.
- Повторное открытие аутфита загружает существующие `items`.
- Исходный аутфит архивируется при удалении из канбана, если у него есть связанные вещи.

