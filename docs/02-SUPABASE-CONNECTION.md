# Supabase Connection

1. Buka [Supabase Dashboard](https://supabase.com/dashboard), pilih organisasi Anda, lalu buat **New project**.
2. Tunggu project aktif.
3. Buka **Project Settings → API** / API Keys.
4. Salin Project URL dan **Publishable Key** (`sb_publishable_...`). Jangan gunakan Secret Key atau Service Role Key di browser.
5. Di repository Fork, edit `config/supabase.js`:

```js
url: "https://YOUR_PROJECT_REF.supabase.co",
publishableKey: "YOUR_SUPABASE_PUBLISHABLE_KEY"
```

Hanya dua nilai ini yang perlu diisi satu kali. Frontend memuat file tersebut sebagai script; Service Worker memuat file yang sama melalui `importScripts`. Jangan salin URL/key ke file lain.

File ini publik. Hanya Project URL dan Publishable Key yang boleh ada di dalamnya. Referensi: [Supabase API Keys](https://supabase.com/docs/guides/api/api-keys).

## CLI opsional

Install [Supabase CLI v3](https://supabase.com/docs/guides/local-development/cli/getting-started):

```bash
supabase login
supabase link --project-ref YOUR_PROJECT_REF
```

Tidak memerlukan MCP/connector. Pada CLI v3, database commands hosted memakai `--remote`; periksa output `Target:` sebelum konfirmasi. Perintah non-interaktif memerlukan `--yes`. Lihat [CLI v3 migration guide](https://supabase.com/docs/guides/local-development/cli/migrating-to-v3).
