-- Additional rate limiting for short numeric device-pairing codes.
-- Apply this migration in the Ikayi Yange Supabase project before deploying device-pairing.
create table if not exists public.device_pairing_attempts (
  id uuid primary key default gen_random_uuid(),
  ip_hash text not null,
  attempted_at timestamptz not null default now()
);

create index if not exists device_pairing_attempts_ip_time_idx
  on public.device_pairing_attempts(ip_hash, attempted_at desc);

alter table public.device_pairing_attempts enable row level security;
revoke all on public.device_pairing_attempts from anon, authenticated;

-- The Edge Function uses the service role to enforce a limit of eight attempts
-- per hashed source address in a rolling 15-minute window.
