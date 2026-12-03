-- Apply after backup_pin_payments.sql.
begin;

create table if not exists private.backup_payment_receipts (
  payment_id uuid primary key references public.backup_payment_requests(id) on delete cascade,
  token_digest bytea not null unique,
  encrypted_pin bytea
);
revoke all on private.backup_payment_receipts from public, anon, authenticated;

create or replace function public.submit_backup_payment_with_receipt(
  p_payer_name text, p_payer_phone text, p_contact_phone text, p_reference text, p_plan text, p_token text
) returns void language plpgsql security definer set search_path = '' as $$
declare
  name text := trim(coalesce(p_payer_name, ''));
  payer text := regexp_replace(trim(coalesce(p_payer_phone, '')), '[ ()-]', '', 'g');
  contact text := regexp_replace(trim(coalesce(p_contact_phone, '')), '[ ()-]', '', 'g');
  request_id uuid;
  receipt_digest bytea;
  reference text := upper(trim(coalesce(p_reference, '')));
begin
  if p_token is null or p_token !~ '^[a-f0-9]{64} not between 2 and 120
     or payer !~ '^(07|[+]2507)[0-9]{8}$' or contact !~ '^(07|[+]2507)[0-9]{8}$'
     or reference !~ '^[A-Z0-9-]{4,64}$'
     or coalesce(p_plan, '') not in ('monthly', 'yearly') then
    raise exception 'invalid_payment_details';
  end if;
  payer := '07' || right(payer, 8);
  contact := '07' || right(contact, 8);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(contact, 41129));
  if exists (select 1 from private.backup_payment_receipts r where r.token_digest = receipt_digest) then
    return;
  end if;
  if exists (select 1 from public.backup_payment_requests
    where transaction_reference = reference and payer_phone = payer and contact_phone = contact
      and payer_name = name and plan = p_plan and status = 'pending') then
    raise exception 'payment_already_pending';
  end if;
  if (select count(*) from public.backup_payment_requests
      where contact_phone = contact and created_at >= now() - interval '1 hour') >= 5 then
    raise exception 'too_many_requests';
  end if;
  insert into public.backup_payment_requests (payer_name, payer_phone, contact_phone, transaction_reference, plan)
    values (name, payer, contact, reference, p_plan) returning id into request_id;
  insert into private.backup_payment_receipts (payment_id, token_digest)
    values (request_id, receipt_digest);
end;
$$;
revoke all on function public.submit_backup_payment_with_receipt(text,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.submit_backup_payment_with_receipt(text,text,text,text,text,text) to anon, authenticated;

 then
    raise exception 'invalid_payment_details';
  end if;
  receipt_digest := extensions.digest(convert_to(p_token, 'UTF8'), 'sha256');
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
revoke all on function public.submit_backup_payment_with_receipt(text,text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.submit_backup_payment_with_receipt(text,text,text,text,text,text) to anon, authenticated;


create or replace function public.review_backup_payment(p_payment_id uuid, p_approve boolean)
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
      update private.backup_payment_receipts
        set encrypted_pin = extensions.pgp_sym_encrypt(pin, encode(pepper, 'hex'))
        where payment_id = payment.id;
      return jsonb_build_object('pin', pin, 'expires_at', expires, 'contact_phone', payment.contact_phone);
    end if;
  end loop;
  raise exception 'pin_generation_unavailable';
end;
$$;
revoke all on function public.review_backup_payment(uuid, boolean) from public, anon, authenticated;
grant execute on function public.review_backup_payment(uuid, boolean) to authenticated;


create or replace function public.get_backup_payment_receipt(p_token text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'status', case when p.status = 'verified' and b.expires_at <= now() then 'expired' else p.status end,
    'pin', case when p.status = 'verified' and b.expires_at > now()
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

commit;
