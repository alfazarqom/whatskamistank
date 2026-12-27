# Troubleshooting

## Konfigurasi Supabase belum diisi
Edit `config/supabase.js`; pastikan Project URL dan Publishable Key berasal dari project yang sama dan tidak ada placeholder.

## Inbox gagal memuat pesan
Pastikan lima migrations sudah dijalankan, tabel messages punya SELECT grant untuk anon dan policy publik baseline, serta URL/key benar.

## Edge Function 404
Pastikan kelima function telah dideploy ke project Fork. Periksa project ref hasil `supabase link` dan daftar Functions di Dashboard.

## Webhook Meta gagal
Pastikan Callback URL memakai project ref Fork, Verify Token sama persis, App Secret benar, dan Business Account ID sesuai.

## Push tidak aktif
Pastikan HTTPS, izin browser, Vault/RPC migration, Edge Function Push, serta Service Worker versi terbaru. Periksa nama Vault secrets tanpa membuka private key.

## CLI menargetkan project yang salah
CLI v3 memakai local stack untuk database commands kecuali diberi `--remote`. Periksa output `Target:` sebelum menyetujui operasi hosted. Jangan memakai `--yes` sebelum memverifikasi target.

## GitHub Pages versi lama
Periksa Actions workflow dan Pages Source = GitHub Actions. Reload aplikasi setelah Service Worker diperbarui.
