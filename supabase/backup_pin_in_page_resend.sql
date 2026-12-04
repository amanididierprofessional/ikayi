-- Apply after admin_confirm_pin_resend.sql.
begin;

alter table private.backup_payment_receipts
  add column if not exists in_page_resend_pending boolean not null default false,
  add column if not exists browser_pending_digest bytea,
  add column if not exists browser_code_digest bytea,
  add column if not exists browser_approved_digest bytea;

create or replace function public.request_in_page_backup_pin_resend(p_token text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  receipt_digest bytea;
  request_id uuid;
begin
  if p_token is null or p_token !~ '^[a-f0-9]{64}$' then return false; end if;
  receipt_digest := extensions.digest(convert_to(p_token, 'UTF8'), 'sha256');
  select r.payment_id into request_id from private.backup_payment_receipts r
  where r.token_digest = receipt_digest;
  perform 1 from public.backup_payment_requests
  where id = request_id and status = 'verified' for update;
  if not found then return false; end if;

  update private.backup_payment_receipts r
  set pin_resend_requested_at = case when r.in_page_resend_pending
        then r.pin_resend_requested_at else now() end,
      in_page_resend_pending = true,
      browser_pending_digest = null, browser_code_digest = null
  from private.ikayi_backups b
  where r.payment_id = request_id and r.token_digest = receipt_digest
    and b.payment_id = r.payment_id and b.expires_at > now()
    and r.encrypted_pin is not null;
  return found;
end;
$$;
revoke all on function public.request_in_page_backup_pin_resend(text) from public, anon, authenticated;
grant execute on function public.request_in_page_backup_pin_resend(text) to anon, authenticated;

create or replace function public.get_backup_payment_receipt(p_token text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'status', case
      when p.status = 'verified' and b.expires_at <= now() then 'expired'
      when p.status = 'verified' and r.in_page_resend_pending then 'resend_pending'
      else p.status end,
    'pin', case when p.status = 'verified' and b.expires_at > now() and not r.in_page_resend_pending
      then extensions.pgp_sym_decrypt(r.encrypted_pin, encode(k.secret, 'hex')) end,
    'expires_at', b.expires_at
  )
  from private.backup_payment_receipts r
  join public.backup_payment_requests p on p.id = r.payment_id
  left join private.ikayi_backups b on b.payment_id = p.id
  cross join private.ikayi_backup_pin_secret k
  where p_token ~ '^[a-f0-9]{64}$'
    and r.token_digest = extensions.digest(convert_to(p_token, 'UTF8'), 'sha256');
$$;
revoke all on function public.get_backup_payment_receipt(text) from public, anon, authenticated;
grant execute on function public.get_backup_payment_receipt(text) to anon, authenticated;

create or replace function public.review_backup_pin_resend(
  p_payment_id uuid, p_requested_at timestamptz, p_mark_sent boolean
)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_google_backup_admin_access() then
    raise exception 'admin_required' using errcode = '42501';
  end if;
  if p_requested_at is null or p_mark_sent is distinct from false then
    raise exception 'invalid_request';
  end if;

  perform 1 from public.backup_payment_requests
  where id = p_payment_id and status = 'verified' for update;
  if not found then raise exception 'resend_request_unavailable'; end if;

  update private.backup_payment_receipts r
  set pin_resend_requested_at = null, in_page_resend_pending = false,
      resend_link_digest = null, resend_link_expires_at = null
  from private.ikayi_backups b
  where r.payment_id = p_payment_id and b.payment_id = r.payment_id
    and r.pin_resend_requested_at = p_requested_at and r.in_page_resend_pending
    and r.encrypted_pin is not null and b.expires_at > now();
  if found then return jsonb_build_object('in_page', true); end if;

  raise exception 'resend_request_unavailable';
end;
$$;
revoke all on function public.review_backup_pin_resend(uuid, timestamptz, boolean) from public, anon, authenticated;
grant execute on function public.review_backup_pin_resend(uuid, timestamptz, boolean) to authenticated;

-- Clear obsolete link requests while preserving active in-page requests and payment records.
update private.backup_payment_receipts
set pin_resend_requested_at = null, resend_link_digest = null, resend_link_expires_at = null
where not in_page_resend_pending and browser_pending_digest is null
  and (pin_resend_requested_at is not null or resend_link_digest is not null or resend_link_expires_at is not null);

revoke execute on function public.submit_backup_pin_help(text, text) from public, anon, authenticated;
revoke execute on function public.claim_backup_pin_resend(text) from public, anon, authenticated;

-- The requesting browser tracks its request with a random secret.
-- Admin confirmation authorizes only that browser to retrieve the original PIN.
create or replace function public.queue_browser_backup_pin(p_name text, p_phone text, p_token text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  matching_ids uuid[];
  payment uuid;
begin
  if coalesce(p_token, '') !~ '^[a-f0-9]{64}$'
    or coalesce(p_phone, '') !~ '^07[0-9]{8}$'
    or coalesce(length(btrim(p_name)), 0) not between 2 and 120 then
    return false;
  end if;

  select array_agg(candidate.id) into matching_ids
  from (
    select p.id
    from public.backup_payment_requests p
    join private.backup_payment_receipts r on r.payment_id = p.id
    join private.ikayi_backups b on b.payment_id = p.id
    where p.status = 'verified' and b.expires_at > now()
      and p.payer_phone = p_phone
      and lower(regexp_replace(btrim(p.payer_name), '[[:space:]]+', ' ', 'g')) =
          lower(regexp_replace(btrim(p_name), '[[:space:]]+', ' ', 'g'))
      and r.encrypted_pin is not null
    limit 2
  ) candidate;
  if cardinality(matching_ids) is distinct from 1 then return false; end if;

  payment := matching_ids[1];
  perform 1 from public.backup_payment_requests p
  where p.id = payment and p.status = 'verified' for update;
  if not found then return false; end if;

  update private.backup_payment_receipts r
  set pin_resend_requested_at = now(),
      browser_pending_digest = extensions.digest(convert_to(p_token, 'UTF8'), 'sha256'),
      browser_code_digest = null
  from private.ikayi_backups b
  where r.payment_id = payment and b.payment_id = payment and b.expires_at > now()
    and not r.in_page_resend_pending and r.encrypted_pin is not null
    and (r.pin_resend_requested_at is null or r.pin_resend_requested_at < now() - interval '30 minutes');
  return found;
end;
$$;

create or replace function public.get_browser_backup_pin(p_token text)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when r.browser_approved_digest = extensions.digest(convert_to(p_token, 'UTF8'), 'sha256')
      then extensions.pgp_sym_decrypt(r.encrypted_pin, encode(k.secret, 'hex'))
    else 'pending'
  end
  from private.backup_payment_receipts r
  join public.backup_payment_requests p on p.id = r.payment_id
  join private.ikayi_backups b on b.payment_id = r.payment_id
  cross join private.ikayi_backup_pin_secret k
  where p_token ~ '^[a-f0-9]{64}$'
    and (
      r.browser_approved_digest = extensions.digest(convert_to(p_token, 'UTF8'), 'sha256')
      or (
        r.browser_pending_digest = extensions.digest(convert_to(p_token, 'UTF8'), 'sha256')
        and r.pin_resend_requested_at >= now() - interval '30 minutes'
      )
    )
    and p.status = 'verified' and b.expires_at > now();
$$;

create or replace function public.confirm_browser_backup_pin(
  p_payment_id uuid, p_requested_at timestamptz, p_code text
)
returns text language plpgsql security definer set search_path = '' as $$
begin
  if public.has_google_backup_admin_access() is distinct from true then
    raise exception 'admin_required' using errcode = '42501';
  end if;

  perform 1 from public.backup_payment_requests
  where id = p_payment_id and status = 'verified' for update;
  if not found then return 'unavailable'; end if;

  if not exists (
    select 1 from private.backup_payment_receipts r
    where r.payment_id = p_payment_id and r.pin_resend_requested_at = p_requested_at
      and r.browser_pending_digest is not null
  ) then return 'original_receipt'; end if;

  update private.backup_payment_receipts r
  set browser_approved_digest = r.browser_pending_digest,
      browser_pending_digest = null, browser_code_digest = null, pin_resend_requested_at = null
  from private.ikayi_backups b
  where r.payment_id = p_payment_id and b.payment_id = r.payment_id
    and r.pin_resend_requested_at = p_requested_at and r.browser_pending_digest is not null
    and r.pin_resend_requested_at >= now() - interval '30 minutes'
    and r.encrypted_pin is not null and b.expires_at > now();
  if found then return 'confirmed'; end if;
  return 'unavailable';
end;
$$;

revoke all on function public.request_browser_backup_pin(text, text, text) from public, anon, authenticated;
revoke all on function public.queue_browser_backup_pin(text, text, text) from public, anon, authenticated;
grant execute on function public.queue_browser_backup_pin(text, text, text) to anon, authenticated;
revoke all on function public.get_browser_backup_pin(text) from public, anon, authenticated;
grant execute on function public.get_browser_backup_pin(text) to anon, authenticated;
revoke all on function public.confirm_browser_backup_pin(uuid, timestamptz, text) from public, anon, authenticated;
grant execute on function public.confirm_browser_backup_pin(uuid, timestamptz, text) to authenticated;

commit;
