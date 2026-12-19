-- REFERENCE ONLY: initial schema snapshot. Do not run on the existing production database without review.
-- fin4 schema for a fresh Supabase project.
-- If you already ran the earlier SQL from the chat, do NOT run this file.
-- This file is a reference for a clean install; the existing project already has these tables.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  avatar_url text,
  created_at timestamptz default now()
);

create table if not exists public.servers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_id uuid references auth.users(id) on delete cascade,
  invite_code text unique default encode(gen_random_bytes(8), 'hex'),
  created_at timestamptz default now()
);

create table if not exists public.server_members (
  server_id uuid references public.servers(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  joined_at timestamptz default now(),
  primary key (server_id, user_id)
);

create table if not exists public.channels (
  id uuid primary key default gen_random_uuid(),
  server_id uuid references public.servers(id) on delete cascade,
  name text not null,
  created_at timestamptz default now()
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid references public.channels(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  content text not null,
  created_at timestamptz default now()
);

alter table public.profiles enable row level security;
alter table public.servers enable row level security;
alter table public.server_members enable row level security;
alter table public.channels enable row level security;
alter table public.messages enable row level security;

-- Policies are intentionally not recreated here. Keep the policies you already installed
-- in your Supabase project and review them before public launch.
