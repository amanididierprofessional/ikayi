-- One-time pairing codes used to link an already verified Cloud Backup account to a phone.
-- Apply only to the Ikayi Supabase project configured by VITE_SUPABASE_URL.
create table if not exists public.device_pairing_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  code_hash text not null unique,
  expires_at timestamptz not null,
  redeemed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists device_pairing_codes_user_created_idx
  on public.device_pairing_codes(user_id, created_at desc);

alter table public.device_pairing_codes enable row level security;
revoke all on public.device_pairing_codes from anon, authenticated;

-- Only the Edge Function service role can read or mutate pairing records.
