/** Set quantities are measured in sellable bundles, not individual pieces.
 * Every occurrence of a physical SKU consumes one unit of its shared pool.
 * Equal mode keeps the existing even allocation; partner mode keeps the existing
 * partner-stock proportional allocation. Unallocated units are distributed in
 * stable displayed order, never exceeding the remaining physical inventory.
 */
export type StockComponent = {
  itemNo: string
  singleNo: string
  modelName: string
  colorCode: string
  size: string
  stockQty: string
}

function normalizeNumber(value: string) {
  const text = value.trim().toUpperCase()
  return /^\d+$/.test(text) ? text.replace(/^0+(?=\d)/, '') : text
}

export function stockComponentKey(row: StockComponent) {
  const size = row.size.trim().toUpperCase()
  return JSON.stringify([row.modelName.trim().toUpperCase(), normalizeNumber(row.colorCode),
    size === 'FREE' ? 'F' : normalizeNumber(size)])
}

function pairKey(row: StockComponent) {
  return JSON.stringify([normalizeNumber(row.itemNo), normalizeNumber(row.singleNo)])
}

function quantity(row: StockComponent) {
  const n = Number(row.stockQty.replaceAll(',', '').trim())
  return Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), Number.MAX_SAFE_INTEGER) : 0
}

type Mode = 'equal' | 'partner'
type Ingredient = { key: string; count: number; weight: number }

export function allocateBundleStock(combinations: readonly (readonly StockComponent[])[], mode: Mode): number[] {
  const stock = new Map<string, number>()
  const pairs = new Map<string, Set<string>>()
  for (const rows of combinations) {
    for (const row of rows) {
      const key = stockComponentKey(row)
      // Repeated inputs represent the same stock, not independent quantities.
      stock.set(key, Math.min(stock.get(key) ?? Number.MAX_SAFE_INTEGER, quantity(row)))
      const pair = pairKey(row)
      const keys = pairs.get(pair) ?? new Set<string>()
      keys.add(key)
      pairs.set(pair, keys)
    }
  }
  // Contradictory identifiers are unsafe. Do not allocate either interpretation.
  for (const keys of pairs.values()) {
    if (keys.size > 1) for (const key of keys) stock.set(key, 0)
  }

  const ingredients = combinations.map(rows => {
    const result = new Map<string, Ingredient>()
    const keys = rows.map(stockComponentKey)
    const total = keys.reduce((sum, key) => sum + (stock.get(key) ?? 0), 0)
    for (const key of keys) {
      const entry = result.get(key) ?? { key, count: 0, weight: 0 }
      entry.count++
      entry.weight += mode === 'equal' ? 1 : Math.max(0, total - (stock.get(key) ?? 0))
      result.set(key, entry)
    }
    return [...result.values()]
  })

  const feasible = ingredients.map(parts => parts.length > 0 &&
    parts.every(p => (stock.get(p.key) ?? 0) >= p.count))
  let active = feasible.slice()
  let proposed = ingredients.map(() => 0)
  // Equal allocation: iteratively remove zero-share combinations if there are
  // positive survivors. Only those survivors share the next denominator.
  for (;;) {
    const totals = new Map<string, number>()
    ingredients.forEach((parts, i) => {
      if (!active[i]) return
      for (const p of parts) totals.set(p.key, (totals.get(p.key) ?? 0) + p.weight)
    })
    proposed = ingredients.map((parts, i) => {
      if (!active[i]) return 0
      return Math.min(...parts.map(p => {
        const totalWeight = totals.get(p.key) ?? 0
        return totalWeight > 0
          ? Math.floor(((stock.get(p.key) ?? 0) / p.count) * (p.weight / totalWeight))
          : 0
      }))
    })
    if (mode !== 'equal') break
    const next = active.map((v, i) => v && proposed[i] > 0)
    if (!next.some(Boolean) || next.every((v, i) => v === active[i])) break
    active = next
  }

  const remaining = new Map(stock)
  const result = ingredients.map(() => 0)
  const capacity = (parts: Ingredient[]) => parts.length
    ? Math.min(...parts.map(p => Math.floor((remaining.get(p.key) ?? 0) / p.count))) : 0
  function assign(i: number, desired: number) {
    const parts = ingredients[i]
    const count = Math.max(0, Math.min(desired, capacity(parts)))
    result[i] += count
    for (const p of parts) remaining.set(p.key, (remaining.get(p.key) ?? 0) - count * p.count)
  }
  proposed.forEach((n, i) => assign(i, n))
  // Stable residual allocation avoids rounding dropping an otherwise sellable set.
  // Priority is the existing output order, not a new demand/sales ranking.
  ingredients.forEach((parts, i) => {
    if (feasible[i]) assign(i, capacity(parts))
  })
  return result
}
