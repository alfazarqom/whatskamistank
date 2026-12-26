# WhatsMistank

WhatsMistank adalah aplikasi WhatsApp inbox berbasis web/PWA untuk mengelola percakapan WhatsApp melalui WhatsApp Cloud API.

## Teknologi saat ini

Versi repository saat ini menggunakan pendekatan **static website**:

- HTML, CSS, dan JavaScript.
- Entry point aplikasi: `index.html`.
- Progressive Web App (PWA) dengan `manifest.json` dan `service-worker.js`.
- Hosting frontend melalui **GitHub Pages**.
- Supabase sebagai backend untuk database, Realtime, dan Edge Functions.
- WhatsApp Cloud API untuk integrasi pesan.

Artinya, aplikasi saat ini **belum menggunakan React atau Vite**. Frontend dapat dijalankan sebagai file static dan dipublikasikan melalui GitHub Pages tanpa proses build frontend.

## Hosting dengan GitHub Pages

Untuk menjalankan fork Anda:

1. Fork repository ini ke akun GitHub Anda.
2. Sesuaikan konfigurasi Supabase di `index.html` dengan project Supabase milik Anda.
3. Ikuti panduan [Supabase Setup untuk Fork](docs/SUPABASE.md).
4. Buka repository fork → **Settings → Pages**.
5. Pilih branch `main` dan folder `/ (root)` sebagai source GitHub Pages.
6. Simpan pengaturan dan buka URL GitHub Pages yang diberikan GitHub.

Pastikan konfigurasi backend, WhatsApp Cloud API, dan Push Notification milik Anda sudah disiapkan sebelum menguji seluruh fitur.

## Struktur utama

```text
.
├── index.html          # Frontend HTML/CSS/JavaScript
├── manifest.json       # Konfigurasi PWA
├── service-worker.js   # Cache, offline support, dan push notification
├── icon.svg
├── icon-192.png
├── icon-512.png
└── docs/
    └── SUPABASE.md     # Panduan setup Supabase untuk repository fork
```

## Upgrade frontend ke React + Vite

Implementasi saat ini sengaja tetap menggunakan HTML static. Jika kebutuhan aplikasi berkembang, frontend **dapat di-upgrade ke React + Vite** sebagai tahap pengembangan berikutnya.

Upgrade tersebut merupakan opsi pengembangan, bukan persyaratan untuk menjalankan versi saat ini. Jika dilakukan, beberapa hal perlu disesuaikan:

- Memindahkan UI dan interaksi dari `index.html` ke komponen dan halaman React.
- Menggunakan Vite untuk development server dan production build.
- Mengatur output build Vite (umumnya folder `dist`) sebagai artifact yang dipublikasikan oleh GitHub Pages.
- Mengatur Vite `base` sesuai URL repository GitHub Pages, terutama untuk repository project pages.
- Memindahkan konfigurasi frontend ke environment variables Vite bila diperlukan. Variabel dengan prefix `VITE_` akan ikut terekspos ke browser; hanya gunakan untuk nilai publik seperti Supabase Project URL dan Publishable Key.
- Menyesuaikan registrasi Service Worker, manifest, asset path, dan strategi update PWA.
- Mempertahankan integrasi Supabase, WhatsApp Cloud API, Realtime, dan Push Notification yang sudah ada.

Upgrade framework tidak otomatis menyediakan backend. Supabase project, database, Edge Functions, secrets, serta konfigurasi Meta tetap harus disiapkan secara terpisah.

## Dokumentasi

- [Panduan Supabase untuk fork / self-hosted](docs/SUPABASE.md)
- [GitHub Pages](https://docs.github.com/pages)
- [React](https://react.dev/)
- [Vite](https://vite.dev/)

## Catatan

- Gunakan Supabase project dan kredensial WhatsApp Cloud API milik Anda sendiri.
- Jangan pernah menaruh Supabase secret/service-role key, WhatsApp Access Token, App Secret, atau VAPID private key di frontend maupun repository publik.
- Lakukan peninjauan akses dan keamanan backend sebelum membuka aplikasi untuk penggunaan publik.
