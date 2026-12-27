# Getting Started

Fork WhatsMistank untuk menjalankannya dengan GitHub, Supabase, dan Meta account milik Anda sendiri. **Tidak diperlukan Supabase MCP, Supabase connector ChatGPT, atau akses ke project pemilik.**

## Alur instalasi
```mermaid
flowchart TD
 A[Fork GitHub] --> B[Isi config/supabase.js]
 B --> C[Buat Supabase project sendiri]
 C --> D[Jalankan migrations]
 D --> E[Deploy 5 Edge Functions]
 E --> F[Konfigurasi WhatsApp Cloud API]
 F --> G[Deploy GitHub Pages via Actions]
 G --> H[Uji Inbox dan Push]
```

Prasyarat: akun GitHub, Supabase, Meta Developer/WhatsApp Business, browser modern, dan HTTPS untuk Web Push.

Urutan:
1. Fork repository.
2. Buat Supabase project baru.
3. Ikuti [Supabase Connection](./02-SUPABASE-CONNECTION.md).
4. Ikuti [Database Setup](./03-DATABASE-SETUP.md).
5. Ikuti [Edge Functions](./04-EDGE-FUNCTIONS.md).
6. Ikuti [WhatsApp Cloud API](./05-WHATSAPP-CLOUD-API.md).
7. Ikuti [Push Notification](./06-PUSH-NOTIFICATION.md).
8. Ikuti [GitHub Pages](./07-GITHUB-PAGES.md).

Source of truth: `config/supabase.js`, `supabase/migrations/`, `supabase/functions/`, dan `supabase/config.toml`. Project pemilik bukan dependency.
