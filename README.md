# outfeeder

Визуальная библиотека аутфитов и вырезанных предметов одежды.

## Локальный запуск

```powershell
copy .env.example .env.local
npm.cmd install
npm.cmd run dev
```

Для текущего режима с Supabase заполните `.env.local` данными проекта. Если backend ещё не настроен, приложение можно запускать в demo-режиме: данные будут только в памяти вкладки и не переживут перезагрузку.

## Настройка Supabase

1. Создайте проект на Supabase.
2. В SQL Editor примените `supabase/migrations/001_initial.sql`.
3. Включите Email Auth в Authentication -> Providers.
4. Добавьте URL приложения в Authentication -> URL Configuration:
   - Site URL: адрес Vercel или `http://localhost:5173`
   - Redirect URLs: тот же адрес и `/`
5. Скопируйте Project URL и anon/publishable key в переменные окружения.
6. Не размещайте service-role key в клиентском приложении.

Миграция создает таблицы `categories`, `outfits`, `items`, приватные buckets `outfits` и `item-crops`, а также RLS policies для данных и storage.

## Переход на собственный backend

Supabase — первоначальный backend, а не обязательная постоянная часть интерфейса. Планируемая граница состоит из auth/repository/storage интерфейсов с заменяемыми адаптерами. Перед расширением функциональности прямые вызовы Supabase из React-компонентов следует вынести в Supabase-адаптер. В дальнейшем собственный HTTP API и приватное объектное хранилище подключаются через те же интерфейсы.

Миграция backend должна переносить записи и оригиналы/crops с сохранением ID, `user_id`, связей вещей с аутфитами и категориями, порядка и статусов. До отключения Supabase нужно сверить данные и доступы и иметь план отката. См. [ARCHITECTURE.md](./ARCHITECTURE.md) и [PROJECT_PLAN.md](./PROJECT_PLAN.md).

## Проверка

```powershell
npm.cmd run build
npm.cmd run lint
```

## Публикация на Vercel

1. Импортируйте репозиторий в Vercel.
2. Framework preset: Vite.
3. Build command: `npm run build`.
4. Output directory: `dist`.
5. Добавьте `VITE_SUPABASE_URL` и `VITE_SUPABASE_ANON_KEY` в Environment Variables.
6. Задайте production и preview URL в Redirect URLs Supabase.
