import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { requirePartner } from './partner-auth'
import type {
  JastiperEventStat,
  PartnerJastiperRow,
} from './partner-jastiper-summary'

/**
 * Semua jastiper yang pernah ikut event milik partner yang login, satu baris
 * per jastiper dengan angka per event. `brandId` membatasi ke satu jastiper
 * (halaman detail); hasilnya kosong kalau jastiper itu tidak pernah ikut event
 * partner ini, jadi partner tidak bisa membuka brand lain dengan menebak id.
 * Yang dikirim hanya identitas brand dan angka dari sisi partner: tanpa
 * pemesan, harga jual, fee, atau status langganan.
 */
export const listPartnerJastipers = createServerFn({ method: 'GET' })
  .validator(z.object({ brandId: z.uuid().optional() }))
  .handler(async ({ data }): Promise<Array<PartnerJastiperRow>> => {
    const partner = await requirePartner()
    const { db } = await import('../db')
    const { and, eq, inArray, ne } = await import('drizzle-orm')
    const { brands, calendarEvents, eventSubmissions, events, invoices } =
      await import('../db/schema')

    const joined = await db
      .select({
        eventId: events.id,
        brandId: events.brandId,
        joinedAt: events.createdAt,
        calendarEventId: calendarEvents.id,
        eventName: calendarEvents.name,
        eventDate: calendarEvents.eventDate,
      })
      .from(events)
      .innerJoin(calendarEvents, eq(calendarEvents.id, events.calendarEventId))
      .where(
        and(
          eq(calendarEvents.partnerId, partner.id),
          data.brandId ? eq(events.brandId, data.brandId) : undefined,
        ),
      )
    if (joined.length === 0) return []

    const eventIds = joined.map((j) => j.eventId)
    const brandIds = [...new Set(joined.map((j) => j.brandId))]

    const [brandRows, submitRows, invoiceRows] = await Promise.all([
      db
        .select({
          id: brands.id,
          name: brands.name,
          waNumber: brands.waNumber,
          avatarUpdatedAt: brands.avatarUpdatedAt,
        })
        .from(brands)
        .where(inArray(brands.id, brandIds)),
      db
        .select({
          eventId: eventSubmissions.eventId,
        })
        .from(eventSubmissions)
        .where(inArray(eventSubmissions.eventId, eventIds)),
      db
        .select({
          eventId: invoices.eventId,
          status: invoices.status,
          totalAmount: invoices.totalAmount,
          totalPcs: invoices.totalPcs,
        })
        .from(invoices)
        .where(
          and(
            eq(invoices.partnerId, partner.id),
            inArray(invoices.eventId, eventIds),
            ne(invoices.status, 'dibatalkan'),
          ),
        ),
    ])

    const statByEvent = new Map<string, JastiperEventStat>()
    for (const j of joined) {
      statByEvent.set(j.eventId, {
        calendarEventId: j.calendarEventId,
        eventName: j.eventName,
        eventDate: j.eventDate,
        joinedAt: j.joinedAt,
        submitCount: 0,
        invoiceCount: 0,
        billedPcs: 0,
        billedAmount: 0,
        outstandingAmount: 0,
      })
    }
    for (const s of submitRows) {
      const st = statByEvent.get(s.eventId)
      if (!st) continue
      st.submitCount += 1
    }
    for (const inv of invoiceRows) {
      const st = statByEvent.get(inv.eventId)
      if (!st) continue
      const amount = Number(inv.totalAmount)
      st.invoiceCount += 1
      st.billedPcs += inv.totalPcs
      st.billedAmount += amount
      if (inv.status !== 'lunas') st.outstandingAmount += amount
    }

    const eventsByBrand = new Map<string, Array<JastiperEventStat>>()
    for (const j of joined) {
      const list = eventsByBrand.get(j.brandId) ?? []
      list.push(statByEvent.get(j.eventId)!)
      eventsByBrand.set(j.brandId, list)
    }

    return brandRows.map((b) => ({
      brandId: b.id,
      brandName: b.name ?? '',
      waNumber: b.waNumber,
      avatarUpdatedAt: b.avatarUpdatedAt?.toISOString() ?? null,
      events: (eventsByBrand.get(b.id) ?? []).sort((x, y) =>
        y.eventDate.localeCompare(x.eventDate),
      ),
    }))
  })
