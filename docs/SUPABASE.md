# Supabase Setup — Fork / Self-Hosted

Instalasi Supabase mandiri untuk Fork. Tidak membutuhkan Supabase MCP, Supabase connector ChatGPT, atau akses project pemilik.

Urutan panduan:
1. [Getting Started](./01-GETTING-STARTED.md)
2. [Supabase Connection](./02-SUPABASE-CONNECTION.md)
3. [Database Setup](./03-DATABASE-SETUP.md)
4. [Edge Functions](./04-EDGE-FUNCTIONS.md)
5. [WhatsApp Cloud API](./05-WHATSAPP-CLOUD-API.md)
6. [Push Notification](./06-PUSH-NOTIFICATION.md)
7. [GitHub Pages](./07-GITHUB-PAGES.md)
8. [Security](./08-SECURITY.md)
9. [Troubleshooting](./09-TROUBLESHOOTING.md)

## Source of truth
- `config/supabase.js`: URL + Publishable Key frontend dan Service Worker.
- `supabase/migrations/`: tabel, RLS, grants, Realtime, Vault RPC.
- `supabase/functions/`: lima Edge Functions.
- `supabase/config.toml`: CLI dan verify_jwt.

Gunakan Supabase project, Meta App, dan VAPID milik Fork Anda sendiri. Baca Security sebelum menggunakan data produksi.
