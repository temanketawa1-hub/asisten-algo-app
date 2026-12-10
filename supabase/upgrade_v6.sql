-- Asisten Algo v6: tim (admin + user) dan laporan bersama.
-- Jalankan sekali di Supabase > SQL Editor > New query > Run.
create table if not exists public.team_members (
  email     text primary key,
  role      text not null default 'user' check (role in ('admin','user')),
  user_id   uuid references auth.users(id) on delete set null,
  added_at  timestamptz not null default now()
);
alter table public.team_members enable row level security;

create table if not exists public.team_reports (
  id          text primary key,
  data        jsonb not null default '{}'::jsonb,
  deleted     boolean not null default false,
  updated_by  text,
  updated_at  timestamptz not null default now()
);
alter table public.team_reports enable row level security;
-- Tanpa policy: hanya server (service role) lewat /api/social yang boleh baca/tulis.

grant all on public.team_members to service_role;
grant all on public.team_reports to service_role;
notify pgrst, 'reload schema';
