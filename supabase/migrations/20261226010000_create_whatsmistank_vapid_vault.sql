-- Keep VAPID signing material in Supabase Vault.
create extension if not exists supabase_vault with schema vault;

create or replace function public.whatsmistank_vapid_config(
  p_public text default null,
  p_private text default null,
  p_subject text default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, vault
as $function$
declare
  v_public_id uuid;
  v_private_id uuid;
  v_subject_id uuid;
  v_result jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('whatsmistank_vapid_config'));
  if p_public is not null or p_private is not null or p_subject is not null then
    if p_public is null or p_private is null or p_subject is null then
      raise exception 'All VAPID values are required';
    end if;
    select id into v_public_id from vault.secrets where name='whatsmistank_vapid_public_key' limit 1;
    select id into v_private_id from vault.secrets where name='whatsmistank_vapid_private_key' limit 1;
    select id into v_subject_id from vault.secrets where name='whatsmistank_vapid_subject' limit 1;
    if v_public_id is null then perform vault.create_secret(p_public,'whatsmistank_vapid_public_key','WhatsMistank VAPID public key',null); end if;
    if v_private_id is null then perform vault.create_secret(p_private,'whatsmistank_vapid_private_key','WhatsMistank VAPID private signing key',null); end if;
    if v_subject_id is null then perform vault.create_secret(p_subject,'whatsmistank_vapid_subject','WhatsMistank VAPID contact URI',null); end if;
  end if;
  select coalesce(jsonb_object_agg(name,decrypted_secret),'{}'::jsonb) into v_result
  from vault.decrypted_secrets
  where name in ('whatsmistank_vapid_public_key','whatsmistank_vapid_private_key','whatsmistank_vapid_subject');
  return v_result;
end;
$function$;

revoke all on function public.whatsmistank_vapid_config(text,text,text) from public, anon, authenticated;
grant execute on function public.whatsmistank_vapid_config(text,text,text) to service_role;
comment on function public.whatsmistank_vapid_config(text,text,text) is
  'Reads and initializes WhatsMistank VAPID secrets in Supabase Vault. EXECUTE is restricted to service_role.';
