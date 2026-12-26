create table if not exists public.whatsmistank_interactive_replies (
  id uuid primary key default gen_random_uuid(),
  inbound_wamid text not null,
  phone_number text not null,
  button_id text not null,
  status text not null default 'processing'
    check (status in ('processing', 'sent', 'failed', 'unknown', 'skipped')),
  outbound_wamid text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint whatsmistank_interactive_replies_inbound_wamid_key unique (inbound_wamid)
);

alter table public.whatsmistank_interactive_replies enable row level security;

revoke all on table public.whatsmistank_interactive_replies from anon, authenticated;
grant all on table public.whatsmistank_interactive_replies to service_role;

comment on table public.whatsmistank_interactive_replies is
  'Private idempotency and delivery state for WhatsApp interactive button replies.';
