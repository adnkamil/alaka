// Harga per barang untuk kolom harga di halaman cek partner: dari hasil
// pemaketan (submit belum ditagih) atau dari snapshot tagihan (sudah ditagih).
// Logika murni, tanpa database.
import type { PaketUse } from './partner-review-merge'

/** Satu baris snapshot harga per barang di tagihan. */
export type ItemPriceRow = {
  itemId: string
  submissionId: string
  kind: 'satuan' | 'paket'
  qty: number
  /** Satuan: harga per pcs. Paket: harga satu paket. */
  unitPrice: number
  ruleName: string | null
  bundlePcs: number | null
}

/** Harga barang yang dipakai `mergeReviewedRows`. */
export type ItemPrices = {
  /** Barang -> paket tempat pcs-nya masuk. Sisa pcs ditagih satuan. */
  paketByItem: Record<string, Array<PaketUse>>
  /** Barang -> harga satuan per pcs. Kalau tidak ada, dipakai harga katalog. */
  unitPriceByItem: Record<string, number>
}

type BundleLike = {
  ruleName: string
  bundlePrice: number
  parts: Array<{ itemId: string; submissionId: string; qty: number }>
}

type LineLike = {
  submissionId: string
  kind: 'satuan' | 'paket'
  qty: number
  unitPrice: number
  itemId?: string
}

/**
 * Baris snapshot per barang dari hasil pemaketan: sisa satuan tiap barang dan
 * bagian tiap barang di paket yang terbentuk.
 */
export function itemPriceRows(
  lines: Array<LineLike>,
  bundles: Array<BundleLike>,
): Array<ItemPriceRow> {
  const result: Array<ItemPriceRow> = []
  for (const l of lines) {
    if (l.kind !== 'satuan' || !l.itemId || l.qty <= 0) continue
    result.push({
      itemId: l.itemId,
      submissionId: l.submissionId,
      kind: 'satuan',
      qty: l.qty,
      unitPrice: l.unitPrice,
      ruleName: null,
      bundlePcs: null,
    })
  }
  for (const bundle of bundles) {
    const bundlePcs = bundle.parts.reduce((n, p) => n + p.qty, 0)
    for (const part of bundle.parts) {
      result.push({
        itemId: part.itemId,
        submissionId: part.submissionId,
        kind: 'paket',
        qty: part.qty,
        unitPrice: bundle.bundlePrice,
        ruleName: bundle.ruleName,
        bundlePcs,
      })
    }
  }
  return result
}

/**
 * Kumpulkan baris per barang jadi peta harga. Paket dengan aturan dan harga
 * sama digabung per barang.
 */
export function itemPricesOf(
  rows: Array<ItemPriceRow>,
  into: ItemPrices = { paketByItem: {}, unitPriceByItem: {} },
): ItemPrices {
  for (const r of rows) {
    if (r.kind === 'satuan') {
      into.unitPriceByItem[r.itemId] ??= r.unitPrice
      continue
    }
    const uses = (into.paketByItem[r.itemId] ??= [])
    const ruleName = r.ruleName ?? ''
    const same = uses.find(
      (u) => u.ruleName === ruleName && u.bundlePrice === r.unitPrice,
    )
    if (same) same.qty += r.qty
    else
      uses.push({
        ruleName,
        bundlePrice: r.unitPrice,
        bundlePcs: r.bundlePcs ?? 0,
        qty: r.qty,
      })
  }
  return into
}
