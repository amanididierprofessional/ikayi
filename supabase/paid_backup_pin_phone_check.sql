-- Apply after android_paid_backup_pin.sql, then redeploy device-pairing.
begin;

create table if not exists private.paid_backup_phone_guard (
  phone text primary key,
  failed_attempts integer not null default 0,
  blocked_at timestamptz,
  updated_at timestamptz not null default now()
);
revoke all on private.paid_backup_phone_guard from public, anon, authenticated;

drop function if exists public.resolve_paid_backup_pin(text, text);

create or replace function public.resolve_paid_backup_pin(p_pin text, p_phone text, p_source_digest text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  backup record;
  normalized_phone text := regexp_replace(trim(coalesce(p_phone, '')), '[ ()-]', '', 'g');
  attempts integer;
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

  if normalized_phone !~ '^(07|[+]2507)[0-9]{8}$' then
    return jsonb_build_object('error', 'invalid_or_expired_code');
  end if;
  normalized_phone := '07' || right(normalized_phone, 8);

  if exists (
    select 1 from private.paid_backup_phone_guard g
    where g.phone = normalized_phone and g.blocked_at is not null
  ) then
    return jsonb_build_object('error', 'phone_blocked');
  end if;

  select b.id, b.expires_at, p.plan into backup
  from private.ikayi_backups b
  join public.backup_payment_requests p on p.id = b.payment_id
  cross join private.ikayi_backup_pin_secret k
  where b.pin_digest = extensions.hmac(convert_to(p_pin, 'UTF8'), k.secret, 'sha256')
    and b.expires_at > now() and p.status = 'verified' and p.payer_phone = normalized_phone;
  if not found then
    insert into private.paid_backup_phone_guard as g (phone, failed_attempts)
    values (normalized_phone, 1)
    on conflict on constraint paid_backup_phone_guard_pkey do update
    set failed_attempts = g.failed_attempts + 1,
        blocked_at = case when g.failed_attempts + 1 >= 5 then now() end,
        updated_at = now()
    returning failed_attempts into attempts;
    return jsonb_build_object('error', case when attempts >= 5
      then 'phone_blocked' else 'invalid_or_expired_code' end);
  end if;

  update private.paid_backup_phone_guard g
  set failed_attempts = 0, updated_at = now()
  where g.phone = normalized_phone;

  email_address := 'ledger-' || backup.id::text || '@backup.ikayi.invalid';
  select u.id into existing_user from auth.users u
  where u.email = email_address and u.raw_app_meta_data ->> 'ikayi_backup_id' = backup.id::text;

  return jsonb_build_object('backup_id', backup.id, 'email', email_address,
    'user_id', existing_user, 'plan', backup.plan, 'expires_at', backup.expires_at);
end;
$$;
revoke all on function public.resolve_paid_backup_pin(text, text, text) from public, anon, authenticated;
grant execute on function public.resolve_paid_backup_pin(text, text, text) to service_role;

-- From an authenticated admin session:
-- supabase.rpc('unblock_paid_backup_phone', { p_phone: '07XXXXXXXX' })
create or replace function public.unblock_paid_backup_phone(p_phone text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  normalized_phone text := regexp_replace(trim(coalesce(p_phone, '')), '[ ()-]', '', 'g');
begin
  if public.has_google_backup_admin_access() is distinct from true then
    raise exception 'admin_required' using errcode = '42501';
  end if;
  if normalized_phone !~ '^(07|[+]2507)[0-9]{8}$' then return; end if;
  normalized_phone := '07' || right(normalized_phone, 8);

  perform pg_catalog.pg_advisory_xact_lock(41131);
  delete from private.paid_backup_phone_guard g where g.phone = normalized_phone;
end;
$$;
revoke all on function public.unblock_paid_backup_phone(text) from public, anon, authenticated;
grant execute on function public.unblock_paid_backup_phone(text) to authenticated;

create or replace function public.list_blocked_paid_backup_phones()
returns table (phone text, blocked_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.has_google_backup_admin_access() is distinct from true then
    raise exception 'admin_required' using errcode = '42501';
  end if;
  return query
    select g.phone, g.blocked_at from private.paid_backup_phone_guard g
    where g.blocked_at is not null
    order by g.blocked_at desc, g.phone;
end;
$$;
revoke all on function public.list_blocked_paid_backup_phones() from public, anon, authenticated;
grant execute on function public.list_blocked_paid_backup_phones() to authenticated;

commit;
