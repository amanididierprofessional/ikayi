-- Install after paid_backup_pin_phone_check.sql.
-- Run only from the SQL editor after support verifies the requester and payment.
begin;
create or replace function public.delete_ikayi_cloud_account(p_reference text, p_payment_phone text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  phone text := regexp_replace(trim(coalesce(p_payment_phone, '')), '[ ()-]', '', 'g');
  payment_uuid uuid;
  backup_uuid uuid;
begin
  if phone !~ '^(07|[+]2507)[0-9]{8}$' or nullif(btrim(p_reference), '') is null then
    raise exception 'verified_payment_reference_and_phone_required';
  end if;
  phone := '07' || right(phone, 8);

  perform pg_catalog.pg_advisory_xact_lock(41131);
  select p.id, b.id into payment_uuid, backup_uuid
  from public.backup_payment_requests p
  join private.ikayi_backups b on b.payment_id = p.id
  where p.transaction_reference = btrim(p_reference)
    and p.payer_phone = phone and p.status = 'verified'
  for update of p, b;

  if not found then raise exception 'matching_cloud_account_not_found'; end if;

  -- Delete receipt and plan, then cascade ledger, profile, usage and entitlement
  -- data through the exact plan identity. Other plans for this phone are preserved.
  delete from private.backup_payment_receipts where payment_id = payment_uuid;
  delete from private.ikayi_backups where id = backup_uuid;
  delete from public.backup_payment_requests where id = payment_uuid;
  delete from auth.users
  where email = 'ledger-' || backup_uuid::text || '@backup.ikayi.invalid'
    and raw_app_meta_data ->> 'ikayi_backup_id' = backup_uuid::text;
end;
$$;
revoke all on function public.delete_ikayi_cloud_account(text, text) from public, anon, authenticated, service_role;
commit;
