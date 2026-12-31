export type BundleMapping = {
  id: string
  item_no: string
  single_no: string
  sku: string | null
  model_name: string
  color_code: string
  color_name: string | null
  size_code: string
}

export type BundleSource = {
  item_no: string
  single_no: string
  sku: string | null
  option_type: string | null
  supply_status: string | null
  linked_product_code: string | null
}

const pair = (r: { item_no: string; single_no: string }) =>
  JSON.stringify([r.item_no, r.single_no])
const sku = (v: string | null) => (v ?? '').trim().toUpperCase()

// Keep inventory mappings untouched; verify the actual external pair before
// automatically offering it for a new bundle. Missing evidence fails closed.
export function checkBundleSource(mappings: BundleMapping[], source: BundleSource[]) {
  const ledger = new Map(source.map(r => [pair(r), r]))
  const verified: BundleMapping[] = []
  const excluded = { missing: 0, changed: 0, inactiveOrIndirect: 0 }
  for (const mapping of mappings) {
    const row = ledger.get(pair(mapping))
    if (!row) { excluded.missing++; continue }
    if (!sku(mapping.sku) || sku(row.sku) !== sku(mapping.sku)) { excluded.changed++; continue }
    // Only source-verified single SKU components may be auto-generated.
    if (!/^[A-Z0-9]+_\d{2}_[A-Z0-9]+$/.test(sku(mapping.sku)) ||
      row.option_type !== '3' || !['1', '2'].includes(row.supply_status ?? '') || row.linked_product_code?.trim()) {
      excluded.inactiveOrIndirect++
      continue
    }
    verified.push(mapping)
  }
  return { mappings: verified, excluded }
}

// A failed or pending lookup must never fall back to old/partial bundle data.
export function isBundleLookupBlocked(groups: { lookupBlocked: boolean }[], loading: boolean) {
  return loading || groups.some(group => group.lookupBlocked)
}
