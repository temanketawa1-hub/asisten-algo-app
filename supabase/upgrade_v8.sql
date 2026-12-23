-- Asisten Algo v8: log notifikasi Telegram (supaya notif yang sama tidak terkirim dua kali).
-- Jalankan sekali di Supabase > SQL Editor > New query > Run. Aman dijalankan ulang.
create table if not exists public.alert_log (
  key      text primary key,
  sent_at  timestamptz not null default now()
);
alter table public.alert_log enable row level security;
revoke all on public.alert_log from anon, authenticated;
grant all on public.alert_log to service_role;
notify pgrst, 'reload schema';
