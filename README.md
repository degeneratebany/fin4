# fin4

Discord-подобный чат на React + Vite + Supabase.

## Что уже реализовано
- Регистрация и вход через Supabase Auth.
- Создание серверов и каналов.
- Просмотр участников сервера.
- Сообщения в реальном времени.
- Поиск по загруженным сообщениям текущего канала.
- Редактирование и удаление собственных сообщений.
- Переименование и удаление своих серверов и каналов.
- Вступление по коду приглашения.
- Изменение отображаемого имени профиля.
- Адаптивная тёмная тема.

## Подключение
1. Распакуй архив.
2. В корне проекта создай `.env` на основе `.env.example`.
3. Укажи `VITE_SUPABASE_URL` и `VITE_SUPABASE_ANON_KEY` (только Publishable/anon key, НЕ secret key).
4. В Supabase → SQL Editor запусти `supabase/upgrade.sql` целиком один раз.
5. Установи зависимости: `npm install`.
6. Локальный запуск: `npm run dev`.
7. Для проверки сборки: `npm run build`.

## Vercel
- Root Directory: пустое поле (корень репозитория).
- Build Command: `npm run build`.
- Output Directory: `dist`.
- Environment Variables (Production): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
- После добавления переменных сделай Redeploy.

## Важно
`upgrade.sql` не удаляет таблицы или строки, но пересоздаёт RLS-политики пяти таблиц приложения (`profiles`, `servers`, `server_members`, `channels`, `messages`). Запускай его только в проекте fin4. Существующий триггер `server_owner_membership` должен оставаться включённым: он автоматически добавляет создателя в `server_members`.

Вступление по приглашению реализовано через RPC `join_server_by_invite`, чтобы клиент не мог напрямую добавлять себя в произвольные серверы.
