-- ===== V5: dashboard monitoring (jalankan SEKALI di Supabase > SQL Editor) =====
-- Aman dijalankan ulang.

-- 1) Kolom tambahan di sambungan
alter table public.social_connections add column if not exists last_synced_at timestamptz;
alter table public.social_connections add column if not exists last_error text;
alter table public.social_connections add column if not exists avatar_url text;

-- 2) Riwayat statistik harian per sambungan
create table if not exists public.social_stats (
  conn_id uuid not null references public.social_connections(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  followers bigint,
  metrics jsonb not null default '{}'::jsonb,
  updated_at timestamptz default now(),
  primary key (conn_id, day)
);

-- 3) Postingan + angkanya
create table if not exists public.social_posts (
  conn_id uuid not null references public.social_connections(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  ext_id text not null,
  posted_at timestamptz,
  kind text, caption text, permalink text, thumb text,
  metrics jsonb not null default '{}'::jsonb,
  updated_at timestamptz default now(),
  primary key (conn_id, ext_id)
);
create index if not exists social_posts_owner_time on public.social_posts (owner_id, posted_at desc);

-- Semua tabel di atas HANYA untuk server (service-role). Browser lewat /api/social.
alter table public.social_stats enable row level security;
alter table public.social_posts enable row level security;
revoke all on public.social_stats, public.social_posts from anon, authenticated;
grant all on public.social_stats, public.social_posts to service_role;

-- 4) Pemicu tiap 5 menit: server menarik statistik sambungan yang sudah > 1 jam
create extension if not exists pg_net;
create extension if not exists pg_cron;
select cron.unschedule(jobid) from cron.job where jobname = 'algo-hub-pump';
select cron.schedule('algo-hub-pump', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://algo-creative-hub.vercel.app/api/social',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := '{"action": "pump"}'::jsonb,
    timeout_milliseconds := 60000
  );
$$);
