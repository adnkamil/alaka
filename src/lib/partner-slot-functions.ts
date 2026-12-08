import { createServerFn } from '@tanstack/react-start'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { requirePartner } from './partner-auth'
import { partnerOwnsEvent } from './partner-event-queries'

/**
 * Server function alur slot sisi partner. SETIAP handler wajib
 * `requirePartner()` + cek kepemilikan event. Partner tidak pernah menerima
 * nama pemesan atau harga jual: pengecekan dilakukan per varian.
 */

const idSchema = z.uuid()
const dateTimeLocal = z.string().max(16)

/**
 * Isian slot dari form Buat / Ubah event: waktu jam dinding WIB (kosong = tanpa
 * slot) + minimal pembelian.
 */
export const slotWindowInputSchema = z.object({
  opensAt: dateTimeLocal,
  closesAt: dateTimeLocal,
  minPurchase: z.number().int().positive().max(999_999_999_999).nullable(),
})

/** Pengaturan slot event ini (null = belum diatur). */
export const getPartnerSlotWindow = createServerFn({ method: 'GET' })
  .validator(z.object({ calendarEventId: idSchema }))
  .handler(async ({ data }) => {
    const partner = await requirePartner()
    if (!(await partnerOwnsEvent(partner.id, data.calendarEventId))) {
      throw new Error('Event tidak ditemukan')
    }
    const { db } = await import('../db')
    const { calendarEvents } = await import('../db/schema')
    const rows = await db
      .select({
        opensAt: calendarEvents.slotOpensAt,
        closesAt: calendarEvents.slotClosesAt,
        minPurchase: calendarEvents.minPurchaseAmount,
      })
      .from(calendarEvents)
      .where(eq(calendarEvents.id, data.calendarEventId))
    const row = rows.at(0)
    return {
      opensAt: row?.opensAt ?? null,
      closesAt: row?.closesAt ?? null,
      minPurchase: row?.minPurchase ? Number(row.minPurchase) : null,
    }
  })

/** Antrean jastiper berurutan sesuai urutan submit, lengkap dengan statusnya. */
export const getPartnerSlotQueue = createServerFn({ method: 'GET' })
  .validator(z.object({ calendarEventId: idSchema }))
  .handler(async ({ data }) => {
    const partner = await requirePartner()
    if (!(await partnerOwnsEvent(partner.id, data.calendarEventId))) {
      throw new Error('Event tidak ditemukan')
    }
    const { db } = await import('../db')
    const { listSlotQueue } = await import('./event-slot-queries')
    return db.transaction(async (tx) => {
      return listSlotQueue(tx, data.calendarEventId, new Date())
    })
  })
