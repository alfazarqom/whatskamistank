# Database Setup

Empat migration di `supabase/migrations/` adalah bootstrap lengkap untuk project baru:

1. `20261226000000_create_whatsmistank_core.sql`
2. `20261226010000_create_whatsmistank_vapid_vault.sql`
3. `20261227000000_create_whatsmistank_interactive_replies.sql`
4. `20261227010000_create_whatsmistank_welcome_messages.sql`

## Metode A — CLI v3

```bash
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase migration list --remote
supabase db push --remote
```

Pastikan target project ref benar sebelum menyetujui. Untuk non-interactive, tambahkan `--yes` setelah verifikasi target.

## Metode B — Dashboard SQL Editor

Buka project Anda → SQL Editor. Salin dan jalankan isi keempat file migration di atas satu per satu sesuai urutan. Supabase Vault harus tersedia/diaktifkan pada Database → Extensions sebelum migration VAPID dijalankan.

## Objek yang dibuat

Lima tabel: configuration, messages, push_subscriptions, interactive_replies, welcome_messages. Termasuk RLS, grants, unique indexes, Realtime publication untuk messages, Vault RPC `whatsmistank_vapid_config`, dan ACL RPC yang membatasi EXECUTE ke `service_role` serta administrator.

Verifikasi:

```sql
select table_name from information_schema.tables
where table_schema='public' and table_name like 'whatsmistank_%'
order by table_name;

select pubname, tablename from pg_publication_tables
where pubname='supabase_realtime' and tablename='whatsmistank_messages';

select p.oid::regprocedure, p.proacl from pg_proc p
join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname='whatsmistank_vapid_config';
```

Migration tidak menyalin data atau resource dari project pemilik.
