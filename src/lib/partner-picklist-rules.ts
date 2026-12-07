// Rekap  Orderan untuk partner, murni tanpa `db`. Input: baris barang satuan dan
// komponen bundle yang sudah dikumpulkan dari database.

export type PicklistSourceRow = {
  productName: string
  size: string | null
  variation: string | null
  brandName: string
  qty: number
  /** true = baris ini sudah disetujui (disediakan) partner. */
  provided: boolean
}

export type PicklistRow = {
  productName: string
  size: string | null
  variation: string | null
  /** Qty yang diminta semua jastiper. */
  requested: number
  /** Qty yang sudah disetujui (disediakan) partner. */
  provided: number
  /** Nama jastiper yang memesan barang ini, urut abjad. */
  jastipers: Array<string>
}

/**
 * Jumlahkan qty per produk, ukuran, dan variasi, tanpa membedakan satuan atau
 * paket. Hasilnya diurutkan supaya mudah dibaca saat menyiapkan barang.
 */
export function buildPicklist(rows: Array<PicklistSourceRow>): Array<PicklistRow> {
  const map = new Map<string, PicklistRow>()
  for (const row of rows) {
    if (row.qty <= 0) continue

    const key = [row.productName, row.size ?? '', row.variation ?? ''].join('\u0001')
    let entry = map.get(key)
    if (!entry) {
      entry = {
        productName: row.productName,
        size: row.size,
        variation: row.variation,
        requested: 0,
        provided: 0,
        jastipers: [],
      }
      map.set(key, entry)
    }
    entry.requested += row.qty
    if (row.provided) entry.provided += row.qty
    if (!entry.jastipers.includes(row.brandName)) entry.jastipers.push(row.brandName)
  }

  return [...map.values()]
    .map((e) => ({ ...e, jastipers: e.jastipers.sort((a, b) => a.localeCompare(b)) }))
    .sort(
      (a, b) =>
        a.productName.localeCompare(b.productName) ||
        (a.variation ?? '').localeCompare(b.variation ?? '', 'id') ||
        (a.size ?? '').localeCompare(b.size ?? '', 'id'),
    )
}
