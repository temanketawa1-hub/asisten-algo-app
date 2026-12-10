-- ALGO CREATIVE HUB: initial multi-account data model
-- Run in Supabase SQL Editor. OAuth tokens must only be written/read by trusted server code.

create extension if not exists pgcrypto;

create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null default 'ALGO CREATIVE HUB',
  timezone text not null default 'Asia/Jakarta',
  created_at timestamptz not null default now(),
  unique(owner_id)
);

create table if not exists public.social_accounts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  platform text not null check (platform in ('Instagram','TikTok','Facebook','YouTube','X','LinkedIn')),
  display_name text not null,
  handle text,
  external_account_id text,
  category text,
  connection_status text not null default 'disconnected'
    check (connection_status in ('disconnected','pending','connected','expired','error')),
  last_synced_at timestamptz,
  last_sync_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists social_accounts_workspace_idx on public.social_accounts(workspace_id);
create index if not exists social_accounts_platform_idx on public.social_accounts(platform);

create table if not exists public.social_connections (
  id uuid primary key default gen_random_uuid(),
  social_account_id uuid not null unique references public.social_accounts(id) on delete cascade,
  provider_subject text,
  access_token_ciphertext text not null,
  refresh_token_ciphertext text,
  scopes text[] not null default '{}',
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.metric_snapshots (
  id bigint generated always as identity primary key,
  social_account_id uuid not null references public.social_accounts(id) on delete cascade,
  captured_at timestamptz not null default now(),
  followers bigint,
  following bigint,
  posts_count bigint,
  views bigint,
  reach bigint,
  impressions bigint,
  engagement_rate numeric(8,4),
  raw_metrics jsonb not null default '{}'::jsonb
);

create index if not exists metric_snapshots_account_time_idx
  on public.metric_snapshots(social_account_id, captured_at desc);

create table if not exists public.sync_jobs (
  id uuid primary key default gen_random_uuid(),
  social_account_id uuid not null references public.social_accounts(id) on delete cascade,
  status text not null default 'queued' check (status in ('queued','running','succeeded','failed')),
  requested_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  error_message text,
  attempts integer not null default 0
);

create index if not exists sync_jobs_status_requested_idx on public.sync_jobs(status, requested_at);

alter table public.workspaces enable row level security;
alter table public.social_accounts enable row level security;
alter table public.social_connections enable row level security;
alter table public.metric_snapshots enable row level security;
alter table public.sync_jobs enable row level security;

-- A signed-in user can access only their own workspace and its non-secret records.
drop policy if exists "workspace owner access" on public.workspaces;
create policy "workspace owner access" on public.workspaces
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "account workspace owner access" on public.social_accounts;
create policy "account workspace owner access" on public.social_accounts
  for all using (exists (select 1 from public.workspaces w where w.id = workspace_id and w.owner_id = auth.uid()))
  with check (exists (select 1 from public.workspaces w where w.id = workspace_id and w.owner_id = auth.uid()));

drop policy if exists "metrics workspace owner read" on public.metric_snapshots;
create policy "metrics workspace owner read" on public.metric_snapshots
  for select using (exists (
    select 1 from public.social_accounts a join public.workspaces w on w.id = a.workspace_id
    where a.id = social_account_id and w.owner_id = auth.uid()
  ));

-- OAuth tokens and sync queue are server-only. No client policies are created for these tables.
revoke all on public.social_connections from anon, authenticated;
revoke all on public.sync_jobs from anon, authenticated;
revoke all on public.metric_snapshots from anon, authenticated;
grant select on public.metric_snapshots to authenticated;


-- =====================================================================
-- BAGIAN 2 (DIPAKAI APLIKASI SEKARANG): penyimpanan data hub per pengguna
-- Tabel-tabel di atas adalah fondasi untuk OAuth/sinkron metrik nanti.
-- Aplikasi saat ini menyimpan semua datanya (akun, konten, jadwal, aset,
-- portfolio, catatan angka) di satu baris hub_state milik pengguna yang login.
-- =====================================================================
create table if not exists public.hub_state (
  owner_id   uuid primary key references auth.users (id) on delete cascade default auth.uid(),
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.hub_state enable row level security;

drop policy if exists "hub_state_select_own" on public.hub_state;
drop policy if exists "hub_state_insert_own" on public.hub_state;
drop policy if exists "hub_state_update_own" on public.hub_state;
drop policy if exists "hub_state_delete_own" on public.hub_state;

create policy "hub_state_select_own" on public.hub_state
  for select to authenticated using ((select auth.uid()) = owner_id);
create policy "hub_state_insert_own" on public.hub_state
  for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "hub_state_update_own" on public.hub_state
  for update to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy "hub_state_delete_own" on public.hub_state
  for delete to authenticated using ((select auth.uid()) = owner_id);

-- Sinkron langsung antar perangkat (Realtime)
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'hub_state'
  ) then
    alter publication supabase_realtime add table public.hub_state;
  end if;
end $$;

-- ===== V4: sambungan medsos (token platform, HANYA dibaca server pakai service-role) =====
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
alter table public.social_connections enable row level security;
revoke all on public.social_connections from anon, authenticated;
grant all on public.social_connections to service_role;

grant select, insert, update, delete on public.hub_state to authenticated;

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
