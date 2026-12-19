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

## Database safety

This project is connected to an existing Supabase database. Do not run `schema.sql`, `upgrade.sql`, or `repair.sql` blindly against it. Some SQL files are historical setup/reference files and may not exactly match the live database. Review every proposed migration against the current schema and RLS policies, and make a database backup before applying changes.

The live messages table uses `sender_id` as the author column. Do not replace it with `user_id`.

## Current features

- Email/password sign-up and sign-in
- Server creation, renaming and deletion
- Channel creation, renaming and deletion
- Invite-code joining and invite-link copying
- Realtime text chat
- Editing and deleting your own messages
- Member list and profile display-name display
- Message search in the active channel
- Responsive dark interface

File uploads, direct messages, moderation roles, voice/video calls and profile-image upload are not implemented yet.
