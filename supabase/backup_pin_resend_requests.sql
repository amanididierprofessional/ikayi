-- Apply after backup_payment_receipts.sql. Uses the existing receipt and payment tables.
begin;

alter table private.backup_payment_receipts
  add column if not exists pin_resend_requested_at timestamptz;

create or replace function public.submit_backup_pin_help(p_name text, p_phone text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  holder text := trim(coalesce(p_name, ''));
  phone text := trim(coalesce(p_phone, ''));
begin
  if length(holder) not between 2 and 120 or phone !~ '^07[0-9]{8}$' then
    raise exception 'invalid_details';
  end if;

  update private.backup_payment_receipts r
  set pin_resend_requested_at = now()
  where r.payment_id = (
    select p.id
    from public.backup_payment_requests p
    join private.ikayi_backups b on b.payment_id = p.id
    join private.backup_payment_receipts receipt on receipt.payment_id = p.id
    where p.status = 'verified' and b.expires_at > now()
      and receipt.encrypted_pin is not null
      and p.payer_phone = phone and lower(p.payer_name) = lower(holder)
    order by p.reviewed_at desc, p.id
    limit 1
  )
  and (r.pin_resend_requested_at is null or r.pin_resend_requested_at < now() - interval '1 hour');
end;
$$;
revoke all on function public.submit_backup_pin_help(text,text) from public, anon, authenticated;
grant execute on function public.submit_backup_pin_help(text,text) to anon, authenticated;

create or replace function public.list_backup_plan_payment_details()
returns table (
  id uuid, payer_name text, payer_phone text, contact_phone text,
  transaction_reference text, plan text, amount_rwf integer,
  reviewed_at timestamptz, expires_at timestamptz, pin_resend_requested_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.has_google_backup_admin_access() then
    raise exception 'admin_required' using errcode = '42501';
  end if;

  return query
    select p.id, p.payer_name, p.payer_phone, p.contact_phone,
      p.transaction_reference, p.plan, p.amount_rwf,
      p.reviewed_at, b.expires_at, r.pin_resend_requested_at
    from public.backup_payment_requests p
    join private.ikayi_backups b on b.payment_id = p.id
    left join private.backup_payment_receipts r on r.payment_id = p.id
    where p.status = 'verified' and b.expires_at > now()
    order by b.expires_at, p.id;
end;
$$;
revoke all on function public.list_backup_plan_payment_details() from public, anon, authenticated;
grant execute on function public.list_backup_plan_payment_details() to authenticated;

commit;
