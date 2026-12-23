-- Asisten Algo v9: langganan notifikasi pop-up di HP / laptop (Web Push).
-- Jalankan sekali di Supabase > SQL Editor > New query > Run. Aman dijalankan ulang.
create table if not exists public.push_subscriptions (
  endpoint   text primary key,
  user_id    uuid,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now()
);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
grant all on public.push_subscriptions to service_role;
notify pgrst, 'reload schema';
