import type { ReviewRow } from './submit-review-queries'
import type { RowPricePart } from './submission-pricing'

export type MergedReviewStatus =
  | 'disetujui'
  | 'sebagian'
  | 'ditolak'
  | 'dibatalkan'

/** Pcs satu barang yang masuk satu paket saat ditagih. */
export type PaketUse = {
  ruleName: string
  /** Harga satu paket. */
  bundlePrice: number
  /** Jumlah pcs dalam satu paket. */
  bundlePcs: number
  /** Pcs barang ini di dalam paket jenis tersebut. */
  qty: number
}

export type MergedReviewRow = {
  key: string
  productName: string
  size: string | null
  variation: string | null
  /** Total pcs yang diminta (satuan + komponen paket). */
  requested: number
  /** Total pcs yang disetujui. */
  approved: number
  status: MergedReviewStatus
  /**
   * Rincian harga pcs disetujui: bagian paket (per aturan) lalu sisa satuan.
   * Kosong = belum ada harga atau tidak ada pcs disetujui.
   */
  priceParts: Array<RowPricePart>
  /**
   * Total harga baris ini: satuan = pcs × harga, paket = pcs × harga paket ÷
   * pcs per paket (harga paket dibagi rata per pcs, dibulatkan ke rupiah).
   * Null = belum ada harga.
   */
  total: number | null
  /** Stok varian saat ini (live). Null = barang tidak terhubung ke katalog. */
  stock: number | null
  /** Baris asli yang disetujui untuk varian ini, untuk tombol batalkan. */
  cancelTargets: Array<{ kind: 'satuan' | 'komponen'; id: string }>
}

function statusOf(
  requested: number,
  approved: number,
  rejected: number,
): MergedReviewStatus {
  if (approved === requested) return 'disetujui'
  if (approved > 0) return 'sebagian'
  return rejected > 0 ? 'ditolak' : 'dibatalkan'
}

/**
 * Gabungkan baris satuan dan komponen paket yang produk, ukuran, dan variasinya
 * sama jadi satu baris per varian, sama seperti saat masih dicek. Hanya untuk
 * submit yang sudah selesai dicek, jadi tidak ada baris `pengajuan`. Urutan
 * kemunculan pertama dipertahankan.
 *
 * Kalau `paketByItem` diberikan, pcs yang masuk paket jadi bagian harga paket
 * dan sisanya bagian satuan, keduanya di baris yang sama. Tanpa itu, harga
 * dikosongkan.
 * `unitPriceByItem` mengganti harga satuan katalog per barang, untuk submit
 * yang sudah ditagih (harga snapshot tagihan).
 */
export function mergeReviewedRows(
  rows: Array<ReviewRow>,
  paketByItem?: Record<string, Array<PaketUse>>,
  unitPriceByItem?: Record<string, number>,
): Array<MergedReviewRow> {
  const groups = new Map<
    string,
    {
      first: ReviewRow
      requested: number
      approved: number
      rejected: number
      unitPrice: number | null
      snapshotPrice: boolean
      paket: Map<string, PaketUse>
      approvedRows: Array<{ kind: 'satuan' | 'komponen'; id: string }>
    }
  >()
  for (const r of rows) {
    const key = [r.productName, r.size ?? '', r.variation ?? ''].join('\u0000')
    let g = groups.get(key)
    if (!g) {
      g = {
        first: r,
        requested: 0,
        approved: 0,
        rejected: 0,
        unitPrice: null,
        snapshotPrice: false,
        paket: new Map(),
        approvedRows: [],
      }
      groups.set(key, g)
    }
    g.requested += r.qty
    if (r.status === 'disetujui') {
      g.approved += r.qty
      g.approvedRows.push({ kind: r.kind, id: r.id })
      // Harga snapshot menang atas harga katalog dari barang mana pun di grup.
      const snap = unitPriceByItem?.[r.id]
      if (snap !== undefined && !g.snapshotPrice) {
        g.unitPrice = snap
        g.snapshotPrice = true
      }
      g.unitPrice ??= r.unitPrice
      for (const use of paketByItem?.[r.id] ?? []) {
        const k = `${use.ruleName}\u0000${use.bundlePrice}`
        const cur = g.paket.get(k)
        if (cur) cur.qty += use.qty
        else g.paket.set(k, { ...use })
      }
    } else if (r.status === 'disanggah') g.rejected += r.qty
  }

  const result: Array<MergedReviewRow> = []
  for (const [key, g] of groups) {
    const paket = [...g.paket.values()]
    const paketQty = paket.reduce((n, u) => n + u.qty, 0)
    const satuanQty = g.approved - paketQty
    const priceParts: Array<RowPricePart> = paketByItem
      ? [
          ...paket.map(
            (u): RowPricePart => ({
              kind: 'paket',
              qty: u.qty,
              bundlePrice: u.bundlePrice,
              bundlePcs: u.bundlePcs,
              ruleName: u.ruleName,
            }),
          ),
          ...(satuanQty > 0 && g.unitPrice !== null
            ? [
                {
                  kind: 'satuan' as const,
                  qty: satuanQty,
                  unitPrice: g.unitPrice,
                },
              ]
            : []),
        ]
      : []
    const total =
      priceParts.length === 0
        ? null
        : priceParts.reduce(
            (n, p) =>
              n +
              (p.kind === 'satuan'
                ? p.qty * p.unitPrice
                : p.bundlePcs > 0
                  ? Math.round((p.qty * p.bundlePrice) / p.bundlePcs)
                  : 0),
            0,
          )
    result.push({
      key,
      productName: g.first.productName,
      size: g.first.size,
      variation: g.first.variation,
      requested: g.requested,
      approved: g.approved,
      status: statusOf(g.requested, g.approved, g.rejected),
      priceParts,
      total,
      stock: g.first.stock,
      cancelTargets: g.approvedRows,
    })
  }
  return result
}
