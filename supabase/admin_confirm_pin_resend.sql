-- Apply after backup_pin_resend_requests.sql.
begin;

create or replace function public.review_backup_pin_resend(
  p_payment_id uuid, p_requested_at timestamptz, p_mark_sent boolean
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  result jsonb;
begin
  if not public.has_google_backup_admin_access() then
    raise exception 'admin_required' using errcode = '42501';
  end if;
  if p_requested_at is null or p_mark_sent is null then
    raise exception 'invalid_request';
  end if;

  perform 1 from public.backup_payment_requests
  where id = p_payment_id and status = 'verified' for update;
  if not found then raise exception 'resend_request_unavailable'; end if;

  if p_mark_sent then
    update private.backup_payment_receipts
    set pin_resend_requested_at = null
    where payment_id = p_payment_id and pin_resend_requested_at = p_requested_at;
    if not found then raise exception 'resend_request_unavailable'; end if;
    return null;
  end if;

  select jsonb_build_object(
    'pin', extensions.pgp_sym_decrypt(r.encrypted_pin, encode(k.secret, 'hex')),
    'expires_at', b.expires_at,
    'contact_phone', p.payer_phone
  ) into result
  from private.backup_payment_receipts r
  join public.backup_payment_requests p on p.id = r.payment_id
  join private.ikayi_backups b on b.payment_id = p.id
  cross join private.ikayi_backup_pin_secret k
  where r.payment_id = p_payment_id and r.pin_resend_requested_at = p_requested_at
    and r.encrypted_pin is not null and b.expires_at > now();
  if result is null then raise exception 'resend_request_unavailable'; end if;
  return result;
end;
$$;

revoke all on function public.review_backup_pin_resend(uuid, timestamptz, boolean) from public, anon, authenticated;
grant execute on function public.review_backup_pin_resend(uuid, timestamptz, boolean) to authenticated;
commit;
