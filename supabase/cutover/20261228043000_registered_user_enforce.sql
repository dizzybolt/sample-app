-- PRODUCTION CUTOVER ONLY AFTER PREVIEW + INTEGRATION TESTS AND APPROVAL.
-- This file is intentionally outside automatic migrations.
begin;
-- Guard function is installed by registered_user_live_session migration.
-- Do not replace it here: a later device cutover may have strengthened it.
-- Preserve the original operation-specific permissive policies, but require
-- approved linked users with valid sessions for every browser/API access.
-- Explicitly fail if a listed table is missing instead of silently skipping it.
do $cutover$
declare
  t text;
begin
  foreach t in array array[
    'brand_codes','category_codes','color_codes','inbound_batch_quantities',
    'inbound_batches','inbound_size_quantities','inventory','inventory_logs',
    'ops_claims_daily','ops_gift_models','ops_inbound_history','ops_sales_daily_all',
    'ops_stock_snapshot','ops_sync_logs','order_extra_rows','order_request_items',
    'order_requests','order_size_quantities','print_column_headers','print_headers',
    'product_images','product_master','product_skus','rocket_sku_prices','sample_entries',
    'season_codes','size_groups','sku_mappings','studios','warehouses','year_codes'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists oma_registered_only on public.%I', t);
    execute format('create policy oma_registered_only on public.%I as restrictive for all to anon, authenticated using ((select oma_security.is_registered_user())) with check ((select oma_security.is_registered_user()))', t);
  end loop;
end $cutover$;

-- These legacy policies were explicitly anon-only; preserve their intended
-- operations for registered users (the restrictive guard applies as well).
alter policy "Allow public read color_codes" on public.color_codes to authenticated;
alter policy "Allow public read sample_entries" on public.sample_entries to authenticated;
alter policy "Allow public insert sample_entries" on public.sample_entries to authenticated;
alter policy "Allow public update sample_entries" on public.sample_entries to authenticated;
alter policy "Allow public delete sample_entries" on public.sample_entries to authenticated;

-- The summary view and read RPC must inherit caller RLS.
alter view public.product_master_ops_summary set (security_invoker = true);
alter function public.get_ops_sales_shops() security invoker;
revoke execute on function public.get_ops_sales_shops() from public, anon;
grant execute on function public.get_ops_sales_shops() to authenticated, service_role;

-- These sync functions are reserved for service/trigger workflows.
revoke execute on function public.sync_product_master_after_stock_log() from public, anon, authenticated;
revoke execute on function public.sync_product_master_from_ops_stock() from public, anon, authenticated;
grant execute on function public.sync_product_master_after_stock_log() to service_role;
grant execute on function public.sync_product_master_from_ops_stock() to service_role;
alter function public.set_updated_at() set search_path = pg_catalog;
commit;
