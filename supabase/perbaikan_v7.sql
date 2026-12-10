-- ===== Perbaikan: database lama punya tabel social_connections versi lama (tanpa owner_id). =====
-- Tabel lama TIDAK dihapus, cuma dipindah ke schema "arsip". Aman dijalankan berkali-kali.
create schema if not exists arsip;
do $$
declare t text;
begin
  foreach t in array array['social_posts','social_stats','social_connections'] loop
    if exists (select 1 from information_schema.tables where table_schema='public' and table_name=t)
       and not exists (select 1 from information_schema.columns where table_schema='public' and table_name=t and column_name='owner_id') then
      if exists (select 1 from information_schema.tables where table_schema='arsip' and table_name=t) then
        execute format('alter table arsip.%I rename to %I', t, t || '_' || to_char(now(),'YYYYMMDDHH24MISS'));
      end if;
      execute format('alter table public.%I set schema arsip', t);
    end if;
  end loop;
end $$;

create table if not exists public.social_connections (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  platform text not null,
  ext_id text not null,
  username text, name text,
  access_token text not null,
  token_expires_at timestamptz,
  token_refreshed_at timestamptz default now(),
  created_at timestamptz default now(),
  unique (owner_id, platform, ext_id)
);
alter table public.social_connections add column if not exists last_synced_at timestamptz;
alter table public.social_connections add column if not exists last_error text;
alter table public.social_connections add column if not exists avatar_url text;
alter table public.social_connections add column if not exists refresh_token text;
alter table public.social_connections add column if not exists refresh_expires_at timestamptz;
alter table public.social_connections enable row level security;
revoke all on public.social_connections from anon, authenticated;
grant all on public.social_connections to service_role;

create table if not exists public.social_stats (
  conn_id uuid not null references public.social_connections(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  followers bigint,
  metrics jsonb not null default '{}'::jsonb,
  updated_at timestamptz default now(),
  primary key (conn_id, day)
);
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
alter table public.social_stats enable row level security;
alter table public.social_posts enable row level security;
revoke all on public.social_stats, public.social_posts from anon, authenticated;
grant all on public.social_stats, public.social_posts to service_role;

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
notify pgrst, 'reload schema';
