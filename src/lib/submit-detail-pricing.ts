// Harga per submit (server-only, menerima `tx`). Satu-satunya sumber "harga
// submit" yang dilihat jastiper (halaman submit) dan partner (daftar submit),
// supaya angkanya selalu sama.
import { and, eq, inArray } from 'drizzle-orm'
import { itemComponents, items } from '../db/schema'
import { itemPricesOf } from './invoice-item-prices'
import type { ItemPrices } from './invoice-item-prices'
import {
  loadActiveInvoiceBySubmission,
  loadInvoicedAmountBySubmission,
  loadInvoicedItemPrices,
} from './invoice-queries'
import { partnerItemName, variantLabel } from './partner-item-label'
import { priceSubmission } from './submission-pricing'
import type { PricingRow } from './submission-pricing'
import { loadSubmissionPricing } from './submission-pricing-queries'
import type { OrderTx } from './order-status-queries'

export type SubmitPrice = {
  /** `tagihan` = angka di tagihan aktif, `perkiraan` = bisa berubah sampai ditagih. */
  source: 'tagihan' | 'perkiraan'
  amount: number
  prices: ItemPrices
  /** Harga satuan barang untuk sisa pcs di luar paket. */
  unitPriceOf: (id: string) => number | null
}

/**
 * Harga tiap submit. Sudah ditagih: angka dan harga per barang di tagihannya.
 * Belum: pcs disetujui dan yang masih menunggu dicek dipaketkan dengan harga
 * dan aturan yang dibekukan saat submit (submit lama: harga terbaru). Pcs
 * ditolak dan dibatalkan tidak dihitung.
 */
export async function loadSubmitPrices(
  tx: OrderTx,
  submissionIds: Array<string>,
  partnerId: string,
): Promise<Map<string, SubmitPrice>> {
  const result = new Map<string, SubmitPrice>()
  const ids = [...new Set(submissionIds)]
  if (ids.length === 0) return result

  const active = await loadActiveInvoiceBySubmission(tx, ids)
  if (active.size > 0) {
    const amounts = await loadInvoicedAmountBySubmission(tx, active)
    // Tagihan lama tanpa harga per barang: hanya totalnya yang diketahui.
    const itemRows = await loadInvoicedItemPrices(tx, active)
    for (const id of active.keys()) {
      const prices = itemPricesOf(itemRows.filter((r) => r.submissionId === id))
      result.set(id, {
        source: 'tagihan',
        amount: amounts.get(id) ?? 0,
        prices,
        unitPriceOf: (itemId) => prices.unitPriceByItem[itemId] ?? null,
      })
    }
  }

  const open = ids.filter((id) => !active.has(id))
  if (open.length === 0) return result
  const pricing = await loadSubmissionPricing(tx, open, partnerId)
  const statuses = ['disetujui', 'pengajuan'] as const

  // Urutan dan bentuk baris sama dengan `loadSubmitBilling` (satuan dulu,
  // lalu isi paket; pcs isi = jumlah paket × qty isi), supaya hasil pemaketan
  // sama dengan tagihan yang nanti dibuat.
  const satuan = await tx
    .select({
      id: items.id,
      submissionId: items.submissionId,
      name: items.name,
      qty: items.qty,
      variantId: items.partnerVariantId,
      addedAt: items.createdAt,
    })
    .from(items)
    .where(
      and(
        inArray(items.submissionId, open),
        eq(items.isBundle, false),
        inArray(items.submitStatus, statuses),
      ),
    )
  const comps = await tx
    .select({
      id: itemComponents.id,
      submissionId: itemComponents.submissionId,
      productName: itemComponents.productName,
      size: itemComponents.size,
      variation: itemComponents.variation,
      qty: itemComponents.qty,
      bundleQty: items.qty,
      variantId: itemComponents.partnerVariantId,
      addedAt: itemComponents.addedAt,
    })
    .from(itemComponents)
    .innerJoin(items, eq(items.id, itemComponents.itemId))
    .where(
      and(
        inArray(itemComponents.submissionId, open),
        inArray(itemComponents.submitStatus, statuses),
      ),
    )

  const rowsBySub = new Map<string, Array<PricingRow & { variantId: string | null }>>()
  const push = (
    submissionId: string | null,
    row: Omit<PricingRow, 'price'> & { variantId: string | null },
  ) => {
    if (!submissionId) return
    const source = pricing.get(submissionId)
    const list = rowsBySub.get(submissionId) ?? []
    list.push({
      ...row,
      price: row.variantId ? (source?.variants.get(row.variantId) ?? null) : null,
    })
    rowsBySub.set(submissionId, list)
  }
  for (const r of satuan) {
    push(r.submissionId, {
      id: r.id,
      label: r.name,
      qty: r.qty,
      variantId: r.variantId,
      addedAt: r.addedAt,
    })
  }
  for (const c of comps) {
    push(c.submissionId, {
      id: c.id,
      label: partnerItemName(
        c.productName,
        variantLabel({ size: c.size, variation: c.variation }),
      ),
      qty: c.bundleQty * c.qty,
      variantId: c.variantId,
      addedAt: c.addedAt,
    })
  }

  for (const id of open) {
    const rows = rowsBySub.get(id) ?? []
    const { prices, amount } = priceSubmission(
      rows,
      pricing.get(id)?.rules ?? [],
    )
    const unitById = new Map(rows.map((r) => [r.id, r.price?.price ?? null]))
    result.set(id, {
      source: 'perkiraan',
      amount,
      prices,
      unitPriceOf: (itemId) => unitById.get(itemId) ?? null,
    })
  }
  return result
}
