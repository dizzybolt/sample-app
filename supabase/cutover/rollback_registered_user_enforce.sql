-- Controlled emergency rollback only: reopens the original permissive policy model.
-- Re-enable legacy behavior only with a documented operational decision.
begin;
do $rollback$
declare r record;
begin
  for r in select schemaname, tablename from pg_policies
    where schemaname = 'public' and policyname = 'oma_registered_only'
  loop
    execute format('drop policy oma_registered_only on %I.%I', r.schemaname, r.tablename);
  end loop;
end $rollback$;
alter policy "Allow public read color_codes" on public.color_codes to anon;
alter policy "Allow public read sample_entries" on public.sample_entries to anon;
alter policy "Allow public insert sample_entries" on public.sample_entries to anon;
alter policy "Allow public update sample_entries" on public.sample_entries to anon;
alter policy "Allow public delete sample_entries" on public.sample_entries to anon;
-- Do NOT revert the view/RPC and function hardening unless specifically required.
-- Restore exact pre-cutover grants/options from the environment snapshot if needed.
commit;
