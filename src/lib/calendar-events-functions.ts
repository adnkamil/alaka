import { createServerFn } from '@tanstack/react-start'
import { and, asc, eq, isNull, lte, sql } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '../db'
import { calendarEvents } from '../db/schema'
import { getSessionUser } from './auth'
import { MONTH_KEY_PATTERN, calendarBannerSrc, monthRange } from './calendar'
import { brandIdOf } from './brand'
import { getEventPartnerShowcase } from './partner-showcase-queries'
import { requireBrandPermission } from './brand-permissions'
import {
  findJoinedEventId,
  joinCalendarEventForBrand,
} from './calendar-join-queries'
import { JOIN_ERRORS, isCalendarEventJoinable } from './calendar-join'
import { todayIsoDateInAppTimeZone } from './timezone'
import {
  JOIN_CODE_ERRORS,
  JOIN_REQUEST_MESSAGE_MAX,
  isJoinCodeFormat,
  normalizeJoinCode,
} from './join-code'
import {
  createJoinRequest,
  findCalendarEventIdByJoinCode,
  findJoinRequestStatus,
} from './join-code-queries'

/** Tanggal terakhir event: `end_date`, atau `event_date` untuk event sehari. */
const eventLastDate = sql<string>`coalesce(${calendarEvents.endDate}, ${calendarEvents.eventDate})`

async function requireUser() {
  const user = await getSessionUser()
  if (!user) throw new Error('Belum login')
  return user
}

/**
 * Daftar event kalender untuk satu bulan: event yang berlangsung di bulan itu,
 * termasuk yang mulai di bulan sebelumnya tapi belum selesai. Gratis untuk
 * semua user yang login (tidak ada cek PRO) dan global — tidak difilter per brand.
 */
export const listCalendarEvents = createServerFn({ method: 'GET' })
  .validator(
    z.object({
      month: z.string().regex(MONTH_KEY_PATTERN, 'Format bulan harus YYYY-MM'),
    }),
  )
  .handler(async ({ data }) => {
    await requireUser()

    const { start, end } = monthRange(data.month)
    return db
      .select({
        id: calendarEvents.id,
        name: calendarEvents.name,
        location: calendarEvents.location,
        eventDate: calendarEvents.eventDate,
        endDate: calendarEvents.endDate,
        isOnline: calendarEvents.isOnline,
      })
      .from(calendarEvents)
      .where(
        and(
          lte(calendarEvents.eventDate, end),
          sql`${eventLastDate} >= ${start}`,
          isNull(calendarEvents.endedAt),
        ),
      )
      .orderBy(asc(calendarEvents.eventDate), asc(calendarEvents.name))
  })

/**
 * Daftar event yang akan datang dan sedang berlangsung (tanggal terakhirnya
 * >= `from`), diurutkan dari tanggal mulai terdekat. Event yang diakhiri admin
 * tidak ikut. Dipakai halaman Event; filter waktu/lokasi/pencarian dikerjakan
 * di client.
 */
export const listUpcomingCalendarEvents = createServerFn({ method: 'GET' })
  .validator(
    z.object({
      from: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal harus YYYY-MM-DD'),
    }),
  )
  .handler(async ({ data }) => {
    await requireUser()

    return db
      .select({
        id: calendarEvents.id,
        name: calendarEvents.name,
        location: calendarEvents.location,
        eventDate: calendarEvents.eventDate,
        endDate: calendarEvents.endDate,
        isOnline: calendarEvents.isOnline,
      })
      .from(calendarEvents)
      .where(
        and(
          sql`${eventLastDate} >= ${data.from}`,
          isNull(calendarEvents.endedAt),
        ),
      )
      .orderBy(asc(calendarEvents.eventDate), asc(calendarEvents.name))
      .limit(300)
  })

/**
 * Detail satu event kalender (banner, deskripsi, lokasi, tanggal, brand).
 * `myEventId` = id event belanja milik brand user kalau brand-nya sudah ikut
 * event ini (tombol berubah jadi "Lihat Event Saya"), selain itu null.
 */
export const getCalendarEvent = createServerFn({ method: 'GET' })
  .validator(z.object({ id: z.uuid() }))
  .handler(async ({ data }) => {
    const user = await requireUser()

    const rows = await db
      .select({
        id: calendarEvents.id,
        name: calendarEvents.name,
        location: calendarEvents.location,
        eventDate: calendarEvents.eventDate,
        endDate: calendarEvents.endDate,
        isOnline: calendarEvents.isOnline,
        endedAt: calendarEvents.endedAt,
        description: calendarEvents.description,
        bannerUpdatedAt: calendarEvents.bannerUpdatedAt,
        exhibitors: calendarEvents.exhibitors,
        slotOpensAt: calendarEvents.slotOpensAt,
        slotClosesAt: calendarEvents.slotClosesAt,
        minPurchaseAmount: calendarEvents.minPurchaseAmount,
        partnerId: calendarEvents.partnerId,
      })
      .from(calendarEvents)
      .where(eq(calendarEvents.id, data.id))
    const event = rows.at(0)
    if (!event) throw new Error('Event tidak ditemukan')
    const {
      bannerUpdatedAt,
      endedAt,
      slotOpensAt,
      slotClosesAt,
      minPurchaseAmount,
      partnerId,
      ...rest
    } = event
    const isPartnerEvent = partnerId !== null
    const [myEventId, showcase, myJoinRequest] = await Promise.all([
      findJoinedEventId(brandIdOf(user), event.id),
      // Null untuk event buatan admin; untuk event partner: produk yang dipilih partner + tautan katalog.
      getEventPartnerShowcase(event.id),
      // Event partner hanya bisa diikuti dengan kode atau lewat permintaan.
      isPartnerEvent
        ? findJoinRequestStatus(brandIdOf(user), event.id)
        : Promise.resolve(null),
    ])
    return {
      ...rest,
      myEventId,
      showcase,
      isPartnerEvent,
      myJoinRequest,
      // Minimal pembelian hanya berlaku di event beralur slot.
      minPurchase:
        slotOpensAt && slotClosesAt && minPurchaseAmount
          ? Number(minPurchaseAmount)
          : null,
      // Link event yang sudah diakhiri tetap bisa dibuka (mis. dari chat),
      // tapi halamannya menandai bahwa event sudah berakhir.
      isEnded: endedAt !== null,
      bannerSrc: calendarBannerSrc(event.id, bannerUpdatedAt),
    }
  })

/**
 * "Ikut Event": jastiper (brand) ikut event kalender, dan event belanja baru
 * otomatis dibuat di akun brand-nya. Perlu izin `operations` (pemilik maupun
 * admin brand) dan nomor WhatsApp brand yang sudah terisi. Idempoten — kalau
 * brand sudah ikut, event yang sudah ada dikembalikan.
 */
export const joinCalendarEvent = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      calendarEventId: z.uuid(),
      feeRuleId: z.uuid().nullable().optional(),
      /** Kode gabung; wajib untuk event partner. */
      joinCode: z.string().max(40).nullable().optional(),
    }),
  )
  .handler(async ({ data }) => {
    const user = await requireUser()
    requireBrandPermission(user, 'operations')

    const { eventId } = await joinCalendarEventForBrand({
      userId: user.id,
      brandId: brandIdOf(user),
      calendarEventId: data.calendarEventId,
      feeRuleId: data.feeRuleId ?? null,
      access: { kind: 'code', code: data.joinCode ?? null },
    })
    return { eventId }
  })

/**
 * Link gabung `/gabung/<kode>`: cari event partner pemilik kode. Halaman lalu
 * membuka detail event dengan kode terisi; kodenya dicek lagi saat ikut.
 */
export const resolveJoinCode = createServerFn({ method: 'GET' })
  .validator(z.object({ code: z.string().max(40) }))
  .handler(async ({ data }) => {
    await requireUser()
    const code = normalizeJoinCode(data.code)
    const calendarEventId = isJoinCodeFormat(code)
      ? await findCalendarEventIdByJoinCode(code)
      : null
    if (!calendarEventId) throw new Error(JOIN_CODE_ERRORS.linkInvalid)
    return { calendarEventId, code }
  })

/**
 * "Minta bergabung": jastiper tanpa kode meminta partner menerimanya di event.
 * Syaratnya sama dengan Ikut Event (izin `operations`, nomor WA terisi, event
 * masih berjalan). Satu kali per brand per event.
 */
export const requestJoinCalendarEvent = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      calendarEventId: z.uuid(),
      message: z.string().trim().max(JOIN_REQUEST_MESSAGE_MAX).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const user = await requireUser()
    requireBrandPermission(user, 'operations')
    const brandId = brandIdOf(user)

    const event = await db
      .select({
        partnerId: calendarEvents.partnerId,
        eventDate: calendarEvents.eventDate,
        endDate: calendarEvents.endDate,
        endedAt: calendarEvents.endedAt,
      })
      .from(calendarEvents)
      .where(eq(calendarEvents.id, data.calendarEventId))
      .then((rows) => rows.at(0))
    if (!event) throw new Error(JOIN_ERRORS.notFound)
    if (!event.partnerId)
      throw new Error(JOIN_CODE_ERRORS.requestNotPartnerEvent)
    if (
      !isCalendarEventJoinable(
        { ...event, isEnded: event.endedAt !== null },
        todayIsoDateInAppTimeZone(),
      )
    ) {
      throw new Error(JOIN_ERRORS.notJoinable)
    }
    if (!user.waNumber) throw new Error(JOIN_ERRORS.waRequired)
    if (await findJoinedEventId(brandId, data.calendarEventId)) {
      return { status: 'disetujui' as const }
    }

    await createJoinRequest({
      calendarEventId: data.calendarEventId,
      brandId,
      userId: user.id,
      message: data.message || null,
    })
    return { status: 'menunggu' as const }
  })

/**
 * Daftar booth event offline untuk fitur "Cari Booth" jastiper. Global seperti
 * event kalender lainnya (cukup login). Array kosong = event ini belum punya
 * data booth, dan tombol Cari Booth tidak ditampilkan.
 */
export const listCalendarEventBooths = createServerFn({ method: 'GET' })
  .validator(z.object({ id: z.uuid() }))
  .handler(async ({ data }) => {
    await requireUser()

    const rows = await db
      .select({ booths: calendarEvents.booths })
      .from(calendarEvents)
      .where(eq(calendarEvents.id, data.id))
    return rows.at(0)?.booths ?? []
  })
