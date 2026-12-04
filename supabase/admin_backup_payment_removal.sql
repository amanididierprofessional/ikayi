-- Apply after backup_pin_receipts.sql. This migration does not remove any records.
begin;

create or replace function public.manage_backup_payment(p_payment_id uuid, p_action text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_google_backup_admin_access() then
    raise exception 'admin_required' using errcode = '42501';
  end if;
  if p_action is null or p_action not in ('end_access', 'delete_payment') then
    raise exception 'invalid_action';
  end if;

  perform 1 from public.backup_payment_requests
  where id = p_payment_id and status = 'verified' for update;
  if not found then raise exception 'approved_payment_not_found'; end if;

  if p_action = 'end_access' then
    update private.ikayi_backups
    set expires_at = least(expires_at, now())
    where payment_id = p_payment_id;
  else
    delete from private.backup_payment_receipts where payment_id = p_payment_id;
    delete from private.ikayi_backups where payment_id = p_payment_id;
    delete from public.backup_payment_requests where id = p_payment_id;
  end if;
end;
$$;

revoke all on function public.manage_backup_payment(uuid, text) from public, anon, authenticated;
grant execute on function public.manage_backup_payment(uuid, text) to authenticated;

commit;
