-- Apply after admin_confirm_pin_resend.sql.
begin;

alter table private.backup_payment_receipts
  add column if not exists in_page_resend_pending boolean not null default false;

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
      in_page_resend_pending = true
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
declare
  link_token text;
  link_expiry timestamptz;
  payer text;
begin
  if not public.has_google_backup_admin_access() then
    raise exception 'admin_required' using errcode = '42501';
  end if;
  if p_requested_at is null or p_mark_sent is null then
    raise exception 'invalid_request';
  end if;

  select payer_phone into payer from public.backup_payment_requests
  where id = p_payment_id and status = 'verified' for update;
  if not found then raise exception 'resend_request_unavailable'; end if;

  if p_mark_sent then
    update private.backup_payment_receipts
    set pin_resend_requested_at = null
    where payment_id = p_payment_id and pin_resend_requested_at = p_requested_at
      and not in_page_resend_pending
      and (resend_link_digest is not null or resend_link_expires_at > now());
    if not found then raise exception 'resend_request_unavailable'; end if;
    return null;
  end if;

  update private.backup_payment_receipts r
  set pin_resend_requested_at = null, in_page_resend_pending = false,
      resend_link_digest = null, resend_link_expires_at = null
  from private.ikayi_backups b
  where r.payment_id = p_payment_id and b.payment_id = r.payment_id
    and r.pin_resend_requested_at = p_requested_at and r.in_page_resend_pending
    and r.encrypted_pin is not null and b.expires_at > now();
  if found then return jsonb_build_object('in_page', true); end if;

  link_token := encode(extensions.gen_random_bytes(32), 'hex');
  update private.backup_payment_receipts r
  set resend_link_digest = extensions.digest(convert_to(link_token, 'UTF8'), 'sha256'),
      resend_link_expires_at = least(b.expires_at, now() + interval '30 minutes')
  from private.ikayi_backups b
  where r.payment_id = p_payment_id and b.payment_id = r.payment_id
    and r.pin_resend_requested_at = p_requested_at and not r.in_page_resend_pending
    and r.encrypted_pin is not null and b.expires_at > now()
  returning r.resend_link_expires_at into link_expiry;
  if not found then raise exception 'resend_request_unavailable'; end if;
  return jsonb_build_object('token', link_token, 'expires_at', link_expiry, 'contact_phone', payer);
end;
$$;
revoke all on function public.review_backup_pin_resend(uuid, timestamptz, boolean) from public, anon, authenticated;
grant execute on function public.review_backup_pin_resend(uuid, timestamptz, boolean) to authenticated;

commit;
