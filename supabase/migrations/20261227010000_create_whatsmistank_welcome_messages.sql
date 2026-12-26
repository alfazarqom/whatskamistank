create table if not exists public.whatsmistank_welcome_messages (
  id uuid primary key default gen_random_uuid(),
  phone_number text not null unique,
  inbound_wamid text not null,
  status text not null default 'processing'
    check (status in ('processing', 'sent', 'failed', 'unknown')),
  outbound_wamid text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.whatsmistank_welcome_messages enable row level security;
revoke all on table public.whatsmistank_welcome_messages from anon, authenticated;
grant all on table public.whatsmistank_welcome_messages to service_role;
comment on table public.whatsmistank_welcome_messages is
  'One-time automatic WhatsApp welcome delivery per customer phone number.';
