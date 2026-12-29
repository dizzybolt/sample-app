-- Device credentials are random server-only cookie values; only SHA-256 hashes are stored.
-- Preparation only. Activate the separate device cutover after deploying compatible pages.
begin;
create table if not exists oma_security.trusted_devices (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  user_id uuid not null,
  email text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '90 days',
  revoked_at timestamptz
);
create table if not exists oma_security.device_sessions (
  session_id uuid primary key,
  token_hash text not null references oma_security.trusted_devices(token_hash) on delete cascade,
  user_id uuid not null,
  created_at timestamptz not null default now()
);
create index if not exists oma_device_sessions_token_idx on oma_security.device_sessions(token_hash);
alter table oma_security.trusted_devices enable row level security;
alter table oma_security.device_sessions enable row level security;
revoke all on oma_security.trusted_devices, oma_security.device_sessions from public, anon, authenticated, service_role;

-- Only the trusted server calls this RPC. It must use an OTP verification response
-- from Supabase Auth, never a user-supplied user ID or access token.
create or replace function oma_security.device_admin(
  p_op text, p_email text, p_hash text, p_uid uuid, p_session uuid
) returns text language plpgsql security definer set search_path=pg_catalog as $$
declare v_uid uuid; v_email text := lower(btrim(p_email));
begin
  if p_op = 'revoke' then
    update oma_security.trusted_devices set revoked_at=now()
      where token_hash=p_hash and revoked_at is null;
    return 'ok';
  end if;
  if p_op = 'eligible' then
    return case when exists (select 1 from public.app_users a
      where a.is_active and lower(btrim(a.email))=v_email)
      then 'ok' else null end;
  end if;
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then return null; end if;
  if p_op = 'lookup' then
    select d.user_id into v_uid from oma_security.trusted_devices d
      join public.app_users a on a.auth_user_id=d.user_id
      join auth.users u on u.id=d.user_id
      where d.token_hash=p_hash and d.email=v_email and d.revoked_at is null
        and d.expires_at>now() and a.is_active and u.email_confirmed_at is not null
        and lower(btrim(a.email))=v_email and lower(btrim(u.email))=v_email;
    return v_uid::text;
  end if;
  if p_op not in ('enroll','attach') or p_uid is null or p_session is null then return null; end if;
  if not exists (select 1 from auth.sessions s join auth.users u on u.id=s.user_id
      where s.id=p_session and s.user_id=p_uid and (s.not_after is null or s.not_after>now())
        and u.email_confirmed_at is not null and lower(btrim(u.email))=v_email)
    then return null; end if;
  if p_op='enroll' then
    update public.app_users a set auth_user_id=p_uid, updated_at=now()
      where a.auth_user_id is null and a.is_active and lower(btrim(a.email))=v_email
        and not exists (select 1 from public.app_users b where b.auth_user_id=p_uid);
  end if;
  if not exists (select 1 from public.app_users a where a.auth_user_id=p_uid
      and a.is_active and lower(btrim(a.email))=v_email) then return null; end if;
  if p_op='enroll' then
    insert into oma_security.trusted_devices(token_hash,user_id,email) values(p_hash,p_uid,v_email);
  else
    -- Re-check device after Auth issues a token, including concurrent revocation.
    perform 1 from oma_security.trusted_devices d where d.token_hash=p_hash
      and d.user_id=p_uid and d.email=v_email and d.revoked_at is null and d.expires_at>now()
      for update;
    if not found then return null; end if;
  end if;
  insert into oma_security.device_sessions(session_id,token_hash,user_id) values(p_session,p_hash,p_uid);
  return 'ok';
end $$;
revoke all on function oma_security.device_admin(text,text,text,uuid,uuid) from public, anon, authenticated, service_role;
grant usage on schema oma_security to service_role;
grant execute on function oma_security.device_admin(text,text,text,uuid,uuid) to service_role;
create or replace function public.oma_device_admin(p_op text,p_email text,p_hash text,p_uid uuid,p_session uuid)
returns text language sql security invoker set search_path=pg_catalog as $$
  select oma_security.device_admin(p_op,p_email,p_hash,p_uid,p_session)
$$;
revoke all on function public.oma_device_admin(text,text,text,uuid,uuid) from public, anon, authenticated, service_role;
grant execute on function public.oma_device_admin(text,text,text,uuid,uuid) to service_role;

-- Revoke app authorization even if the Auth sign-out API is temporarily unavailable.
create or replace function oma_security.end_device_session()
returns boolean language plpgsql security definer set search_path=pg_catalog as $$
begin
  if auth.uid() is null then return false; end if;
  delete from oma_security.device_sessions
    where user_id=auth.uid() and session_id::text=auth.jwt()->>'session_id';
  return true;
end $$;
revoke all on function oma_security.end_device_session() from public, anon, authenticated;
grant execute on function oma_security.end_device_session() to authenticated;
create or replace function public.oma_end_device_session()
returns boolean language sql security invoker set search_path=pg_catalog as $$
  select oma_security.end_device_session()
$$;
revoke all on function public.oma_end_device_session() from public, anon, authenticated;
grant execute on function public.oma_end_device_session() to authenticated;

create or replace function oma_security.has_device_session()
returns boolean language sql stable security definer set search_path=pg_catalog as $$
  select oma_security.has_live_session() and exists (
    select 1 from oma_security.device_sessions s
    join oma_security.trusted_devices d on d.token_hash=s.token_hash and d.user_id=s.user_id
    join auth.users u on u.id=s.user_id
    join public.app_users a on a.auth_user_id=s.user_id
    where s.session_id::text=auth.jwt()->>'session_id' and s.user_id=auth.uid()
      and d.revoked_at is null and d.expires_at>now()
      and a.is_active and u.email_confirmed_at is not null
      and d.email=lower(btrim(a.email)) and d.email=lower(btrim(u.email))
  )
$$;
revoke all on function oma_security.has_device_session() from public, anon, authenticated;
grant execute on function oma_security.has_device_session() to authenticated;
-- Deactivation, removal, changed account linkage or changed email retire prior trust.
create or replace function oma_security.revoke_registry_devices()
returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin
  if tg_op='DELETE' then
    update oma_security.trusted_devices set revoked_at=now()
      where user_id=old.auth_user_id and revoked_at is null;
    return old;
  end if;
  if old.auth_user_id is distinct from new.auth_user_id or old.email is distinct from new.email
      or (old.is_active and not new.is_active) then
    update oma_security.trusted_devices set revoked_at=now()
      where user_id=old.auth_user_id and revoked_at is null;
  end if;
  return new;
end $$;
revoke all on function oma_security.revoke_registry_devices() from public, anon, authenticated, service_role;
drop trigger if exists oma_revoke_registry_devices on public.app_users;
create trigger oma_revoke_registry_devices after update of auth_user_id,email,is_active or delete
on public.app_users for each row execute function oma_security.revoke_registry_devices();
commit;
