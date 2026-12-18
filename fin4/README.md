# fin4

A Discord-inspired web chat MVP built with React, Vite and Supabase.

## 1. Configure Supabase

Copy `.env.example` to `.env` and set:

- `VITE_SUPABASE_URL`: `https://YOUR_PROJECT_ID.supabase.co`
- `VITE_SUPABASE_ANON_KEY`: your Supabase **Publishable key** (or legacy anon key)

Never put a Supabase `service_role` or `sb_secret` key in this project.

## 2. Run locally

```bash
npm install
npm run dev
```

Open the local URL printed by Vite.

## 3. Deploy

Import this repository into Vercel. Set the two environment variables above in
Project Settings → Environment Variables, then deploy.

Build command: `npm run build`
Output directory: `dist`

## Current MVP features

- Supabase email/password sign-up and sign-in
- Profile creation
- Create servers and default `общий` channel
- Create text channels
- Send and receive channel messages with Supabase Realtime
- Basic member list and invite-code copying

Not yet implemented: joining by invite link, private messages, friend system,
file uploads, voice/video calls, moderation and full production security review.

## Database note

The app expects the tables and policies already created in the Supabase project.
Do not rerun `supabase/schema.sql` against a project that already has the tables.
