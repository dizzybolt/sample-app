// Synthetic PostgreSQL test fixture. No production credentials or data.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
const db = new PGlite()
const root = new URL('../', import.meta.url)
const prepare = await readFile(new URL('supabase/migrations/20261228042000_registered_user_prepare.sql', root), 'utf8')
const sessionCheck = await readFile(new URL('supabase/migrations/20261228095000_registered_user_live_session.sql', root), 'utf8')
const cutover = await readFile(new URL('supabase/cutover/20261228043000_registered_user_enforce.sql', root), 'utf8')
const tables = [...cutover.match(/foreach t in array array\[([\s\S]*?)\] loop/)[1].matchAll(/'([a-z_]+)'/g)].map(m=>m[1])
const ids = ['10000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000004']
await db.exec(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth;
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid$$;
  create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb,'{}'::jsonb)$$;
  grant usage on schema auth to anon, authenticated, service_role;
  create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,encrypted_password text);
  create table auth.sessions(id uuid primary key, user_id uuid not null references auth.users(id), not_after timestamptz);
  create table public.app_users(id uuid primary key default gen_random_uuid(), email text not null, is_active boolean not null, auth_user_id uuid unique references auth.users(id), updated_at timestamptz default now());
  create unique index unique_email on public.app_users (lower(btrim(email)));
  insert into auth.users values
    ('${ids[0]}','approved@example.test',now(),'test-hash'),
    ('${ids[1]}','pending@example.test',now(),''),
    ('${ids[2]}','unregistered@example.test',now(),'test-hash'),
    ('${ids[3]}','inactive@example.test',now(),'test-hash');
  insert into auth.sessions(id,user_id) select id,id from auth.users;
  insert into public.app_users(email,is_active) values('approved@example.test',true),('pending@example.test',true),('inactive@example.test',false);
`)
for(const table of tables) {
  await db.exec(`create table public.${table}(id int primary key, shop text); insert into public.${table} values (1,'test'); alter table public.${table} enable row level security; grant select,insert,update,delete on public.${table} to anon, authenticated, service_role;`)
  if(table === 'sample_entries') {
    await db.exec(`create policy "Allow public read sample_entries" on public.sample_entries for select to anon using (true);
      create policy "Allow public insert sample_entries" on public.sample_entries for insert to anon with check (true);
      create policy "Allow public update sample_entries" on public.sample_entries for update to anon using (true) with check (true);
      create policy "Allow public delete sample_entries" on public.sample_entries for delete to anon using (true);`)
  } else if(table === 'color_codes') {
    await db.exec('create policy "Allow public read color_codes" on public.color_codes for select to anon using (true);')
  } else {
    await db.exec(`create policy old_policy on public.${table} for all to public using (true) with check (true);`)
  }
}
await db.exec(`
  create view public.product_master_ops_summary as select * from public.product_master;
  grant select on public.product_master_ops_summary to anon, authenticated, service_role;
  create function public.get_ops_sales_shops() returns table(shop text) language sql security definer set search_path = public as $$select distinct shop from public.ops_sales_daily_all$$;
  create function public.sync_product_master_after_stock_log() returns trigger language plpgsql security definer as $$begin return new; end$$;
  create function public.sync_product_master_from_ops_stock() returns jsonb language sql security definer as $$select '{}'::jsonb$$;
  create function public.set_updated_at() returns trigger language plpgsql as $$begin return new; end$$;
`)
await db.exec(prepare)
await db.exec(prepare)
await db.exec(sessionCheck)
await db.exec(sessionCheck)
await db.exec(cutover)
await db.exec(cutover)

async function as(role, id='', method='password') {
  await db.exec('reset role')
  await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id])
  await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify(method ? {session_id:id,amr:[{method}]} : {session_id:id})])
  await db.exec('set role '+role)
}
async function scalar(sql) { return Object.values((await db.query(sql)).rows[0])[0] }
async function claim(expected) { assert.equal(await scalar('select public.claim_registered_user()'), expected) }
async function checkReads(expected) {
  for(const table of tables) assert.equal(Number(await scalar('select count(*) from public.'+table)),expected,table)
  assert.equal(Number(await scalar('select count(*) from public.product_master_ops_summary')), expected)
}
await as('anon')
await checkReads(0)
await assert.rejects(db.exec('insert into public.inventory values (2,\'x\')'))
await assert.rejects(db.query('select public.claim_registered_user()'))
await assert.rejects(db.query('select public.get_ops_sales_shops()'))
await as('authenticated',ids[2]); await claim('denied'); await checkReads(0)
await assert.rejects(db.exec('insert into public.inventory values (2,\'x\')'))
await as('authenticated',ids[3]); await claim('denied'); await checkReads(0)
await as('authenticated',ids[1]); await claim('password_required'); await checkReads(0)
// Even a pre-existing nonempty password hash must not allow invite/recovery sessions.
for (const method of ['invite','otp','recovery','magiclink','oauth','']) {
  await as('authenticated',ids[0],method); await claim('password_required'); await checkReads(0)
  await assert.rejects(db.exec("insert into public.sample_entries values (2,'x')"))
}
await as('authenticated',ids[0]); await claim('ready'); await checkReads(1)
assert.equal(Number(await scalar('select count(*) from public.app_users')),1)
assert.equal(Number(await scalar('select count(*) from public.get_ops_sales_shops()')),1)
await db.exec("insert into public.sample_entries values (2,'x'); update public.sample_entries set shop='y' where id=2; delete from public.sample_entries where id=2;")
await assert.rejects(db.exec("insert into public.color_codes values (2,'x')"))
await assert.rejects(db.exec("update public.app_users set is_active=false"))
await assert.rejects(db.query('select public.sync_product_master_from_ops_stock()'))
await as('service_role'); await checkReads(1)
await db.query('select public.sync_product_master_from_ops_stock()')
await db.exec("reset role; delete from auth.sessions where user_id='"+ids[0]+"'")
await as('authenticated',ids[0]); await claim('denied'); await checkReads(0)
assert.equal(Number(await scalar('select count(*) from public.app_users')),0)
await assert.rejects(db.exec("insert into public.sample_entries values (3,'revoked')"))
await db.exec("reset role; insert into auth.sessions(id,user_id) values ('"+ids[0]+"','"+ids[0]+"')")
await as('authenticated',ids[0]); await claim('ready'); await checkReads(1)
await as('postgres').catch(async()=>{await db.exec('reset role')})
await db.exec('reset role; update public.app_users set is_active=false where email=\'approved@example.test\';')
await as('authenticated',ids[0]); await claim('denied'); await checkReads(0)
// Device mode: stage-only preparation and activation, with idempotent re-run.
const devicePrepare = await readFile(new URL('supabase/migrations/20261228100000_registered_device_login.sql', root), 'utf8')
const deviceCutover = await readFile(new URL('supabase/cutover/20261228101000_registered_device_enforce.sql', root), 'utf8')
await db.exec("reset role; update public.app_users set is_active=true where email='approved@example.test'")
await db.exec(devicePrepare); await db.exec(devicePrepare)
await db.exec(deviceCutover); await db.exec(deviceCutover)
await db.exec(cutover) // Re-running older cutover must not restore password access.
const hash = 'a'.repeat(64), hash2 = 'b'.repeat(64)
const fresh = '20000000-0000-4000-8000-000000000001'
async function admin(op,email='',h='',uid=null,session=null) {
  return (await db.query('select public.oma_device_admin($1,$2,$3,$4,$5) as result',[op,email,h,uid,session])).rows[0].result
}
await as('authenticated',ids[0]); await claim('denied'); await checkReads(0)
await assert.rejects(admin('enroll','approved@example.test',hash,ids[0],ids[0]))
await assert.rejects(db.query('select * from oma_security.trusted_devices'))
await as('anon'); await assert.rejects(admin('lookup','approved@example.test',hash)); await checkReads(0)
await as('service_role')
assert.equal(await admin('eligible','approved@example.test'),'ok')
assert.equal(await admin('eligible','unregistered@example.test'),null)
assert.equal(await admin('lookup','approved@example.test',hash),null)
assert.equal(await admin('enroll','unregistered@example.test',hash,ids[2],ids[2]),null)
assert.equal(await admin('enroll','inactive@example.test',hash,ids[3],ids[3]),null)
assert.equal(await admin('enroll','approved@example.test',hash,ids[0],ids[1]),null)
assert.equal(await admin('enroll','approved@example.test',hash,ids[0],ids[0]),'ok')
assert.equal(await admin('lookup','approved@example.test',hash),ids[0])
assert.equal(await admin('lookup','pending@example.test',hash),null)
await as('authenticated',ids[0],'otp'); await claim('ready'); await checkReads(1)
assert.equal(await scalar('select public.oma_end_device_session()'),true)
await claim('denied'); await checkReads(0)
await assert.rejects(db.exec("insert into public.sample_entries values (3,'revoked')"))
await db.exec("reset role; insert into auth.sessions(id,user_id) values ('"+fresh+"','"+ids[0]+"')")
await as('service_role')
assert.equal(await admin('attach','approved@example.test','f'.repeat(64),ids[0],fresh),null)
assert.equal(await admin('attach','approved@example.test',hash,ids[0],fresh),'ok')
await as('authenticated',ids[0],'otp')
await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({session_id:fresh,amr:[{method:'otp'}]})])
await claim('ready'); await checkReads(1)
await as('service_role'); assert.equal(await admin('revoke','',hash),'ok')
await as('authenticated',ids[0],'otp')
await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({session_id:fresh})])
await claim('denied'); await checkReads(0)
await as('service_role')
assert.equal(await admin('lookup','approved@example.test',hash),null)
assert.equal(await admin('enroll','approved@example.test',hash2,ids[0],ids[0]),'ok')
await db.exec("reset role; update public.app_users set is_active=false where email='approved@example.test'; update public.app_users set is_active=true where email='approved@example.test'")
await as('service_role'); assert.equal(await admin('lookup','approved@example.test',hash2),null)
await as('authenticated',ids[0],'otp'); await claim('denied'); await checkReads(0)
await as('service_role'); await checkReads(1)
console.log('PASS: device enrollment, secret-only RPC, wrong account/token denial, logout, trusted re-login, revocation, deactivation/reactivation and legacy cutover compatibility')
await db.close()
console.log('PASS: migration re-run, all guarded reads, invite/password states, anon/unregistered/inactive denials, self-only registry, allowed sample CRUD and service role compatibility, revoked-session JWT denial (synthetic fixture)')
