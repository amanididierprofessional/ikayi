-- Apply after backup_pin_payments.sql to enable the admin plan list.
begin;

create or replace function public.list_current_backup_plans()
returns table (
  id uuid,
  payer_name text,
  contact_phone text,
  transaction_reference text,
  plan text,
  amount_rwf integer,
  expires_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_google_backup_admin_access() then
    raise exception 'admin_required' using errcode = '42501';
  end if;

  return query
    select p.id, p.payer_name, p.contact_phone, p.transaction_reference,
      p.plan, p.amount_rwf, b.expires_at
    from private.ikayi_backups b
    join public.backup_payment_requests p on p.id = b.payment_id
    where p.status = 'verified' and b.expires_at > now()
    order by b.expires_at, p.id;
end;
$$;

revoke all on function public.list_current_backup_plans() from public, anon, authenticated;
grant execute on function public.list_current_backup_plans() to authenticated;

commit;
