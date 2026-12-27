# WhatsMistank

WhatsMistank adalah aplikasi WhatsApp Inbox berbasis web/PWA untuk mengelola percakapan melalui WhatsApp Cloud API.

## Teknologi
- HTML, CSS, dan JavaScript static.
- PWA, manifest, dan Service Worker.
- Supabase Database, Realtime, Vault, dan Edge Functions.
- WhatsApp Cloud API.
- GitHub Pages via GitHub Actions.

Frontend tidak memerlukan React, Vite, atau build step.

## Fork dan instalasi
1. Fork repository.
2. Buat Supabase project Anda sendiri.
3. Isi Project URL dan Publishable Key **satu kali** di `config/supabase.js`.
4. Jalankan seluruh migration di `supabase/migrations/`.
5. Deploy lima Edge Functions dari `supabase/functions/`.
6. Hubungkan WhatsApp Cloud API milik Anda.
7. Aktifkan Push Notification.
8. Atur GitHub Pages → Source: **GitHub Actions**.

Fork tidak membutuhkan Supabase MCP, Supabase connector ChatGPT, atau akses ke project pemilik. Semua SQL, source function, dan instruksi konfigurasi tersedia di repository.

## Dokumentasi
Mulai dari [Getting Started](docs/01-GETTING-STARTED.md).
- [Supabase Connection](docs/02-SUPABASE-CONNECTION.md)
- [Database Setup](docs/03-DATABASE-SETUP.md)
- [Edge Functions](docs/04-EDGE-FUNCTIONS.md)
- [WhatsApp Cloud API](docs/05-WHATSAPP-CLOUD-API.md)
- [Push Notification](docs/06-PUSH-NOTIFICATION.md)
- [GitHub Pages](docs/07-GITHUB-PAGES.md)
- [Security](docs/08-SECURITY.md)
- [Troubleshooting](docs/09-TROUBLESHOOTING.md)

## Security
Jangan memasukkan Supabase Secret/Service Role Key, WhatsApp Access Token, App Secret, database password, atau VAPID private key ke frontend/Git. Aplikasi saat ini no-login; tabel pesan dapat dibaca publik dan beberapa endpoint belum memiliki autentikasi admin. Baca [Security](docs/08-SECURITY.md) sebelum penggunaan produksi.

## Source of truth
- `config/supabase.js`: konfigurasi Supabase frontend dan Service Worker.
- `supabase/migrations/`: seluruh database schema, RLS, grants, Realtime, VAPID RPC.
- `supabase/functions/`: lima Edge Functions.
- `supabase/config.toml`: konfigurasi CLI.
