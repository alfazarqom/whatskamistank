-- Core WhatsMistank schema for a clean Supabase project.
create table if not exists public.whatsmistank_configuration (
  id uuid primary key default gen_random_uuid(),
  config_key text not null unique,
  config_value text not null,
  config_group text not null default 'general',
  description text,
  is_sensitive boolean not null default false,
  updated_at timestamptz not null default now()
);
create table if not exists public.whatsmistank_messages (
  id uuid primary key default gen_random_uuid(),
  wamid text unique,
  phone_number text not null,
  direction text not null,
  message_type text not null,
  message_body text,
  status text not null default 'received',
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.whatsmistank_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
alter table public.whatsmistank_configuration enable row level security;
alter table public.whatsmistank_messages enable row level security;
alter table public.whatsmistank_push_subscriptions enable row level security;
revoke all on table public.whatsmistank_configuration from anon, authenticated;
revoke all on table public.whatsmistank_push_subscriptions from anon, authenticated;
grant all on table public.whatsmistank_configuration to service_role;
grant all on table public.whatsmistank_push_subscriptions to service_role;
-- Preserve the existing public no-login Inbox behavior.
revoke all on table public.whatsmistank_messages from anon, authenticated;
grant select on table public.whatsmistank_messages to anon;
grant all on table public.whatsmistank_messages to service_role;
drop policy if exists whatsmistank_public_read_messages on public.whatsmistank_messages;
create policy whatsmistank_public_read_messages on public.whatsmistank_messages
  for select to anon using (true);
do $$
begin
  if exists (select 1 from pg_publication where pubname='supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='whatsmistank_messages') then
    alter publication supabase_realtime add table public.whatsmistank_messages;
  end if;
end $$;
comment on table public.whatsmistank_configuration is 'Server-side configuration. is_sensitive is a marker, not encryption.';
comment on table public.whatsmistank_messages is 'WhatsApp messages used by the current public no-login Inbox.';
comment on table public.whatsmistank_push_subscriptions is 'Web Push subscriptions managed by the service-role Edge Function.';
