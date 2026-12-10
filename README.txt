ASISTEN ALGO v1 (pengganti tampilan ALGO Creative Hub v5)

APA YANG BERUBAH
- index.html sekarang aplikasi "Asisten Algo": banner ALGO Asisten Report D7, tema teal-emas,
  tiga tab: Laporan, Ruang Akun, Atur. Tampilan Hub lama masih ada di hub-lama.html.
- Laporan: sama seperti APK Rekap (tempel link, baca screenshot offline, Ubah format laporan,
  Salin teks). Tombol "Meta" di baris Instagram/Facebook/Threads membuka daftar postingan dari
  Meta; pilih satu, angka dan link-nya terisi sendiri. Link IG/Threads yang cocok juga terisi otomatis.
- Ruang Akun: semua akun yang dikelola (followers, naik/turun 7 hari, views 28 hari dari Meta,
  views dari laporan, postingan terbaik, catatan per akun).
- Atur: status masuk, sambung/putus Instagram, Facebook Page, Threads, pilih nama akun laporan
  untuk tiap sambungan, tarik angka sekarang, pengaturan baca screenshot, keluar.
- Data laporan disimpan di tabel hub_state yang sudah ada (kolom data.rekap), jadi sinkron
  antar HP lewat Realtime. Tidak perlu SQL baru, tidak perlu env var baru.
- Baru: banner.jpg, ocr.js, folder t/ (pembaca screenshot offline, sekitar 11 MB).
- Coba tampilan tanpa login: buka /?demo=1 (angka contoh, tidak tersimpan).

CARA PASANG
1. Ganti isi project Vercel dengan isi folder ini (semua file dan folder), lalu Redeploy.
2. Buka aplikasinya, masuk pakai email yang sama seperti sebelumnya.
3. Kalau masih muncul tampilan lama: tutup semua tab aplikasi lalu buka lagi (service worker baru
   "asisten-algo-v1" menggantikan yang lama).

--- catatan Hub v5 ---

ALGO CREATIVE HUB v5: DASHBOARD MONITORING (IG / FACEBOOK PAGE / THREADS)

BARU DI v5
- Aplikasi jadi dashboard monitoring saja: Ringkasan, Akun, Postingan, Pengaturan.
  Studio, Kalender, Aset, Portfolio dan fitur posting dihapus.
- Server menarik angka sendiri tiap jam (Supabase pg_cron memanggil /api/social tiap 5 menit,
  tiap sambungan ditarik kalau sudah lebih dari 55 menit). Tidak perlu buka aplikasi.
- Yang ditarik: followers, views/reach/interaksi 28 hari, harian, dan statistik per postingan.
- Ringkasan memberi peringatan: gagal tarik, token mau habis, followers turun, lama tidak posting.
- SQL baru: supabase/upgrade_v5.sql (jalankan sekali di Supabase SQL Editor).
- Izin Meta tambahan: instagram_business_manage_insights (Instagram), read_insights (Facebook Page),
  threads_manage_insights (Threads). Sambungkan ulang akun setelah izin ditambah.
- TikTok dan X menyusul.

--- catatan v4 ---

BARU DI v4
- api/social.js: sambung akun lewat login resmi Meta, tarik followers otomatis
  (Instagram API with Instagram Login, Facebook Pages, Threads API).
  Token platform disimpan di tabel social_connections, hanya bisa dibaca server (service-role).
- Pengaturan > Integrasi platform: tombol + Instagram / + Facebook Page / + Threads,
  pasangkan tiap sambungan ke akun hub, tombol "Tarik angka sekarang". Tarik otomatis
  tiap aplikasi dibuka (paling sering 6 jam sekali).
- Env var baru (Vercel): SUPABASE_SERVICE_ROLE_KEY, APP_BASE_URL, META_APP_ID, META_APP_SECRET,
  INSTAGRAM_CONFIG_ID (Unified login), META_CONFIG_ID (Facebook Page), THREADS_APP_ID, THREADS_APP_SECRET.
  App Meta baru wajib Unified login: app harus dimiliki portofolio bisnis.
- Alamat callback untuk SEMUA platform di Meta Developer App:
  https://algo-creative-hub.vercel.app/api/social
- SQL baru di supabase/schema.sql: tabel social_connections.

--- catatan v3 ---

APA YANG BERUBAH DARI v2-foundation
- index.html diganti versi dengan data asli: 6 akun (5 Jaringan Semut + Sudut Pandangku),
  17 konten lengkap caption per platform, 20 aset, kalender momen, catat angka followers.
- Data sekarang tersimpan di Supabase (tabel hub_state), bukan cuma localStorage.
  Login pakai link email, tiap pengguna hanya bisa melihat datanya sendiri (RLS).
  Perubahan di satu perangkat langsung muncul di perangkat lain (Realtime).
- api/config.js (baru): memberi browser SUPABASE_URL + anon/publishable key dari env var Vercel.
  Kalau yang diisi ternyata service-role/secret key, endpoint ini menolak mengirimnya.
- api/health.js: sekarang juga mengecek SUPABASE_ANON_KEY.
- supabase/schema.sql: skema v2 tetap utuh (fondasi OAuth nanti) + bagian 2 tabel hub_state.
- sw.js v3: ambil versi terbaru dari jaringan dulu (cache hanya saat offline), tidak pernah
  meng-cache /api/* dan data Supabase. Versi v2 lama menyajikan file dari cache duluan,
  jadi update bisa tidak kelihatan.
- vendor/supabase-2.119.2.js: library Supabase disimpan sendiri, tidak bergantung CDN.
- Tetap belum ada OAuth/sinkron otomatis dari TikTok, Instagram, dll. Angka followers diisi
  manual lewat tombol "Catat angka".

STRUKTUR
- index.html               aplikasi (PWA)
- sw.js, manifest.webmanifest, icon.svg   PWA
- vendor/supabase-2.119.2.js              library Supabase
- api/config.js            konfigurasi publik untuk browser
- api/health.js            cek konfigurasi
- supabase/schema.sql      skema database
- .env.example             daftar env var

LANGKAH (sekitar 10 menit)
1. Supabase > New project. Region: Southeast Asia (Singapore). Simpan database password.
2. Supabase > SQL Editor > New query > tempel seluruh supabase/schema.sql > Run.
   Harus muncul "Success". Kalau schema v2 sudah pernah dijalankan, jalankan lagi saja, aman.
3. Supabase > Authentication > URL Configuration:
   Site URL       = https://algo-creative-hub.vercel.app
   Redirect URLs  = https://algo-creative-hub.vercel.app/**
4. Supabase > Project Settings > API Keys (atau tombol Connect): salin
   - Project URL (https://xxxx.supabase.co)
   - Publishable key (sb_publishable_...) ATAU anon public key (eyJ...)
   JANGAN salin secret / service_role ke SUPABASE_ANON_KEY.
5. Vercel > Project > Settings > Environment Variables (Production, Preview, Development):
   SUPABASE_URL       = Project URL
   SUPABASE_ANON_KEY  = publishable/anon key
6. Ganti isi project Vercel dengan isi folder ini (index.html tetap di root), lalu Redeploy.
7. Buka https://algo-creative-hub.vercel.app/api/health
   Harus "backend": "environment_configured".
8. Buka aplikasinya. Muncul halaman masuk. Isi email > Kirim link masuk > buka email itu
   DI BROWSER YANG SAMA > ketuk link. Data awal otomatis tersimpan ke Supabase
   (cek Supabase > Table Editor > hub_state: ada 1 baris).
9. Setelah kamu berhasil masuk: Authentication > Sign In / Providers >
   matikan "Allow new users to sign up", supaya orang lain tidak bisa ikut daftar.

KALAU MASIH MUNCUL VERSI LAMA (tulisan DEMO)
- HP masih memakai cache service worker v2. Tutup semua tab aplikasi lalu buka lagi,
  atau tarik untuk refresh 2 kali. sw.js v3 akan menggantikan yang lama.

KALAU ADA MASALAH
- Pill di kanan atas tulisannya "Hanya di browser ini": env var belum terbaca. Cek /api/health, lalu Redeploy.
- Link email membuka halaman error/localhost: Site URL & Redirect URLs (langkah 3) belum benar.
- Email tidak datang: cek spam. Email bawaan Supabase dibatasi beberapa per jam.
- "Gagal memuat data ... hub_state": schema.sql (langkah 2) belum dijalankan.

KEAMANAN
- Publishable/anon key memang boleh ada di browser; yang menjaga data adalah RLS di schema.sql.
- Service-role key, OAuth client secret, dan token sosial media hanya untuk server. Jangan taruh di index.html atau repo publik.

Deploy otomatis lewat Vercel (Connect Git) sejak 2026-12-11.
