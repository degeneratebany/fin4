# fin4

A Discord-inspired chat app built with React, Vite and Supabase.

## Configure

Create `.env` from `.env.example` and set:

- `VITE_SUPABASE_URL`: your Supabase project URL
- `VITE_SUPABASE_ANON_KEY`: your Supabase Publishable key (or legacy anon key)

Never put a `service_role` or `sb_secret` key in this project.

## Run locally

```bash
npm install
npm run dev
```

## Deploy

Push the project files to the GitHub repository connected to Vercel. Keep the Vercel root directory empty. Set the two environment variables above for Production and redeploy.

## Existing database repair

This project uses the existing database schema, including `messages.sender_id` (not `messages.user_id`). Run `supabase/repair.sql` once in Supabase SQL Editor before deploying this version. It adds the owner policies required for server/channel management, message policies using `sender_id`, profile update permission, and the invite-join RPC. It does not drop tables or delete existing rows.

## Features

- Email/password sign-up and sign-in
- Server creation, renaming and deletion
- Channel creation, renaming and deletion
- Invite-code joining and invite-link copying
- Realtime chat using `messages.sender_id`
- Editing and deleting your own messages
- Member list and profile display-name editing
- Message search within the active channel
- Responsive dark interface with custom dialogs and clear operation feedback

Some advanced features (file uploads, voice/video calls, direct messages, moderation roles) are not included yet.
