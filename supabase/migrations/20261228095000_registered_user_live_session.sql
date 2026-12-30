-- Immediately deny revoked sessions, including still-unexpired JWTs.
-- Additive preparation; restrictive business policies are installed at cutover.
-- Apply only to the intended environment after checking the registry.
begin;
create schema if not exists oma_security;
revoke all on schema oma_security from public;
grant usage on schema oma_security to authenticated;

-- A signed JWT can outlive its revoked session. Check the exact live session.
create or replace function oma_security.has_live_session()
returns boolean
language sql stable security definer
set search_path = pg_catalog
as $$
  select exists (
    select 1
    from auth.sessions s
    where s.user_id = auth.uid()
      and s.id::text = auth.jwt()->>'session_id'
      and (s.not_after is null or s.not_after > now())
  );
$$;
revoke all on function oma_security.has_live_session() from public, anon, authenticated;
grant execute on function oma_security.has_live_session() to authenticated;


-- Only the authenticated, verified owner of an exact pre-approved email
-- can bind an unlinked registry row. The caller cannot select a target ID.
create or replace function oma_security.claim_registered_user()
returns text
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_has_password boolean;
begin
  if v_uid is null or not oma_security.has_live_session() then return 'denied'; end if;
  select lower(btrim(u.email)), coalesce(u.encrypted_password, '') <> ''
    into v_email, v_has_password
    from auth.users u
    where u.id = v_uid and u.email_confirmed_at is not null;
  if v_email is null then return 'denied'; end if;

  update public.app_users a
    set auth_user_id = v_uid, updated_at = now()
    where a.auth_user_id is null and a.is_active
      and lower(btrim(a.email)) = v_email
      and not exists (select 1 from public.app_users b where b.auth_user_id = v_uid);

  if not exists (
    select 1 from public.app_users a
    where a.auth_user_id = v_uid and a.is_active and lower(btrim(a.email)) = v_email
  ) then return 'denied'; end if;
  -- Invite/recovery sessions can have a nonempty password hash even before
  -- a human has chosen a password. Require a signed password-authentication
  -- method in the current session; OTP is only for password setup.
  return case when v_has_password and
    coalesce(auth.jwt()->'amr' @> '[{"method":"password"}]'::jsonb, false)
    then 'ready' else 'password_required' end;
end;
$$;
revoke all on function oma_security.claim_registered_user() from public, anon, authenticated;
grant execute on function oma_security.claim_registered_user() to authenticated;

-- API façade is INVOKER; the privileged helper is outside the exposed schema.
create or replace function public.claim_registered_user()
returns text
language sql
security invoker
set search_path = pg_catalog
as $$ select oma_security.claim_registered_user() $$;
revoke all on function public.claim_registered_user() from public, anon, authenticated;
grant execute on function public.claim_registered_user() to authenticated;

alter table public.app_users enable row level security;
revoke all on table public.app_users from anon, authenticated;
grant select on table public.app_users to authenticated;
drop policy if exists oma_read_own_registry on public.app_users;
create policy oma_read_own_registry on public.app_users for select to authenticated
  using (auth_user_id = (select auth.uid()) and (select oma_security.has_live_session()));

-- If the cutover guard already exists (testbed), replace it in place.
create or replace function oma_security.is_registered_user()
returns boolean
language sql stable security definer
set search_path = pg_catalog
as $$
  select exists (
    select 1 from public.app_users a join auth.users u on u.id = a.auth_user_id
    where a.auth_user_id = auth.uid()
      and oma_security.has_live_session()
      and a.is_active and u.email_confirmed_at is not null
      and lower(btrim(a.email)) = lower(btrim(u.email))
      and coalesce(u.encrypted_password, '') <> ''
      and coalesce(auth.jwt()->'amr' @> '[{"method":"password"}]'::jsonb, false)
  );
$$;
revoke all on function oma_security.is_registered_user() from public, anon, authenticated;
grant usage on schema oma_security to anon, authenticated;
grant execute on function oma_security.is_registered_user() to anon, authenticated;

commit;
