# Edge Functions

Deploy lima source function di `supabase/functions/` ke project Fork Anda:

| Function | Peran |
|---|---|
| `whatsmistank-whatsapp-send-messages` | Kirim pesan |
| `whatsmistank-whatsapp-webhook` | Terima pesan/status |
| `whatsmistank-push` | Web Push |
| `whatsmistank-interactive-reply` | Interactive Reply/welcome |
| `whatsmistank-media` | Ambil media |

Semua lima function disetel `verify_jwt=false` pada baseline yang diaudit; pengaturan ini direpresentasikan dalam `supabase/config.toml`. Validasi aplikasi yang tersedia dan batasan endpoint dijelaskan di [Security](./08-SECURITY.md).

```bash
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase functions deploy whatsmistank-whatsapp-send-messages
supabase functions deploy whatsmistank-whatsapp-webhook
supabase functions deploy whatsmistank-push
supabase functions deploy whatsmistank-interactive-reply
supabase functions deploy whatsmistank-media
```

CLI v3 dapat meminta konfirmasi; untuk CI/non-interactive gunakan `--yes` hanya setelah target dipastikan. Jangan gunakan `--prune`.

Supabase otomatis menyediakan `SUPABASE_URL` dan `SUPABASE_SERVICE_ROLE_KEY` pada Edge runtime. Jangan masukkan Service Role Key ke frontend. WhatsApp credentials dibaca dari tabel konfigurasi; VAPID private key berada di Vault. Opsional `WHATS_MISTANK_VAPID_SUBJECT` mengganti subject URI; default-nya Project URL Fork sendiri.

`whatsmistank-meta-diagnostics` bukan function wajib karena source-nya tidak ada di repository.
