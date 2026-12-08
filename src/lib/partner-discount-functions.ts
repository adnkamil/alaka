import { createServerFn } from '@tanstack/react-start'
import { and, eq } from 'drizzle-orm'
import { z } from 'zod'
import {
  MAX_DISCOUNT_TIERS,
  sortDiscountTiers,
  validateDiscountTiers,
} from './invoice-discount'
import type { DiscountTier } from './invoice-discount'
import { requirePartner } from './partner-auth'
import { partnerOwnsEvent } from './partner-event-queries'

/**
 * Jenjang diskon tagihan per event. SETIAP handler wajib `requirePartner()` +
 * cek kepemilikan event. Bebas diubah kapan saja: tagihan yang sudah terbit
 * menyimpan salinan jenjang yang dipakai, jadi tidak ikut berubah.
 */

const idSchema = z.uuid()
const rupiah = z.number().int().positive().max(999_999_999_999)

const tierSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('percent'),
    minSubtotal: rupiah,
    percent: z.number().positive().max(100),
    maxDiscount: rupiah.nullable(),
  }),
  z.object({
    type: z.literal('fixed'),
    minSubtotal: rupiah,
    amount: rupiah,
  }),
])

/** Isian jenjang dari form. Aturan isian dicek ulang dengan `validateDiscountTiers`. */
export const discountTiersSchema = z.array(tierSchema).max(MAX_DISCOUNT_TIERS)

export const getPartnerDiscountTiers = createServerFn({ method: 'GET' })
  .validator(z.object({ calendarEventId: idSchema }))
  .handler(async ({ data }): Promise<Array<DiscountTier>> => {
    const partner = await requirePartner()
    if (!(await partnerOwnsEvent(partner.id, data.calendarEventId))) {
      throw new Error('Event tidak ditemukan')
    }
    const { db } = await import('../db')
    const { calendarEvents } = await import('../db/schema')
    const row = await db
      .select({ tiers: calendarEvents.discountTiers })
      .from(calendarEvents)
      .where(eq(calendarEvents.id, data.calendarEventId))
      .then((rows) => rows.at(0))
    return sortDiscountTiers(row?.tiers ?? [])
  })

export const setPartnerDiscountTiers = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      calendarEventId: idSchema,
      tiers: discountTiersSchema,
    }),
  )
  .handler(async ({ data }): Promise<Array<DiscountTier>> => {
    const partner = await requirePartner()
    if (!(await partnerOwnsEvent(partner.id, data.calendarEventId))) {
      throw new Error('Event tidak ditemukan')
    }
    const problem = validateDiscountTiers(data.tiers)
    if (problem) throw new Error(problem.message)
    const tiers = sortDiscountTiers(data.tiers)
    const { db } = await import('../db')
    const { calendarEvents } = await import('../db/schema')
    await db
      .update(calendarEvents)
      .set({ discountTiers: tiers, updatedAt: new Date() })
      .where(
        and(
          eq(calendarEvents.id, data.calendarEventId),
          eq(calendarEvents.partnerId, partner.id),
        ),
      )
    return tiers
  })
