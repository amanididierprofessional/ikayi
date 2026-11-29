-- Apply when paid sync is ready and existing subscribers have been provisioned.
begin;

create table if not exists public.sync_subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  paid_until timestamptz not null
);
alter table public.sync_subscriptions enable row level security;
revoke all on public.sync_subscriptions from anon, authenticated;
grant select on public.sync_subscriptions to authenticated;
grant select, insert, update, delete on public.sync_subscriptions to service_role;

drop policy if exists sync_subscription_own on public.sync_subscriptions;
create policy sync_subscription_own on public.sync_subscriptions for select to authenticated
  using (user_id = (select auth.uid()));

-- Restrictive policies compose with the existing ledger ownership policies.
do $$
declare
  ledger_table text;
begin
  foreach ledger_table in array array['parties', 'debts', 'payments']
  loop
    execute format('drop policy if exists sync_subscription_required on public.%I', ledger_table);
    execute format(
      'create policy sync_subscription_required on public.%I as restrictive for all to authenticated
       using (exists (select 1 from public.sync_subscriptions where user_id = (select auth.uid()) and paid_until + interval ''48 hours'' > now()))
       with check (exists (select 1 from public.sync_subscriptions where user_id = (select auth.uid()) and paid_until + interval ''48 hours'' > now()))',
      ledger_table
    );
  end loop;
end $$;

commit;
