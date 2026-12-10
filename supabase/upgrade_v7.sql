-- ===== V7: sambungan TikTok, X, YouTube (jalankan SEKALI di Supabase > SQL Editor). Aman dijalankan ulang. =====
-- Platform ini memakai token pendek + refresh token, jadi butuh 2 kolom baru. Hanya dibaca server (service-role).
alter table public.social_connections add column if not exists refresh_token text;
alter table public.social_connections add column if not exists refresh_expires_at timestamptz;
grant all on public.social_connections to service_role;
notify pgrst, 'reload schema';
