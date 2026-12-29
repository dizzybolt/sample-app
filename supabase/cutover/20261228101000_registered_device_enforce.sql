-- Only after device-login compatible app and server key are deployed.
begin;
create or replace function oma_security.is_registered_user()
returns boolean language sql stable security definer set search_path=pg_catalog as $$
  select oma_security.has_device_session()
$$;
create or replace function oma_security.claim_registered_user()
returns text language sql stable security definer set search_path=pg_catalog as $$
  select case when oma_security.has_device_session() then 'ready' else 'denied' end
$$;
drop policy if exists oma_read_own_registry on public.app_users;
create policy oma_read_own_registry on public.app_users for select to authenticated
  using (auth_user_id=(select auth.uid()) and (select oma_security.has_device_session()));
commit;
