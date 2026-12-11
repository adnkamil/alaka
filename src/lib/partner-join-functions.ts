import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { requirePartner } from './partner-auth'
import { partnerOwnsEvent } from './partner-event-queries'
import { joinCalendarEventForBrand } from './calendar-join-queries'
import { JOIN_CODE_ERRORS } from './join-code'
import {
  ensureJoinCode,
  getJoinRequest,
  listPendingJoinRequests,
  markJoinRequestDecided,
  notifyJoinRequestDecided,
  regenerateJoinCode,
} from './join-code-queries'

/**
 * Kode gabung dan permintaan bergabung event partner. SETIAP handler wajib
 * `requirePartner()` di baris pertama dan memastikan event milik partner itu.
 */

async function requireOwnEvent(calendarEventId: string) {
  const partner = await requirePartner()
  if (!(await partnerOwnsEvent(partner.id, calendarEventId))) {
    throw new Error('Event tidak ditemukan')
  }
  return partner
}

export const fetchPartnerJoinCode = createServerFn({ method: 'GET' })
  .validator(z.object({ id: z.uuid() }))
  .handler(async ({ data }) => {
    await requireOwnEvent(data.id)
    return { code: await ensureJoinCode(data.id) }
  })

export const regeneratePartnerJoinCode = createServerFn({ method: 'POST' })
  .validator(z.object({ id: z.uuid() }))
  .handler(async ({ data }) => {
    await requireOwnEvent(data.id)
    return { code: await regenerateJoinCode(data.id) }
  })

export const fetchPartnerJoinRequests = createServerFn({ method: 'GET' })
  .validator(z.object({ id: z.uuid() }))
  .handler(async ({ data }) => {
    await requireOwnEvent(data.id)
    return listPendingJoinRequests(data.id)
  })

/**
 * Setujui: brand langsung ikut event (event belanjanya dibuat atas nama akun
 * yang meminta). Tolak: permintaan ditutup. Keduanya mengabari jastiper.
 */
export const decidePartnerJoinRequest = createServerFn({ method: 'POST' })
  .validator(z.object({ requestId: z.uuid(), approve: z.boolean() }))
  .handler(async ({ data }) => {
    const partner = await requirePartner()
    const request = await getJoinRequest(data.requestId)
    if (!request || request.partnerId !== partner.id) {
      throw new Error(JOIN_CODE_ERRORS.requestNotFound)
    }
    if (request.status !== 'menunggu') {
      throw new Error(JOIN_CODE_ERRORS.requestDecided)
    }

    let eventId: string | null = null
    if (data.approve) {
      // Ikut dulu: kalau gagal (mis. event sudah berakhir), permintaan tetap
      // menunggu dan partner melihat alasannya.
      const joined = await joinCalendarEventForBrand({
        userId: request.userId,
        brandId: request.brandId,
        calendarEventId: request.calendarEventId,
        feeRuleId: null,
        access: { kind: 'approved' },
      })
      eventId = joined.eventId
    }

    const decided = await markJoinRequestDecided(
      request.id,
      data.approve ? 'disetujui' : 'ditolak',
    )
    if (!decided) throw new Error(JOIN_CODE_ERRORS.requestDecided)

    await notifyJoinRequestDecided({
      brandId: request.brandId,
      calendarEventId: request.calendarEventId,
      eventName: request.eventName,
      approved: data.approve,
      eventId,
    })
    return { ok: true }
  })
