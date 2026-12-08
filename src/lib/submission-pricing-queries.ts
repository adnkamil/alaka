// Harga dan aturan paket yang dibekukan per submit (server-only, menerima `tx`).
// Logika pemaketannya ada di `submission-pricing.ts`.
import { and, eq, inArray, isNotNull } from 'drizzle-orm'
import {
  eventSubmissions,
  itemComponents,
  items,
  submissionPrices,
} from '../db/schema'
import { loadActiveRules } from './invoice-pooling-queries'
import { loadVariantInfo } from './partner-paket-queries'
import type { OrderTx } from './order-status-queries'
import type { PoolRule } from './partner-invoice-pooling'
import type { SubmissionVariantPrice } from './submission-pricing'

/** Harga dan aturan untuk menghitung satu submit. */
export type SubmissionPricingSource = {
  /** True = dibekukan saat submit. False = submit lama, memakai harga terbaru. */
  frozen: boolean
  rules: Array<PoolRule>
  /** Varian -> harga. Varian yang tidak ada di sini tidak ikut dihitung. */
  variants: Map<string, SubmissionVariantPrice>
}

async function variantIdsOf(
  tx: OrderTx,
  submissionIds: Array<string>,
): Promise<Array<{ submissionId: string; variantId: string }>> {
  if (submissionIds.length === 0) return []
  const satuan = await tx
    .select({ submissionId: items.submissionId, variantId: items.partnerVariantId })
    .from(items)
    .where(
      and(
        inArray(items.submissionId, submissionIds),
        isNotNull(items.partnerVariantId),
      ),
    )
  const comps = await tx
    .select({
      submissionId: itemComponents.submissionId,
      variantId: itemComponents.partnerVariantId,
    })
    .from(itemComponents)
    .where(
      and(
        inArray(itemComponents.submissionId, submissionIds),
        isNotNull(itemComponents.partnerVariantId),
      ),
    )
  return [...satuan, ...comps].flatMap((r) =>
    r.submissionId && r.variantId
      ? [{ submissionId: r.submissionId, variantId: r.variantId }]
      : [],
  )
}

/**
 * Bekukan harga submit: aturan paket aktif partner (kalau belum dibekukan) dan
 * harga tiap varian yang belum tercatat. Dipanggil saat submit dan saat
 * pengganti dikirim. Submit lama yang aturannya belum dibekukan tidak mulai
 * dibekukan saat pengganti dikirim (`startIfMissing` false), supaya barang
 * lamanya tidak tiba-tiba berganti harga.
 */
export async function freezeSubmissionPricing(
  tx: OrderTx,
  input: { submissionId: string; partnerId: string; startIfMissing: boolean },
): Promise<void> {
  const sub = await tx
    .select({ rules: eventSubmissions.pricingRules })
    .from(eventSubmissions)
    .where(eq(eventSubmissions.id, input.submissionId))
    .then((rows) => rows.at(0))
  if (!sub) return
  if (sub.rules === null) {
    if (!input.startIfMissing) return
    await tx
      .update(eventSubmissions)
      .set({ pricingRules: await loadActiveRules(tx, input.partnerId) })
      .where(eq(eventSubmissions.id, input.submissionId))
  }

  const variantIds = [
    ...new Set(
      (await variantIdsOf(tx, [input.submissionId])).map((r) => r.variantId),
    ),
  ]
  const info = await loadVariantInfo(tx, variantIds)
  const values = [...info].map(([variantId, v]) => ({
    submissionId: input.submissionId,
    partnerVariantId: variantId,
    partnerProductId: v.productId,
    size: v.size,
    price: v.price.toFixed(2),
  }))
  if (values.length === 0) return
  // Varian yang sudah tercatat tetap memakai harga lamanya.
  await tx
    .insert(submissionPrices)
    .values(values)
    .onConflictDoNothing({
      target: [submissionPrices.submissionId, submissionPrices.partnerVariantId],
    })
}

/**
 * Harga dan aturan tiap submit: yang dibekukan, atau harga dan aturan terbaru
 * untuk submit lama. `partnerId` dipakai untuk aturan terbaru.
 */
export async function loadSubmissionPricing(
  tx: OrderTx,
  submissionIds: Array<string>,
  partnerId: string,
): Promise<Map<string, SubmissionPricingSource>> {
  const result = new Map<string, SubmissionPricingSource>()
  const ids = [...new Set(submissionIds)]
  if (ids.length === 0) return result

  const subs = await tx
    .select({ id: eventSubmissions.id, rules: eventSubmissions.pricingRules })
    .from(eventSubmissions)
    .where(inArray(eventSubmissions.id, ids))
  const frozenIds = subs.filter((s) => s.rules !== null).map((s) => s.id)
  const frozenRows = frozenIds.length
    ? await tx
        .select()
        .from(submissionPrices)
        .where(inArray(submissionPrices.submissionId, frozenIds))
    : []

  const legacy = subs.filter((s) => s.rules === null).map((s) => s.id)
  let liveRules: Array<PoolRule> = []
  let liveVariants = new Map<string, SubmissionVariantPrice>()
  if (legacy.length > 0) {
    liveRules = await loadActiveRules(tx, partnerId)
    const info = await loadVariantInfo(
      tx,
      (await variantIdsOf(tx, legacy)).map((r) => r.variantId),
    )
    liveVariants = new Map(
      [...info].map(([id, v]) => [
        id,
        { productId: v.productId, size: v.size, price: v.price },
      ]),
    )
  }

  for (const s of subs) {
    if (s.rules === null) {
      result.set(s.id, { frozen: false, rules: liveRules, variants: liveVariants })
      continue
    }
    const variants = new Map<string, SubmissionVariantPrice>()
    for (const r of frozenRows) {
      if (r.submissionId !== s.id) continue
      variants.set(r.partnerVariantId, {
        productId: r.partnerProductId,
        size: r.size,
        price: Number(r.price),
      })
    }
    result.set(s.id, { frozen: true, rules: s.rules, variants })
  }
  return result
}
