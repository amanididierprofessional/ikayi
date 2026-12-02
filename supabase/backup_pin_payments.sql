-- Apply after the base Ikayi schema. No changes to existing account-based backups.
begin;

create extension if not exists pgcrypto with schema extensions;

create table public.backup_payment_requests (
  id uuid primary key default gen_random_uuid(),
  payer_name text not null,
  payer_phone text not null,
  contact_phone text not null,
  transaction_reference text not null,
  plan text not null check (plan in ('monthly', 'yearly')),
  amount_rwf integer generated always as (case when plan = 'monthly' then 500 else 5000 end) stored,
  status text not null default 'pending' check (status in ('pending', 'verified', 'rejected')),
  created_at timestamptz not null default now(),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz
);

create unique index backup_payment_verified_reference
  on public.backup_payment_requests (transaction_reference) where status = 'verified';
create index backup_payment_queue on public.backup_payment_requests (status, created_at);
alter table public.backup_payment_requests enable row level security;
revoke all on public.backup_payment_requests from public, anon, authenticated;
grant select on public.backup_payment_requests to authenticated;
-- app_metadata and amr come from the signed Auth token. Membership is checked live.
create function public.has_google_backup_admin_access()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select auth.jwt()) -> 'app_metadata' ->> 'provider' = 'google', false)
    and coalesce((select auth.jwt()) -> 'amr' @> '[{"method":"oauth"}]'::jsonb, false)
    and exists (select 1 from public.app_admins where user_id = (select auth.uid()));
$$;
revoke all on function public.has_google_backup_admin_access() from public, anon, authenticated;
grant execute on function public.has_google_backup_admin_access() to authenticated;

create policy backup_payment_admin_read on public.backup_payment_requests for select to authenticated
  using ((select public.has_google_backup_admin_access()));

create schema if not exists private;
create table private.ikayi_backup_pin_secret (
  singleton boolean primary key default true check (singleton),
  secret bytea not null default extensions.gen_random_bytes(32)
);
insert into private.ikayi_backup_pin_secret default values;

create table private.ikayi_backups (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null unique references public.backup_payment_requests(id),
  pin_digest bytea not null,
  expires_at timestamptz not null
);
create index ikayi_backup_pin_lookup on private.ikayi_backups (pin_digest, expires_at);
revoke all on private.ikayi_backups, private.ikayi_backup_pin_secret from public, anon, authenticated;

create function public.submit_backup_payment(
  p_payer_name text, p_payer_phone text, p_contact_phone text, p_reference text, p_plan text
) returns void language plpgsql security definer set search_path = '' as $$
declare
  name text := trim(coalesce(p_payer_name, ''));
  payer text := regexp_replace(trim(coalesce(p_payer_phone, '')), '[ ()-]', '', 'g');
  contact text := regexp_replace(trim(coalesce(p_contact_phone, '')), '[ ()-]', '', 'g');
  reference text := upper(trim(coalesce(p_reference, '')));
begin
  if length(name) not between 2 and 120
     or payer !~ '^(07|[+]2507)[0-9]{8}$' or contact !~ '^(07|[+]2507)[0-9]{8}$'
     or reference !~ '^[A-Z0-9-]{4,64}$'
     or coalesce(p_plan, '') not in ('monthly', 'yearly') then
    raise exception 'invalid_payment_details';
  end if;
  payer := '07' || right(payer, 8);
  contact := '07' || right(contact, 8);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(contact, 41129));
  if exists (select 1 from public.backup_payment_requests
    where transaction_reference = reference and payer_phone = payer and contact_phone = contact
      and payer_name = name and plan = p_plan and status = 'pending') then
    return;
  end if;
  if (select count(*) from public.backup_payment_requests
      where contact_phone = contact and created_at >= now() - interval '1 hour') >= 5 then
    raise exception 'too_many_requests';
  end if;
  insert into public.backup_payment_requests (payer_name, payer_phone, contact_phone, transaction_reference, plan)
    values (name, payer, contact, reference, p_plan);
end;
$$;
revoke all on function public.submit_backup_payment(text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.submit_backup_payment(text,text,text,text,text) to anon, authenticated;

create function public.review_backup_payment(p_payment_id uuid, p_approve boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  reviewer uuid := auth.uid();
  payment public.backup_payment_requests%rowtype;
  expires timestamptz;
  random_bytes bytea;
  draw integer;
  pin text;
  digest bytea;
  pepper bytea;
begin
  if not public.has_google_backup_admin_access() then
    raise exception 'admin_required';
  end if;
  if p_approve is null then raise exception 'review_decision_required'; end if;
  select * into payment from public.backup_payment_requests where id = p_payment_id for update;
  if not found or payment.status <> 'pending' then raise exception 'payment_already_reviewed'; end if;

  update public.backup_payment_requests
    set status = case when p_approve then 'verified' else 'rejected' end, reviewed_by = reviewer, reviewed_at = now()
    where id = payment.id;

  if not p_approve then return null; end if;

  -- Serialize PIN issuance so two approved requests cannot share an active PIN.
  perform pg_catalog.pg_advisory_xact_lock(41130);
  select secret into strict pepper from private.ikayi_backup_pin_secret;
  expires := ((now() at time zone 'Africa/Kigali') +
    case when payment.plan = 'yearly' then interval '1 year' else interval '1 month' end)
    at time zone 'Africa/Kigali';
  for attempt in 1..100 loop
    random_bytes := extensions.gen_random_bytes(3);
    draw := get_byte(random_bytes, 0) * 65536 + get_byte(random_bytes, 1) * 256 + get_byte(random_bytes, 2);
    if draw >= 16700000 then continue; end if;
    pin := lpad((draw % 100000)::text, 5, '0');
    digest := extensions.hmac(convert_to(pin, 'UTF8'), pepper, 'sha256');
    if not exists (select 1 from private.ikayi_backups where pin_digest = digest and expires_at > now()) then
      insert into private.ikayi_backups (payment_id, pin_digest, expires_at)
        values (payment.id, digest, expires);
      return jsonb_build_object('pin', pin, 'expires_at', expires, 'contact_phone', payment.contact_phone);
    end if;
  end loop;
  raise exception 'pin_generation_unavailable';
end;
$$;
revoke all on function public.review_backup_payment(uuid, boolean) from public, anon, authenticated;
grant execute on function public.review_backup_payment(uuid, boolean) to authenticated;

commit;
