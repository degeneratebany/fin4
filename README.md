# FIN4

FIN4 is a community chat application built with React, Vite and Supabase.

## Requirements

- Node.js 20 or newer
- A Supabase project

## Local setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env` and set the public client values:

   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
   ```

3. Start the development server:

   ```bash
   npm run dev
   ```

Never put a Supabase `sb_secret` or legacy `service_role` key in the browser app, `.env` used by Vite, or Vercel's `VITE_` variables.

## Deployment

Deploy the repository root with Vercel. Keep the Root Directory setting empty. Configure `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` for Production, then redeploy.

## Server/channel upgrade

Before deploying the server/channel UI update, make a Supabase backup and run `supabase/server-channel-upgrade.sql` once in the Supabase SQL Editor. This is an additive migration: it adds a `category` column to channels, creates custom-role tables, and installs permission-checking functions for channel management, member removal, leaving a server, and invite rotation. It does not recreate or delete existing servers, channels, messages, profiles, or memberships.

The migration replaces the existing `fin4_channels_create_owner`, `fin4_channels_update_owner`, and `fin4_channels_delete_owner` policies so that the server owner or a member with the relevant custom role permission can manage channels. Review the migration before running it. Do not run it against a different schema without checking table and policy names.

## Database safety

This project is connected to an existing Supabase database. Do not run `schema.sql`, `upgrade.sql`, or `repair.sql` blindly against it. Some SQL files are historical setup/reference files and may not exactly match the live database. Review every proposed migration against the current schema and RLS policies, and make a database backup before applying changes.

The live messages table uses `sender_id` as the author column. Do not replace it with `user_id`.

## Current features

- Email/password sign-up and sign-in
- Server creation, renaming and deletion
- Channel creation, renaming and deletion
- Channel categories
- Custom server roles with channel/member-management permissions
- Member role assignment and member removal
- Leave-server action and invite-code rotation
- Invite-code joining and invite-link copying
- Realtime text chat
- Editing and deleting your own messages
- Member list and profile display-name display
- Message search in the active channel
- Responsive dark interface

Direct messages, file attachments in chat, voice/video calls, and ownership transfer are not implemented yet.


## Изображения в сообщениях

Для включения отправки изображений один раз выполни содержимое `supabase/message-attachments.sql` в Supabase → SQL Editor → New query → Run. Миграция добавляет необязательные поля вложения в `messages` и создаёт публичное хранилище `message-attachments` с ограничением 8 МБ и типами PNG/JPG/WEBP/GIF. Существующие сообщения и аккаунты не удаляются.

После выполнения SQL перезапусти или обнови приложение. Кнопка с картинкой прикрепляет изображение к сообщению, кнопка со смайлом открывает панель emoji.

## Профили, аватары серверов и передача владения

Перед публикацией обновления один раз выполни `supabase/profile-server-settings.sql` в Supabase SQL Editor. Миграция добавляет необязательное описание профиля (`profiles.bio`), аватар сервера (`servers.avatar_url`) и защищённую RPC-функцию передачи владения сервером. Существующие данные не удаляются.

Загрузка аватаров серверов использует bucket `avatars` и действующие Storage-политики владельца сервера. Не удаляй и не ослабляй эти политики. Статус «В сети» использует Supabase Realtime Presence: участник считается онлайн, пока его приложение подключено к FIN4.

## Новые возможности интерфейса

- Вставка изображений из буфера обмена через Ctrl+V и добавление перетаскиванием в область отправки.
- Просмотр изображения во встроенном полноэкранном просмотрщике.
- Переключение светлой/тёмной темы.
- Мини-профили участников и описание «О себе».
- Индикаторы присутствия через Realtime Presence.
- Единая панель настроек сервера: название, аватар, роли, приглашение, передача владения и удаление.
