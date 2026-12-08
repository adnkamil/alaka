import { createServerFn } from '@tanstack/react-start'
import { and, eq, min } from 'drizzle-orm'
import { z } from 'zod'
import { parseSlotWindowInput, validateSlotChange } from './event-slot'
import { validateMinPurchaseChange } from './min-purchase'
import { requirePartner } from './partner-auth'
import { partnerOwnsEvent } from './partner-event-queries'

/**
 * Server function alur slot sisi partner. SETIAP handler wajib
 * `requirePartner()` + cek kepemilikan event. Partner tidak pernah menerima
 * nama pemesan atau harga jual: pengecekan dilakukan per varian.
 */

const idSchema = z.uuid()
const dateTimeLocal = z.string().max(16)

/** Isian slot dari form: waktu jam dinding WIB (kosong = tanpa slot) + minimal pembelian. */
export const slotWindowInputSchema = z.object({
  opensAt: dateTimeLocal,
  closesAt: dateTimeLocal,
  minPurchase: z.number().int().positive().max(999_999_999_999).nullable(),
})

/** Waktu buka dan tutup slot (jam dinding WIB, format datetime-local). Kosong keduanya = alur lama. */
export const setPartnerSlotWindow = createServerFn({ method: 'POST' })
  .validator(slotWindowInputSchema.extend({ calendarEventId: idSchema }))
  .handler(async ({ data }) => {
    const partner = await requirePartner()
    if (!(await partnerOwnsEvent(partner.id, data.calendarEventId))) {
      throw new Error('Event tidak ditemukan')
    }
    const { opensAt, closesAt } = parseSlotWindowInput(data)

    const { db } = await import('../db')
    const { calendarEvents, events } = await import('../db/schema')
    const [current, firstSubmit] = await Promise.all([
      db
        .select({
          opensAt: calendarEvents.slotOpensAt,
          closesAt: calendarEvents.slotClosesAt,
          minPurchase: calendarEvents.minPurchaseAmount,
          name: calendarEvents.name,
        })
        .from(calendarEvents)
        .where(eq(calendarEvents.id, data.calendarEventId))
        .then((rows) => rows.at(0)),
      db
        .select({ at: min(events.submittedAt) })
        .from(events)
        .where(eq(events.calendarEventId, data.calendarEventId))
        .then((rows) => rows.at(0)),
    ])
    const changeProblem = validateSlotChange({
      current: {
        opensAt: current?.opensAt ?? null,
        closesAt: current?.closesAt ?? null,
      },
      next: { opensAt, closesAt },
      earliestSubmittedAt: firstSubmit?.at ?? null,
    })
    if (changeProblem) throw new Error(changeProblem)
    const storedMin = current?.minPurchase ?? null
    const minProblem = validateMinPurchaseChange({
      current: storedMin === null ? null : Number(storedMin),
      next: data.minPurchase,
      storedOpensAt: current?.opensAt ?? null,
      now: new Date(),
    })
    if (minProblem) throw new Error(minProblem)
    await db
      .update(calendarEvents)
      .set({
        slotOpensAt: opensAt,
        slotClosesAt: closesAt,
        minPurchaseAmount:
          data.minPurchase === null ? null : String(data.minPurchase),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(calendarEvents.id, data.calendarEventId),
          eq(calendarEvents.partnerId, partner.id),
        ),
      )
    // Minimal hanya berlaku di event beralur slot, jadi perubahan tanpa slot
    // tidak diberitahukan.
    if (opensAt !== null && current) {
      const { notifyMinPurchaseChanged } =
        await import('./slot-notification-queries')
      await notifyMinPurchaseChanged({
        calendarEventId: data.calendarEventId,
        eventName: current.name,
        previous: storedMin === null ? null : Number(storedMin),
        next: data.minPurchase,
      }).catch((err) =>
        console.error('[notifikasi] minimal pembelian gagal', err),
      )
    }
    return { opensAt, closesAt }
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
