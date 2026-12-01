-- Run once in the Ikayi Yange Supabase project's SQL Editor after supabase/schema.sql.
-- This enables payment requests, admin approval, device pairing and five-digit code rate limiting.
create table if not exists public.app_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.app_admins enable row level security;
grant select on public.app_admins to authenticated;
drop policy if exists "admins_self_read" on public.app_admins;
create policy "admins_self_read" on public.app_admins for select to authenticated
  using (auth.uid() = user_id);

-- Source: supabase/cloud_backup_payments.sql
-- Ikayi Yange: manual Mobile Money payment confirmation for website cloud backup.
-- Apply this SQL in the Supabase project configured by VITE_SUPABASE_URL.
-- The Android app remains consumption-only: it can use active cloud backup but has no purchase link.

create table if not exists public.cloud_backup_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  payer_name text not null check (char_length(trim(payer_name)) between 2 and 120),
  payer_phone text not null check (char_length(trim(payer_phone)) between 9 and 24),
  plan text not null check (plan in ('monthly', 'yearly')),
  amount_rwf integer generated always as (
    case when plan = 'monthly' then 500 else 5000 end
  ) stored,
  status text not null default 'pending' check (status in ('pending', 'verified', 'rejected')),
  created_at timestamptz not null default now(),
  verified_at timestamptz,
  verified_by uuid references auth.users(id)
);

create unique index if not exists cloud_backup_one_pending_per_user
  on public.cloud_backup_payments(user_id) where status = 'pending';
create index if not exists cloud_backup_payments_created_idx
  on public.cloud_backup_payments(created_at desc);

create table if not exists public.cloud_backup_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan text not null check (plan in ('monthly', 'yearly')),
  status text not null default 'active' check (status in ('active', 'expired', 'revoked')),
  starts_at timestamptz not null default now(),
  expires_at timestamptz not null,
  updated_at timestamptz not null default now()
);

alter table public.cloud_backup_payments enable row level security;
alter table public.cloud_backup_access enable row level security;

grant select, insert, update on public.cloud_backup_payments to authenticated;
grant select, insert, update on public.cloud_backup_access to authenticated;

drop policy if exists "backup_payments_insert_own" on public.cloud_backup_payments;
create policy "backup_payments_insert_own" on public.cloud_backup_payments
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and status = 'pending'
    and verified_at is null
    and verified_by is null
  );

drop policy if exists "backup_payments_select_own_or_admin" on public.cloud_backup_payments;
create policy "backup_payments_select_own_or_admin" on public.cloud_backup_payments
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    or exists (select 1 from public.app_admins a where a.user_id = (select auth.uid()))
  );

drop policy if exists "backup_payments_update_admin" on public.cloud_backup_payments;
create policy "backup_payments_update_admin" on public.cloud_backup_payments
  for update to authenticated
  using (exists (select 1 from public.app_admins a where a.user_id = (select auth.uid())))
  with check (exists (select 1 from public.app_admins a where a.user_id = (select auth.uid())));

drop policy if exists "backup_access_select_own_or_admin" on public.cloud_backup_access;
create policy "backup_access_select_own_or_admin" on public.cloud_backup_access
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    or exists (select 1 from public.app_admins a where a.user_id = (select auth.uid()))
  );

drop policy if exists "backup_access_insert_admin" on public.cloud_backup_access;
create policy "backup_access_insert_admin" on public.cloud_backup_access
  for insert to authenticated
  with check (exists (select 1 from public.app_admins a where a.user_id = (select auth.uid())));

drop policy if exists "backup_access_update_admin" on public.cloud_backup_access;
create policy "backup_access_update_admin" on public.cloud_backup_access
  for update to authenticated
  using (exists (select 1 from public.app_admins a where a.user_id = (select auth.uid())))
  with check (exists (select 1 from public.app_admins a where a.user_id = (select auth.uid())));

-- Atomic admin action: verify or reject a payment, and activate the matching backup plan.
create or replace function public.review_cloud_backup_payment(
  p_payment_id uuid,
  p_approve boolean
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_payment public.cloud_backup_payments%rowtype;
  v_now timestamptz := now();
  v_expires timestamptz;
begin
  if not exists (
    select 1 from public.app_admins a
    where a.user_id = (select auth.uid())
  ) then
    raise exception 'Not authorized to review cloud backup payments';
  end if;

  select * into v_payment
  from public.cloud_backup_payments
  where id = p_payment_id
  for update;

  if not found or v_payment.status <> 'pending' then
    raise exception 'Payment request is no longer pending';
  end if;

  if p_approve then
    v_expires := case
      when v_payment.plan = 'yearly' then v_now + interval '1 year'
      else v_now + interval '1 month'
    end;

    insert into public.cloud_backup_access (
      user_id, plan, status, starts_at, expires_at, updated_at
    ) values (
      v_payment.user_id, v_payment.plan, 'active', v_now, v_expires, v_now
    )
    on conflict (user_id) do update set
      plan = excluded.plan,
      status = 'active',
      starts_at = excluded.starts_at,
      expires_at = excluded.expires_at,
      updated_at = excluded.updated_at;

    update public.cloud_backup_payments
    set status = 'verified', verified_at = v_now, verified_by = (select auth.uid())
    where id = p_payment_id;
  else
    update public.cloud_backup_payments
    set status = 'rejected', verified_at = v_now, verified_by = (select auth.uid())
    where id = p_payment_id;
  end if;
end;
$$;

revoke all on function public.review_cloud_backup_payment(uuid, boolean) from public;
grant execute on function public.review_cloud_backup_payment(uuid, boolean) to authenticated;


-- Source: supabase/device_pairing.sql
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


-- Source: supabase/device_pairing_rate_limit.sql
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
