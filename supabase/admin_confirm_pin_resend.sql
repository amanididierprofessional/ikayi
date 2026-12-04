-- Apply after backup_pin_resend_requests.sql.
begin;

alter table private.backup_payment_receipts
  add column if not exists resend_link_digest bytea,
  add column if not exists resend_link_expires_at timestamptz;
create unique index if not exists backup_receipt_resend_link
  on private.backup_payment_receipts (resend_link_digest)
  where resend_link_digest is not null;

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
      and (resend_link_digest is not null or resend_link_expires_at > now());
    if not found then raise exception 'resend_request_unavailable'; end if;
    return null;
  end if;

  link_token := encode(extensions.gen_random_bytes(32), 'hex');
  update private.backup_payment_receipts r
  set resend_link_digest = extensions.digest(convert_to(link_token, 'UTF8'), 'sha256'),
      resend_link_expires_at = least(b.expires_at, now() + interval '30 minutes')
  from private.ikayi_backups b
  where r.payment_id = p_payment_id and b.payment_id = r.payment_id
    and r.pin_resend_requested_at = p_requested_at
    and r.encrypted_pin is not null and b.expires_at > now()
  returning r.resend_link_expires_at into link_expiry;
  if not found then raise exception 'resend_request_unavailable'; end if;
  return jsonb_build_object('token', link_token, 'expires_at', link_expiry, 'contact_phone', payer);
end;
$$;

create or replace function public.claim_backup_pin_resend(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  token_digest bytea;
  request_id uuid;
  encrypted bytea;
  expiry timestamptz;
  pepper bytea;
begin
  if p_token is null or p_token !~ '^[a-f0-9]{64}$' then return null; end if;
  token_digest := extensions.digest(convert_to(p_token, 'UTF8'), 'sha256');
  select r.payment_id into request_id from private.backup_payment_receipts r
  where r.resend_link_digest = token_digest;

  perform 1 from public.backup_payment_requests
  where id = request_id and status = 'verified' for update;
  if not found then return null; end if;

  update private.backup_payment_receipts r
  set resend_link_digest = null
  from private.ikayi_backups b
  where r.payment_id = request_id and r.resend_link_digest = token_digest
    and r.resend_link_expires_at > now() and b.payment_id = r.payment_id
    and b.expires_at > now() and r.encrypted_pin is not null
  returning r.encrypted_pin, b.expires_at into encrypted, expiry;
  if not found then return null; end if;

  select secret into strict pepper from private.ikayi_backup_pin_secret;
  return jsonb_build_object(
    'pin', extensions.pgp_sym_decrypt(encrypted, encode(pepper, 'hex')),
    'expires_at', expiry
  );
end;
$$;

revoke all on function public.review_backup_pin_resend(uuid, timestamptz, boolean) from public, anon, authenticated;
grant execute on function public.review_backup_pin_resend(uuid, timestamptz, boolean) to authenticated;
revoke all on function public.claim_backup_pin_resend(text) from public, anon, authenticated;
grant execute on function public.claim_backup_pin_resend(text) to anon, authenticated;
commit;
