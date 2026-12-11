import { notifyNewCalendarEvent } from './notification-queries'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import {
  CALENDAR_BANNER_MAX_DATA_URL_LENGTH,
  parseCalendarBannerDataUrl,
} from './calendar-banner'
import {
  END_DATE_ERROR,
  calendarEventFieldsSchema,
  isEndDateValid,
  normalizeEndDate,
} from './calendar-event-input'
import { listCalendarEventParticipants } from './calendar-join-queries'
import { pageParamsSchema } from './pagination'
import { parseSlotWindowInput } from './event-slot'
import { slotWindowInputSchema } from './partner-slot-functions'
import { discountTiersSchema } from './partner-discount-functions'
import { sortDiscountTiers, validateDiscountTiers } from './invoice-discount'
import type { DiscountTier } from './invoice-discount'
import { sortParamSchema } from './table-sort'
import { requirePartner } from './partner-auth'
import {
  CATALOG_URL_MAX_LENGTH,
  parseCatalogUrl,
} from './partner-catalog-rules'
import {
  EVENT_SORT_KEYS,
  checkSlotChange,
  getPartnerEvent,
  insertPartnerEvent,
  listPartnerEvents,
  listPartnerEventsPage,
  partnerOwnsEvent,
  setPartnerEventEnded,
  updatePartnerEvent,
} from './partner-event-queries'
import { deleteCalendarBanner, putCalendarBanner } from './storage'
import { ensureJoinCode } from './join-code-queries'

/**
 * Server function event partner. SETIAP handler wajib `requirePartner()` di
 * baris pertama; `partnerId` selalu dari sesi, tidak pernah dari input. Pola dan
 * validasinya sama dengan `calendar-events-admin-functions.ts`.
 */

const idSchema = z.string().uuid()

const bannerUploadSchema = z.object({
  type: z.literal('upload'),
  // Data URL WebP/JPEG hasil potong 16:9 di client. Dicek ulang di server.
  dataUrl: z
    .string()
    .max(CALENDAR_BANNER_MAX_DATA_URL_LENGTH, 'Banner terlalu besar'),
})

// "Brand yang dipamerkan" diisi server (= nama partner), bukan input.
const partnerEventFieldsSchema = calendarEventFieldsSchema
  .omit({
    exhibitors: true,
  })
  .extend({
    // Link katalog event; kosong = tanpa katalog. Divalidasi ulang di handler.
    catalogUrl: z.string().max(CATALOG_URL_MAX_LENGTH + 500),
    // Jenjang diskon tagihan; kosong = tanpa diskon. Divalidasi ulang di handler.
    discountTiers: discountTiersSchema,
  })

/** Link katalog dari form → nilai tersimpan (null = kosong); galat jadi pesan. */
function checkedCatalogUrl(input: string): string | null {
  const result = parseCatalogUrl(input)
  if (!result.ok) throw new Error(result.error)
  return result.url
}

/** Jenjang diskon dari form → urut naik; isian salah jadi pesan. */
function checkedDiscountTiers(tiers: Array<DiscountTier>): Array<DiscountTier> {
  const problem = validateDiscountTiers(tiers)
  if (problem) throw new Error(problem.message)
  return sortDiscountTiers(tiers)
}

const createSchema = partnerEventFieldsSchema
  .extend({
    banner: bannerUploadSchema.optional(),
    /** Slot pemesanan + minimal pembelian. Tidak diisi = tanpa slot. */
    slot: slotWindowInputSchema.optional(),
  })
  .refine((value) => isEndDateValid(value.eventDate, value.endDate), {
    message: END_DATE_ERROR,
    path: ['endDate'],
  })

const updateSchema = partnerEventFieldsSchema
  .extend({
    id: idSchema,
    /** Slot pemesanan + minimal pembelian (kosong kedua waktu = tanpa slot). */
    slot: slotWindowInputSchema,
    /** undefined = banner tidak diubah. */
    banner: z
      .union([bannerUploadSchema, z.object({ type: z.literal('remove') })])
      .optional(),
  })
  .refine((value) => isEndDateValid(value.eventDate, value.endDate), {
    message: END_DATE_ERROR,
    path: ['endDate'],
  })

export const fetchPartnerEvents = createServerFn({ method: 'GET' }).handler(
  async () => {
    const partner = await requirePartner()
    return listPartnerEvents(partner.id)
  },
)

/** Satu halaman event (tab status + paginasi) untuk tabel Event. */
export const fetchPartnerEventsPage = createServerFn({ method: 'GET' })
  .validator(
    pageParamsSchema.extend({
      tab: z.enum(['all', 'berjalan', 'mendatang', 'selesai']),
      search: z.string().max(100).default(''),
      sort: sortParamSchema(EVENT_SORT_KEYS),
    }),
  )
  .handler(async ({ data }) => {
    const partner = await requirePartner()
    return listPartnerEventsPage(partner.id, {
      ...data,
      sort: data.sort ?? null,
    })
  })

export const fetchPartnerEvent = createServerFn({ method: 'GET' })
  .validator(z.object({ id: idSchema }))
  .handler(async ({ data }) => {
    const partner = await requirePartner()
    const event = await getPartnerEvent(partner.id, data.id)
    if (!event) throw new Error('Event tidak ditemukan')
    return event
  })

export const createPartnerEvent = createServerFn({ method: 'POST' })
  .validator(createSchema)
  .handler(async ({ data }) => {
    const partner = await requirePartner()
    const { banner, catalogUrl, slot, discountTiers, ...fields } = data
    // Cek link, diskon, dan slot DULU, sebelum banner disimpan, supaya tidak
    // ada file yatim.
    const catalog = checkedCatalogUrl(catalogUrl)
    const tiers = checkedDiscountTiers(discountTiers)
    const slotWindow = slot
      ? parseSlotWindowInput(slot)
      : { opensAt: null, closesAt: null }
    // Sama dengan kartu Slot: minimal hanya berarti kalau slotnya diisi.
    const minPurchase =
      slotWindow.opensAt !== null ? (slot?.minPurchase ?? null) : null

    // Id dibuat di sini supaya banner bisa disimpan DULU (key = id event), baru
    // barisnya ditulis — sama dengan `createCalendarEvent` milik admin.
    const id = crypto.randomUUID()
    let bannerUpdatedAt: Date | null = null
    if (banner) {
      const { bytes, contentType } = parseCalendarBannerDataUrl(banner.dataUrl)
      await putCalendarBanner(id, bytes, contentType)
      bannerUpdatedAt = new Date()
    }

    try {
      await insertPartnerEvent({
        id,
        partnerId: partner.id,
        exhibitor: partner.name,
        fields: { ...fields, description: fields.description || null },
        endDate: normalizeEndDate(fields.eventDate, fields.endDate),
        bannerUpdatedAt,
        catalogUrl: catalog,
        slot: { ...slotWindow, minPurchase },
        discountTiers: tiers,
      })
      // Setiap event partner punya kode gabung sejak dibuat.
      await ensureJoinCode(id)
      await notifyNewCalendarEvent({
        calendarEventId: id,
        eventName: fields.name,
        createdBy: partner.name,
      }).catch((err) => console.error('[notifikasi] event partner gagal', err))
    } catch (error) {
      // Insert gagal: jangan tinggalkan file yatim di Blobs.
      if (bannerUpdatedAt) await deleteCalendarBanner(id).catch(() => {})
      throw error
    }
    return { id }
  })

export const updateOwnPartnerEvent = createServerFn({ method: 'POST' })
  .validator(updateSchema)
  .handler(async ({ data }) => {
    const partner = await requirePartner()
    const { id, banner, catalogUrl, discountTiers, slot, ...fields } = data
    const catalog = checkedCatalogUrl(catalogUrl)
    const tiers = checkedDiscountTiers(discountTiers)

    // Cek kepemilikan DULU, sebelum menyentuh storage: file banner berkunci id
    // event, jadi tanpa cek ini partner lain bisa menimpa banner event orang.
    if (!(await partnerOwnsEvent(partner.id, id))) {
      throw new Error('Event tidak ditemukan')
    }
    // Slot dicek sebelum banner disimpan: kalau ditolak, tidak ada yang berubah.
    const slotChange = await checkSlotChange(id, slot, new Date())

    let bannerUpdatedAt: Date | null | undefined
    if (banner?.type === 'upload') {
      const { bytes, contentType } = parseCalendarBannerDataUrl(banner.dataUrl)
      await putCalendarBanner(id, bytes, contentType)
      bannerUpdatedAt = new Date()
    } else if (banner?.type === 'remove') {
      await deleteCalendarBanner(id)
      bannerUpdatedAt = null
    }

    const ok = await updatePartnerEvent({
      partnerId: partner.id,
      id,
      fields: { ...fields, description: fields.description || null },
      endDate: normalizeEndDate(fields.eventDate, fields.endDate),
      bannerUpdatedAt,
      catalogUrl: catalog,
      discountTiers: tiers,
      slot: slotChange,
    })
    if (!ok) throw new Error('Event tidak ditemukan')
    // Minimal hanya berlaku di event beralur slot, jadi perubahan tanpa slot
    // tidak diberitahukan.
    if (slotChange.opensAt !== null) {
      const { notifyMinPurchaseChanged } =
        await import('./slot-notification-queries')
      await notifyMinPurchaseChanged({
        calendarEventId: id,
        eventName: fields.name || slotChange.eventName,
        previous: slotChange.previousMinPurchase,
        next: slotChange.minPurchase,
      }).catch((err) =>
        console.error('[notifikasi] minimal pembelian gagal', err),
      )
    }
    return { id }
  })

/** Akhiri event (hilang dari daftar jastiper) atau buka kembali. */
export const setOwnPartnerEventEnded = createServerFn({ method: 'POST' })
  .validator(z.object({ id: idSchema, ended: z.boolean() }))
  .handler(async ({ data }) => {
    const partner = await requirePartner()
    const ok = await setPartnerEventEnded(partner.id, data.id, data.ended)
    if (!ok) throw new Error('Event tidak ditemukan')
    return { id: data.id, ended: data.ended }
  })

/**
 * Jastiper yang ikut event ini (nama brand, tanggal ikut, jumlah pesanan, No.
 * WhatsApp). Hanya untuk event milik partner yang login.
 */
export const fetchOwnPartnerEventParticipants = createServerFn({
  method: 'GET',
})
  .validator(z.object({ id: idSchema }))
  .handler(async ({ data }) => {
    const partner = await requirePartner()
    if (!(await partnerOwnsEvent(partner.id, data.id))) {
      throw new Error('Event tidak ditemukan')
    }
    return listCalendarEventParticipants(data.id)
  })
