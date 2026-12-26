# Supabase Setup (Fork / Self-Hosted)

Panduan ini menjelaskan cara menghubungkan fork WhatsMistank ke **Supabase project milik Anda sendiri**. Jangan menggunakan URL, API key, database, WhatsApp credentials, atau VAPID keys milik pemilik repository.

> **Status kelengkapan saat ini:** repository menyimpan source Edge Functions WhatsMistank di `supabase/functions/` dan migration Interactive Reply di `supabase/migrations/`. Source pada repository perlu tetap dibandingkan dengan versi runtime sebelum deployment ulang fungsi yang sudah aktif.

## 1. Arsitektur dan komponen

Frontend adalah static PWA (HTML/JavaScript) yang menggunakan Supabase JS v2 dari CDN.

| Komponen | Nama |
| --- | --- |
| Database pesan | `public.whatsmistank_messages` |
| Konfigurasi WhatsApp | `public.whatsmistank_configuration` |
| Push subscriptions | `public.whatsmistank_push_subscriptions` |
| Send message | `whatsmistank-whatsapp-send-messages` |
| Meta webhook | `whatsmistank-whatsapp-webhook` |
| Push notifications | `whatsmistank-push` |
| Meta diagnostics (opsional) | `whatsmistank-meta-diagnostics` |
| Push config RPC | `public.whatsmistank_vapid_config()` |

Alur utama:

1. Browser membaca pesan dari `whatsmistank_messages` melalui Supabase Data API.
2. Supabase Realtime mengirim perubahan pada tabel pesan.
3. Pengiriman pesan keluar menggunakan Edge Function `whatsmistank-whatsapp-send-messages`.
4. Meta mengirim event masuk ke `whatsmistank-whatsapp-webhook`.
5. Webhook menyimpan pesan dan meminta `whatsmistank-push` mengirim Web Push.
6. Browser mendaftarkan subscription ke `whatsmistank-push`; Service Worker menerima dan menampilkan notifikasi.

Aplikasi saat ini tidak memakai login pengguna. Publishable key memang digunakan di browser; **jangan pernah memasukkan secret key atau service_role key ke frontend**.

## 2. Buat Supabase project sendiri

1. Buat project baru di [Supabase Dashboard](https://supabase.com/dashboard).
2. Pilih region dan simpan database password di tempat aman.
3. Buka **Project Settings → API**.
4. Catat:
   - Project URL.
   - Publishable key (format modern biasanya diawali `sb_publishable_`).
5. Jangan menggunakan secret key (`sb_secret_...`) atau legacy service-role key di browser.

Nilai tersebut khusus untuk project fork Anda.

## 3. Siapkan database

Buka **SQL Editor** di project baru, lalu jalankan SQL berikut. SQL ini membuat tiga tabel yang dipakai aplikasi, mengaktifkan RLS, memberi akses baca publik hanya pada tabel pesan (sesuai model aplikasi saat ini), dan menambahkan tabel pesan ke Realtime.

```sql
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
  direction text not null check (direction in ('inbound', 'outbound')),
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

-- Aplikasi saat ini membaca daftar/pesan chat sebagai anon.
grant select on table public.whatsmistank_messages to anon;

drop policy if exists whatsmistank_public_read_messages
  on public.whatsmistank_messages;

create policy whatsmistank_public_read_messages
  on public.whatsmistank_messages
  for select
  to anon
  using (true);

-- Konfigurasi dan push subscription tidak diberi policy client.
-- Edge Functions mengakses keduanya menggunakan service-role di server.

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'whatsmistank_messages'
  ) then
    alter publication supabase_realtime
      add table public.whatsmistank_messages;
  end if;
end
$$;
```

### Struktur tabel

**`whatsmistank_configuration`**

| Kolom | Tipe | Keterangan |
| --- | --- | --- |
| `id` | uuid | Primary key |
| `config_key` | text | Key konfigurasi, unique |
| `config_value` | text | Nilai konfigurasi |
| `config_group` | text | Kelompok konfigurasi |
| `description` | text | Keterangan opsional |
| `is_sensitive` | boolean | Penanda nilai sensitif |
| `updated_at` | timestamptz | Waktu perubahan |

**`whatsmistank_messages`**

| Kolom | Tipe | Keterangan |
| --- | --- | --- |
| `id` | uuid | Primary key |
| `wamid` | text | ID pesan Meta, unique jika tersedia |
| `phone_number` | text | Nomor WhatsApp |
| `direction` | text | `inbound` atau `outbound` |
| `message_type` | text | Jenis pesan |
| `message_body` | text | Isi ringkas pesan |
| `status` | text | Status pesan |
| `payload` | jsonb | Payload provider |
| `created_at`, `updated_at` | timestamptz | Timestamp |

**`whatsmistank_push_subscriptions`**

| Kolom | Tipe | Keterangan |
| --- | --- | --- |
| `id` | uuid | Primary key |
| `endpoint` | text | Push endpoint, unique |
| `p256dh`, `auth` | text | Kunci subscription browser |
| `is_active` | boolean | Status subscription |
| `created_at`, `updated_at`, `last_seen_at` | timestamptz | Timestamp |

## 4. Konfigurasi WhatsApp Cloud API

Siapkan aplikasi Meta dan WhatsApp Business Platform Anda sendiri. Isi nilai konfigurasi berikut pada tabel `whatsmistank_configuration`. Gunakan SQL Editor dan ganti placeholder dengan nilai milik Anda; jangan commit nilai asli ke Git.

| `config_key` | `config_group` | Sensitif |
| --- | --- | --- |
| `WHATSAPP_ACCESS_TOKEN` | authentication | Ya |
| `WHATSAPP_APP_ID` | authentication | Tidak |
| `WHATSAPP_APP_SECRET` | authentication | Ya |
| `WHATSAPP_BUSINESS_ACCOUNT_ID` | account | Tidak |
| `WHATSAPP_GRAPH_API_VERSION` | api | Tidak |
| `WHATSAPP_PHONE_NUMBER_ID` | account | Tidak |
| `WHATSAPP_VERIFY_TOKEN` | webhook | Ya |

Contoh template (ganti seluruh placeholder sebelum dijalankan):

```sql
insert into public.whatsmistank_configuration
  (config_key, config_value, config_group, description, is_sensitive)
values
  ('WHATSAPP_ACCESS_TOKEN', '<YOUR_META_ACCESS_TOKEN>', 'authentication', 'Meta access token', true),
  ('WHATSAPP_APP_ID', '<YOUR_META_APP_ID>', 'authentication', 'Meta app ID', false),
  ('WHATSAPP_APP_SECRET', '<YOUR_META_APP_SECRET>', 'authentication', 'Meta app secret', true),
  ('WHATSAPP_BUSINESS_ACCOUNT_ID', '<YOUR_WABA_ID>', 'account', 'WhatsApp Business Account ID', false),
  ('WHATSAPP_GRAPH_API_VERSION', '<YOUR_GRAPH_API_VERSION>', 'api', 'Graph API version enabled for your Meta app', false),
  ('WHATSAPP_PHONE_NUMBER_ID', '<YOUR_PHONE_NUMBER_ID>', 'account', 'WhatsApp phone number ID', false),
  ('WHATSAPP_VERIFY_TOKEN', '<YOUR_WEBHOOK_VERIFY_TOKEN>', 'webhook', 'Webhook verification token', true)
on conflict (config_key) do update
set config_value = excluded.config_value,
    config_group = excluded.config_group,
    description = excluded.description,
    is_sensitive = excluded.is_sensitive,
    updated_at = now();
```

Nilai `WHATSAPP_GRAPH_API_VERSION` harus merupakan versi yang didukung aplikasi Meta Anda; jangan menyalin versi lama tanpa memeriksa dukungan terbaru.

> Pada backend yang diaudit, nilai WhatsApp disimpan sebagai teks di tabel konfigurasi dan dibaca oleh Edge Functions menggunakan service-role. Ini berarti nilai tersebut bukan secret terenkripsi pada level aplikasi/database. Jangan memberi akses Data API kepada `anon` atau `authenticated` untuk tabel konfigurasi.

## 5. Edge Functions yang dibutuhkan

Deploy fungsi berikut ke project fork dengan source code yang sesuai:

| Function | Tugas | `verify_jwt` pada backend yang diaudit |
| --- | --- | --- |
| `whatsmistank-whatsapp-send-messages` | Kirim text/template message ke Meta dan simpan pesan keluar | `false` |
| `whatsmistank-whatsapp-webhook` | Verifikasi webhook, validasi signature, simpan pesan masuk/status | `false` |
| `whatsmistank-interactive-reply` | Pesan pembuka otomatis/manual dan routing Button ID | `false` (service-role check untuk webhook; manual inbox memakai publishable key) |
| `whatsmistank-push` | Registrasi subscription, menyediakan VAPID public key, mengirim push | `false` |
| `whatsmistank-meta-diagnostics` | Pemeriksaan token dan subscription Meta; opsional | `false` |

**Penting:** source untuk fungsi yang tercantum harus ditinjau terhadap versi runtime project sebelum deployment. Jangan melakukan deploy massal seluruh fungsi hanya untuk memperbarui satu fungsi; deploy hanya fungsi yang memang berubah.

Setelah source tersedia, pola deployment dengan Supabase CLI adalah:

```bash
supabase login
supabase link --project-ref YOUR_PROJECT_REF

# Jalankan hanya setelah source function tersedia:
supabase functions deploy whatsmistank-whatsapp-send-messages --no-verify-jwt
supabase functions deploy whatsmistank-whatsapp-webhook --no-verify-jwt
supabase functions deploy whatsmistank-push --no-verify-jwt
supabase functions deploy whatsmistank-meta-diagnostics --no-verify-jwt
```

Edge Functions menggunakan runtime environment project, termasuk `SUPABASE_URL` dan `SUPABASE_SERVICE_ROLE_KEY`. Nilai service-role hanya boleh digunakan di server function, tidak di browser.

### Webhook Meta

Setelah function webhook tersedia, masukkan callback URL berikut pada konfigurasi Webhooks Meta:

```text
https://YOUR_PROJECT_REF.supabase.co/functions/v1/whatsmistank-whatsapp-webhook
```

Gunakan verify token yang sama dengan nilai `WHATSAPP_VERIFY_TOKEN`. Subscribe ke field webhook `messages`. Backend yang diaudit memeriksa signature `X-Hub-Signature-256` menggunakan App Secret dan memproses pesan serta status dari payload webhook.

### Catatan akses endpoint

Pada project yang diaudit, endpoint send dan diagnostics juga berjalan dengan `verify_jwt=false` dan tidak memiliki autentikasi aplikasi tambahan di source yang diperiksa. Artinya endpoint tersebut dapat dipanggil publik. Ini adalah kondisi existing, **bukan rekomendasi keamanan**. Jangan membuka endpoint tersebut untuk penggunaan publik/produksi tanpa meninjau dan menambahkan mekanisme autentikasi serta pembatasan akses terlebih dahulu. Webhook Meta memang memerlukan endpoint yang dapat dijangkau Meta; validasi signature tetap wajib.

## 6. Push Notification dan VAPID

Push membutuhkan:

- Edge Function `whatsmistank-push`.
- Tabel `whatsmistank_push_subscriptions`.
- RPC `public.whatsmistank_vapid_config()`.
- VAPID key pair yang dibuat khusus untuk project fork.

Pada backend yang diaudit, nama secret Vault yang dipakai adalah:

- `whatsmistank_vapid_public_key`
- `whatsmistank_vapid_private_key`
- `whatsmistank_vapid_subject`

Jangan menyalin VAPID key dari project lain. Function push dapat menginisialisasi key pair melalui RPC tersebut jika konfigurasi belum tersedia. Namun definisi RPC dan migration Vault terkait belum tersedia di repository, sehingga bagian ini belum dapat direplikasi otomatis hanya dari fork.

Setelah fungsi Push siap, frontend mengambil public key melalui GET ke endpoint `whatsmistank-push`, kemudian mengirim subscription melalui POST dengan `action: "subscribe"`. Service Worker di repository menangani event `push` dan `notificationclick`.

## 7. Hubungkan frontend ke project fork

Buka `index.html`, cari konfigurasi di awal script, lalu ganti URL dan Publishable Key:

```js
const SUPABASE_URL = "https://YOUR_PROJECT_REF.supabase.co";
const SUPABASE_KEY = "YOUR_SUPABASE_PUBLISHABLE_KEY";
const SEND_URL = SUPABASE_URL + "/functions/v1/whatsmistank-whatsapp-send-messages";
const PUSH_URL = SUPABASE_URL + "/functions/v1/whatsmistank-push";
const client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
```

Jangan memasukkan:
- Supabase secret key atau service-role key.
- WhatsApp Access Token atau App Secret.
- VAPID private key.
- Database password.

Semua credential privat harus tetap berada di sisi server/database dengan akses terbatas.

## 8. Deploy frontend

1. Commit perubahan konfigurasi pada fork Anda.
2. Aktifkan GitHub Pages pada repository fork.
3. Pastikan HTTPS aktif karena Service Worker dan Push API memerlukan secure context.
4. Buka URL GitHub Pages fork.
5. Aktifkan Push Notification dari halaman Setting setelah seluruh komponen backend Push tersedia.

## 9. Checklist verifikasi

- [ ] Project URL dan Publishable Key menunjuk ke project fork.
- [ ] Tiga tabel WhatsMistank tersedia.
- [ ] RLS aktif pada ketiga tabel.
- [ ] Hanya akses baca pesan publik yang diberikan sesuai model no-login saat ini.
- [ ] `whatsmistank_messages` masuk ke publication `supabase_realtime`.
- [ ] Tujuh konfigurasi WhatsApp telah diisi tanpa memasukkan nilainya ke Git.
- [ ] Source dan deployment Edge Functions tersedia serta diuji.
- [ ] Webhook Meta berhasil diverifikasi dan menerima pesan.
- [ ] Pesan masuk dan keluar tersimpan di database.
- [ ] RPC VAPID tersedia dan menggunakan key pair project fork.
- [ ] Push subscription dan pengiriman push berhasil diuji pada perangkat.
- [ ] PWA berjalan dari origin HTTPS fork.

## 10. Batasan dan catatan keamanan

- Fork repository **tidak** menyalin Supabase database, Edge Functions, Vault, secrets, atau konfigurasi Meta.
- Backend yang diaudit menggunakan no-login. Policy `anon SELECT USING (true)` pada `whatsmistank_messages` membuat data pesan/nomor telepon dapat dibaca oleh client publik yang memiliki akses Data API. Jangan gunakan konfigurasi ini untuk data sensitif atau deployment publik tanpa meninjau ulang model akses.
- Tabel konfigurasi dan push subscription memiliki RLS aktif dan tidak memiliki policy client pada project yang diaudit.
- Endpoint send dan diagnostics yang `verify_jwt=false` perlu ditinjau sebelum dipublikasikan.
- Jangan pernah membagikan service-role key, WhatsApp secrets, VAPID private key, atau isi Vault.
- Database project sumber yang diaudit juga memiliki tabel dan function untuk aplikasi lain. Panduan ini hanya mencakup komponen WhatsMistank dan tidak meminta Anda menyalin resource aplikasi lain.

## 11. Referensi dokumentasi resmi

- [Supabase: API keys](https://supabase.com/docs/guides/api/api-keys)
- [Supabase: Securing your API](https://supabase.com/docs/guides/api/securing-your-api)
- [Supabase: Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [Supabase: Realtime](https://supabase.com/docs/guides/realtime)
- [Supabase: Edge Functions](https://supabase.com/docs/guides/functions)
- [Supabase CLI](https://supabase.com/docs/reference/cli/introduction)
- [Meta: WhatsApp Cloud API](https://developers.facebook.com/docs/whatsapp/cloud-api/)
- [Meta: Webhooks](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/)


## 12. Interactive Reply v1.2

- Webhook meneruskan hanya event `interactive.button_reply` ke `whatsmistank-interactive-reply` setelah pesan inbound berhasil disimpan.
- Fungsi baru memerlukan JWT dan memeriksa bahwa bearer token sama persis dengan `SUPABASE_SERVICE_ROLE_KEY` milik runtime. Kredensial ini hanya digunakan server-to-server dan tidak boleh masuk ke frontend.
- Routing menggunakan Button ID `mulai_persiapan`, `konsultasi_ustadz`, dan `informasi_persiapan`; judul tombol bukan identifier.
- Respons dikirim langsung melalui WhatsApp Graph API. Fungsi `whatsmistank-whatsapp-send-messages` v4 tidak diubah.
- Tabel privat `whatsmistank_interactive_replies` mencatat satu proses per `inbound_wamid` dengan UNIQUE constraint dan RLS aktif tanpa policy client.
- Status `unknown` tidak dicoba ulang otomatis karena hasil request ke Meta bisa tidak diketahui; ini mencegah duplikasi pesan.
- Respons hanya dikirim jika timestamp pesan masih berada dalam customer service window 24 jam.
- Push Notification v1.1, UI, dan fitur gambar tidak diubah.


## 13. Pesan Pembuka Otomatis dan Manual

- Pesan pembuka v1.0 dikirim otomatis satu kali per nomor pelanggan pada pesan inbound pertama setelah fitur aktif; nomor yang sudah memiliki riwayat pesan inbound di Inbox tidak menerima pesan otomatis saat pesan berikutnya masuk.
- Admin dapat mengirim ulang pesan pembuka yang sama melalui tombol **Kirim Pesan Pembuka** di header percakapan Inbox.
- Isi pesan dan Button ID tetap: `mulai_persiapan`, `konsultasi_ustadz`, `informasi_persiapan`.
- Judul tombol kedua yang digunakan pada payload Meta adalah `Konsultasi Ustadz` agar memenuhi batas panjang judul Reply Button. Button ID tidak berubah.
- Tabel privat `whatsmistank_welcome_messages` memakai unique `phone_number` untuk mencegah pengiriman otomatis berulang.
- Fungsi `whatsmistank-interactive-reply` menerima action internal `auto_welcome` dan `interactive_reply` hanya dengan bearer service-role. Action `manual_welcome` dipanggil dari Inbox dan hanya menerima nomor yang sudah memiliki pesan inbound tersimpan.
- Endpoint manual menggunakan `verify_jwt=false` karena aplikasi Inbox saat ini belum memakai login. Browser menyertakan publishable key, tetapi endpoint ini belum memiliki autentikasi admin; siapa pun yang mengetahui endpoint dan nomor yang sudah memiliki pesan inbound dapat memicu pengiriman ulang pesan pembuka tetap. Endpoint tidak menerima teks/payload bebas. Ini mengikuti model no-login saat ini dan perlu dipertimbangkan sebelum aplikasi dipublikasikan secara luas.
- Tes kontrak tersedia di `supabase/functions/whatsmistank-interactive-reply/_shared/interactive-reply.test.mjs` dan dapat dijalankan dengan `node --test`.
