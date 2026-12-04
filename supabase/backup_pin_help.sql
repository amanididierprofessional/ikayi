begin;
create table public.backup_pin_help_requests (
  id uuid primary key default gen_random_uuid(),
  holder_name text not null,
  payer_phone text not null,
  created_at timestamptz not null default now()
);
alter table public.backup_pin_help_requests enable row level security;
revoke all on public.backup_pin_help_requests from public, anon, authenticated;
grant select on public.backup_pin_help_requests to authenticated;
create policy read_pin_help_requests on public.backup_pin_help_requests for select to authenticated
  using ((select public.has_google_backup_admin_access()));

create function public.submit_backup_pin_help(p_name text, p_phone text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  holder text := trim(coalesce(p_name, ''));
  phone text := trim(coalesce(p_phone, ''));
begin
  if length(holder) not between 2 and 120 or phone !~ '^07[0-9]{8}$' then
    raise exception 'invalid_details';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(phone, 41131));
  if not exists (select 1 from public.backup_pin_help_requests r
    where r.payer_phone = phone and r.created_at > now() - interval '1 hour') then
    insert into public.backup_pin_help_requests (holder_name, payer_phone) values (holder, phone);
  end if;
end;
$$;
revoke all on function public.submit_backup_pin_help(text,text) from public, anon, authenticated;
grant execute on function public.submit_backup_pin_help(text,text) to anon, authenticated;
commit;
