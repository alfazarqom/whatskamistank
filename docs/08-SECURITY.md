# Security and Existing Access Model

Dokumen ini menerangkan perilaku baseline saat diaudit; aplikasi belum memiliki autentikasi admin.

## Database access

| Resource | Baseline |
|---|---|
| `whatsmistank_messages` | SELECT publik untuk `anon` dengan policy `USING (true)` |
| `whatsmistank_configuration` | Server/service role dan administrator |
| `whatsmistank_push_subscriptions` | Server/service role dan administrator |
| `whatsmistank_interactive_replies` | Server/service role dan administrator |
| `whatsmistank_welcome_messages` | Server/service role dan administrator |
| VAPID RPC | EXECUTE `service_role` dan `postgres` |

Karena messages dapat dibaca melalui Data API publik, isi pesan, nomor telepon, dan payload tersimpan dapat diakses client publik. Jangan gunakan baseline no-login untuk data sensitif.

## Endpoint tanpa autentikasi admin

Kelima Edge Functions disetel `verify_jwt=false` agar sesuai perilaku saat ini. Source memiliki pemeriksaan tambahan yang berbeda per action:

- `whatsmistank-whatsapp-send-messages`: dapat dipanggil tanpa autentikasi admin aplikasi.
- `whatsmistank-interactive-reply`: action `manual_welcome` tidak memiliki autentikasi admin; action internal memeriksa service-role bearer.
- `whatsmistank-media`: endpoint media tidak memerlukan login aplikasi.
- `whatsmistank-push`: subscribe/unsubscribe publik; dispatch memeriksa service-role bearer.
- `whatsmistank-whatsapp-webhook`: dapat dijangkau Meta; POST memvalidasi signature Meta.

Ini adalah perilaku existing yang dipertahankan dalam Fork Readiness, bukan rekomendasi keamanan. Penambahan autentikasi admin atau perubahan RLS merupakan pekerjaan terpisah.

## Credential

- Project URL + Publishable Key: publik, berada di `config/supabase.js`.
- Service Role Key: hanya runtime Edge Functions.
- WhatsApp Access Token/App Secret: tabel configuration, jangan berikan akses client.
- VAPID private key: Supabase Vault.
- Database password/personal access token: simpan lokal, jangan commit.
- `is_sensitive=true` hanya marker; bukan enkripsi.

Jangan commit token, private key, file .env, isi Vault, atau data pelanggan.
