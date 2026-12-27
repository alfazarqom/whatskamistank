# Push Notification

Push Notification v1.1 memakai Web Push API, Service Worker, Edge Function `whatsmistank-push`, dan Supabase Vault. Setiap Fork membuat key pair VAPID baru di project-nya sendiri.

## Cara kerja

1. Migration `20261226010000_create_whatsmistank_vapid_vault.sql` membuat RPC Vault.
2. Saat aplikasi meminta public key melalui GET function, Edge Function memanggil RPC.
3. Jika Vault belum berisi key, function membuat VAPID key pair dan menyimpannya.
4. Hanya public key yang dikembalikan ke browser; private key tetap di Vault.
5. Default VAPID subject memakai Project URL Fork. Opsional secret `WHATS_MISTANK_VAPID_SUBJECT` dapat menggantinya.

## Setup

- Jalankan seluruh migrations.
- Deploy `whatsmistank-push`.
- Isi `config/supabase.js` dengan project Fork.
- Deploy GitHub Pages melalui HTTPS.
- Buka aplikasi → Setting → Push Notification → Aktifkan.
- Berikan izin notifikasi browser.

Tidak perlu menyalin VAPID key project lain atau mengisi private key secara manual.

## Verifikasi

- Vault memiliki secret bernama `whatsmistank_vapid_public_key`, `whatsmistank_vapid_private_key`, dan `whatsmistank_vapid_subject`.
- Subscription perangkat tersimpan di `whatsmistank_push_subscriptions`.
- Pesan WhatsApp inbound memicu Push saat aplikasi background atau ditutup.

Jangan tampilkan decrypted private key dalam log atau screenshot. Perilaku Push v1.1 dipertahankan.
