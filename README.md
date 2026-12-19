# outfeeder

Визуальная библиотека аутфитов и вырезанных предметов одежды.

## Локальный запуск

```powershell
copy .env.example .env.local
npm.cmd install
npm.cmd run dev
```

Для текущего режима с Supabase заполните `.env.local` данными проекта. Без них приложение работает только в локальном режиме.

## Где хранятся данные

- **Без входа (все пользователи):** фото, вещи и категории лежат в IndexedDB браузера на устройстве (`src/lib/localDatabase.ts`, `src/lib/localBackend.ts`). Резервная копия — в настройках (шестерёнка справа вверху, `src/lib/backup.ts`), раз в неделю приложение напоминает о ней при открытии. Само приложение открывается без интернета благодаря `src/service-worker.js`, список файлов подставляет `vite.config.ts`. Данные привязаны к адресу сайта: при смене домена они не перенесутся, а переименование базы сделает их недоступными.
- **Аккаунт владельца:** Supabase, вход по адресу сайта с `?owner` на конце (в интерфейсе ссылки на него нет). Регистрация новых аккаунтов должна быть выключена в Supabase (Authentication → Sign In / Providers → Allow new users to sign up).

## Настройка Supabase

1. Создайте проект на Supabase.
2. В SQL Editor по порядку примените миграции из `supabase/migrations/` (`001_initial.sql`, `002_category_icons.sql`, `003_custom_category_icons.sql`, `004_item_outfit_order.sql`).
3. Включите Email Auth в Authentication -> Providers.
4. Добавьте URL приложения в Authentication -> URL Configuration:
   - Site URL: `https://masloholst.github.io/Outfeeder/`
   - Redirect URLs: `https://masloholst.github.io/Outfeeder/` и `http://localhost:5173/`
5. Скопируйте Project URL и publishable/anon key в переменные окружения.
6. Не размещайте service-role key в клиентском приложении.

Миграции создают таблицы `categories`, `outfits`, `items`, приватные buckets `outfits` и `item-crops`, а также RLS policies для данных и storage; `002`/`003` добавляют иконки категорий (`categories.icon_key`), `004` — порядок вещей внутри аутфита (`items.outfit_sort_order`).

## Переход на собственный backend

Supabase — первоначальный backend, а не обязательная постоянная часть интерфейса. Планируемая граница состоит из auth/repository/storage интерфейсов с заменяемыми адаптерами. Перед расширением функциональности прямые вызовы Supabase из React-компонентов следует вынести в Supabase-адаптер. В дальнейшем собственный HTTP API и приватное объектное хранилище подключаются через те же интерфейсы.

Миграция backend должна переносить записи и оригиналы/crops с сохранением ID, `user_id`, связей вещей с аутфитами и категориями, порядка и статусов. До отключения Supabase нужно сверить данные и доступы и иметь план отката. См. [ARCHITECTURE.md](./ARCHITECTURE.md) и [PROJECT_PLAN.md](./PROJECT_PLAN.md).

## Документация

- [PROJECT_PLAN.md](./PROJECT_PLAN.md) — этапы, текущее состояние, технический долг, ближайший план.
- [ARCHITECTURE.md](./ARCHITECTURE.md) — структура кода, модель данных, backend-граница.
- [docs/STATISTICS.md](./docs/STATISTICS.md) — спецификация и план раздела статистики.

## Проверка

```powershell
npm.cmd run build
npm.cmd run lint
```

## Публикация на GitHub Pages

Workflow `.github/workflows/deploy.yml` собирает и публикует сайт при push в `main` или вручную через **Actions -> Deploy to GitHub Pages -> Run workflow**.

1. В репозитории откройте **Settings -> Pages** и выберите **GitHub Actions** в разделе **Build and deployment -> Source**.
2. Откройте **Settings -> Secrets and variables -> Actions -> Variables** и добавьте:
   - `VITE_SUPABASE_URL` — Project URL из Supabase **Project Settings -> API Keys**.
   - `VITE_SUPABASE_ANON_KEY` — publishable key (`sb_publishable_...`) или legacy anon key из Supabase **Project Settings -> API Keys**.
3. Workflow автоматически соберёт `dist` и опубликует сайт по адресу `https://masloholst.github.io/Outfeeder/`.
4. В Supabase **Authentication -> URL Configuration** добавьте этот адрес как **Site URL** и **Redirect URL**. Для локальной разработки также разрешите `http://localhost:5173/`.

Для деплоя на GitHub Pages не нужны Vercel-аккаунт, Vercel-токен или Supabase Personal Access Token. Supabase URL и publishable/anon key являются клиентской конфигурацией и попадут в браузерный bundle; RLS-политики должны ограничивать доступ к данным. Не используйте `service_role` или Supabase secret key в frontend.
