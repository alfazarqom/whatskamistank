# GitHub Pages Deployment

Repository menggunakan workflow GitHub Actions `.github/workflows/static.yml`; jangan memilih `Deploy from a branch`.

1. Fork repository.
2. Isi `config/supabase.js`.
3. Commit perubahan pada `main`.
4. Buka Settings → Pages.
5. Pada Build and deployment → Source, pilih **GitHub Actions**.
6. Buka Actions dan jalankan workflow **Deploy static content to Pages** atau tunggu push.
7. Pastikan job verification dan deployment sukses.
8. Buka URL Pages yang diberikan GitHub.

GitHub Pages harus HTTPS agar Service Worker dan Push Notification berfungsi. Frontend static tidak memerlukan proses build. Referensi: [GitHub Pages custom workflows](https://docs.github.com/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).
