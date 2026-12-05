-- Apply after backup_pin_payments.sql and the core ledger schema.
begin;

create table if not exists public.cloud_backup_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan text not null check (plan in ('monthly', 'yearly')),
  status text not null default 'active' check (status in ('active', 'expired', 'revoked')),
  starts_at timestamptz not null default now(),
  expires_at timestamptz not null,
  updated_at timestamptz not null default now()
);
alter table public.cloud_backup_access enable row level security;
grant select on public.cloud_backup_access to authenticated;
grant select, insert, update on public.cloud_backup_access to service_role;

drop policy if exists paid_backup_read_own on public.cloud_backup_access;
create policy paid_backup_read_own on public.cloud_backup_access for select to authenticated
  using ((select auth.uid()) = user_id);

create table if not exists private.paid_backup_pin_attempts (
  attempted_at timestamptz not null default now(),
  source_digest text not null
);
create index if not exists paid_backup_attempt_time
  on private.paid_backup_pin_attempts (attempted_at);
create index if not exists paid_backup_attempt_source_time
  on private.paid_backup_pin_attempts (source_digest, attempted_at);
revoke all on private.paid_backup_pin_attempts from public, anon, authenticated;

create or replace function public.resolve_paid_backup_pin(p_pin text, p_source_digest text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  backup record;
  email_address text;
  existing_user uuid;
  cutoff timestamptz := now() - interval '15 minutes';
begin
  if p_pin is null or p_pin !~ '^[0-9]{5}$'
    or p_source_digest is null or p_source_digest !~ '^[a-f0-9]{64}$' then
    return jsonb_build_object('error', 'invalid_or_expired_code');
  end if;

  -- Serialize admission to enforce the same limits across concurrent edge instances.
  perform pg_catalog.pg_advisory_xact_lock(41131);
  delete from private.paid_backup_pin_attempts where attempted_at < cutoff;
  if (select count(*) from private.paid_backup_pin_attempts where source_digest = p_source_digest) >= 6
     or (select count(*) from private.paid_backup_pin_attempts) >= 60 then
    return jsonb_build_object('error', 'too_many_attempts');
  end if;
  insert into private.paid_backup_pin_attempts(source_digest) values (p_source_digest);

  select b.id, b.expires_at, p.plan into backup
  from private.ikayi_backups b
  join public.backup_payment_requests p on p.id = b.payment_id
  cross join private.ikayi_backup_pin_secret k
  where b.pin_digest = extensions.hmac(convert_to(p_pin, 'UTF8'), k.secret, 'sha256')
    and b.expires_at > now() and p.status = 'verified';
  if not found then return jsonb_build_object('error', 'invalid_or_expired_code'); end if;

  email_address := 'ledger-' || backup.id::text || '@backup.ikayi.invalid';
  select u.id into existing_user from auth.users u
  where u.email = email_address and u.raw_app_meta_data ->> 'ikayi_backup_id' = backup.id::text;

  return jsonb_build_object('backup_id', backup.id, 'email', email_address,
    'user_id', existing_user, 'plan', backup.plan, 'expires_at', backup.expires_at);
end;
$$;
revoke all on function public.resolve_paid_backup_pin(text, text) from public, anon, authenticated;
grant execute on function public.resolve_paid_backup_pin(text, text) to service_role;

create or replace function public.paid_backup_session_active()
returns boolean language sql stable security definer set search_path = '' as $$
  select case when (select auth.jwt()) -> 'app_metadata' ->> 'ikayi_backup_id' is null then true
    else exists (
      select 1 from private.ikayi_backups b
      join public.backup_payment_requests p on p.id = b.payment_id
      where b.id::text = (select auth.jwt()) -> 'app_metadata' ->> 'ikayi_backup_id'
        and b.expires_at > now() and p.status = 'verified'
    )
  end;
$$;
revoke all on function public.paid_backup_session_active() from public, anon, authenticated;
grant execute on function public.paid_backup_session_active() to authenticated;

drop policy if exists paid_backup_active on public.parties;
create policy paid_backup_active on public.parties as restrictive for all to authenticated
  using ((select public.paid_backup_session_active())) with check ((select public.paid_backup_session_active()));
drop policy if exists paid_backup_active on public.debts;
create policy paid_backup_active on public.debts as restrictive for all to authenticated
  using ((select public.paid_backup_session_active())) with check ((select public.paid_backup_session_active()));
drop policy if exists paid_backup_active on public.payments;
create policy paid_backup_active on public.payments as restrictive for all to authenticated
  using ((select public.paid_backup_session_active())) with check ((select public.paid_backup_session_active()));
drop policy if exists paid_backup_active on public.cloud_backup_access;
create policy paid_backup_active on public.cloud_backup_access as restrictive for select to authenticated
  using ((select public.paid_backup_session_active()));

commit;
