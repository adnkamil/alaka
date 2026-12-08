// Harga satu submit: pcs dipaketkan menurut aturan partner (FIFO), sisanya
// satuan. Dipakai halaman cek partner (langsung saat isian "Dapat" berubah) dan
// halaman submit jastiper, dengan harga dan aturan yang dibekukan saat submit.
// Logika murni, aman di browser.
import { poolSinglesIntoBundles } from './partner-invoice-pooling'
import type { PoolRule, PoolSingle } from './partner-invoice-pooling'
import { itemPriceRows, itemPricesOf } from './invoice-item-prices'
import type { ItemPrices } from './invoice-item-prices'

/** Aturan paket yang dibekukan di submit. Bentuknya sama dengan aturan aktif. */
export type FrozenPoolRule = PoolRule

/** Harga satu varian di satu submit (dibekukan, atau terbaru untuk submit lama). */
export type SubmissionVariantPrice = {
  productId: string
  size: string | null
  price: number
}

/** Satu baris barang (satuan atau isi paket) untuk dihitung harganya. */
export type PricingRow = {
  /** Id barang satuan atau id isi paket. */
  id: string
  label: string
  /** Pcs yang dihitung. Baris dengan 0 pcs dilewati. */
  qty: number
  /** Null = barang tidak terhubung ke katalog partner, tidak ikut dihitung. */
  price: SubmissionVariantPrice | null
  addedAt: Date
}

export type SubmissionPricing = {
  prices: ItemPrices
  /** Total submit: harga paket + sisa satuan. */
  amount: number
}

/** Paketkan pcs satu submit dengan aturan dan harga yang diberikan. */
export function priceSubmission(
  rows: Array<PricingRow>,
  rules: Array<PoolRule>,
): SubmissionPricing {
  const singles: Array<PoolSingle> = []
  for (const r of rows) {
    if (!r.price || r.qty <= 0) continue
    singles.push({
      itemId: r.id,
      submissionId: '',
      label: r.label,
      productId: r.price.productId,
      size: r.price.size,
      qty: r.qty,
      unitPrice: r.price.price,
      addedAt: r.addedAt,
    })
  }
  const pool = poolSinglesIntoBundles(singles, rules)
  const lines = singles.map((s) => {
    const qty = s.qty - (pool.consumed.get(s.itemId) ?? 0)
    return {
      submissionId: '',
      kind: 'satuan' as const,
      qty,
      unitPrice: s.unitPrice,
      itemId: s.itemId,
    }
  })
  const amount =
    pool.bundles.reduce((n, b) => n + b.bundlePrice, 0) +
    lines.reduce((n, l) => n + Math.max(0, l.qty) * l.unitPrice, 0)
  return {
    prices: itemPricesOf(itemPriceRows(lines, pool.bundles)),
    amount,
  }
}

/** Satu bagian harga barang: paket atau satuan. */
export type RowPricePart =
  | { kind: 'paket'; qty: number; bundlePrice: number; bundlePcs: number; ruleName: string }
  | { kind: 'satuan'; qty: number; unitPrice: number }

/**
 * Rincian harga satu atau beberapa baris barang (mis. baris gabungan satu
 * varian): bagian paket per aturan dan sisa satuan, beserta totalnya. Harga
 * paket dibagi rata per pcs.
 */
export function rowPriceParts(
  ids: Array<string>,
  totalQty: number,
  prices: ItemPrices,
  fallbackUnitPrice: number | null,
): { parts: Array<RowPricePart>; total: number | null } {
  const parts: Array<RowPricePart> = []
  const paket = new Map<string, Extract<RowPricePart, { kind: 'paket' }>>()
  let paketQty = 0
  let unitPrice: number | null = null
  for (const id of ids) {
    for (const u of prices.paketByItem[id] ?? []) {
      const key = `${u.ruleName}\u0000${u.bundlePrice}\u0000${u.bundlePcs}`
      const cur = paket.get(key)
      if (cur) cur.qty += u.qty
      else
        paket.set(key, {
          kind: 'paket',
          qty: u.qty,
          bundlePrice: u.bundlePrice,
          bundlePcs: u.bundlePcs,
          ruleName: u.ruleName,
        })
      paketQty += u.qty
    }
    unitPrice ??= prices.unitPriceByItem[id] ?? null
  }
  parts.push(...paket.values())
  const satuanQty = totalQty - paketQty
  unitPrice ??= fallbackUnitPrice
  if (satuanQty > 0 && unitPrice !== null) {
    parts.push({ kind: 'satuan', qty: satuanQty, unitPrice })
  }
  if (parts.length === 0) return { parts, total: null }
  const total = parts.reduce(
    (n, p) =>
      n +
      (p.kind === 'satuan'
        ? p.qty * p.unitPrice
        : p.bundlePcs > 0
          ? Math.round((p.qty * p.bundlePrice) / p.bundlePcs)
          : 0),
    0,
  )
  return { parts, total }
}
