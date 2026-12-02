import { createServerFn } from '@tanstack/react-start'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '../db'
import { subscriptionSettings, subscriptions } from '../db/schema'
import { requireAdminUser } from './admin'
import {
  findSubscriptionById,
  deleteBrandWithUsers,
  getAdminMetrics,
  listAdminSubscriptions,
  listAdminUsers,
} from './admin-queries'
import { deleteAvatar, deletePaymentProof } from './storage'
import { nextProWindow } from './subscription'
import {
  SUBSCRIPTION_STATUSES,
  listActiveSubscriptions,
} from './subscription-queries'
import { getSubscriptionSettings } from './subscription-settings-queries'
import { isStaticQris, isValidQris } from './qris'

export const fetchAdminMetrics = createServerFn({ method: 'GET' }).handler(
  async () => {
    await requireAdminUser()
    return getAdminMetrics()
  },
)

/** Admin lihat daftar semua customer (user aplikasi) + status langganan & revenue. */
export const fetchAdminUsers = createServerFn({ method: 'GET' }).handler(
  async () => {
    await requireAdminUser()
    return listAdminUsers()
  },
)

/**
 * Admin hapus satu brand + semua akun di dalamnya (permanen). Data di database
 * dihapus dulu dalam satu transaksi; file di Blobs (foto brand, bukti
 * transfer) dibersihkan sesudahnya dan kegagalannya cuma dicatat — file yatim
 * tidak bisa diakses siapa pun lagi, sedangkan rollback database tidak boleh
 * ikut gagal gara-gara storage.
 */
export const deleteBrandAdmin = createServerFn({ method: 'POST' })
  .validator(z.object({ brandId: z.string().uuid() }))
  .handler(async ({ data }) => {
    await requireAdminUser()

    const result = await deleteBrandWithUsers(data.brandId)

    const cleanups = [
      deleteAvatar(data.brandId),
      ...result.subscriptionIds.map((id) => deletePaymentProof(id)),
    ]
    for (const outcome of await Promise.allSettled(cleanups)) {
      if (outcome.status === 'rejected') {
        console.error(
          'Gagal membersihkan file brand yang dihapus:',
          outcome.reason,
        )
      }
    }

    return { success: true, deletedUsers: result.deletedUsers }
  })

const listSchema = z
  .object({
    /** Kosongkan buat semua status ("Semua" tab di UI). */
    status: z.enum(SUBSCRIPTION_STATUSES).optional(),
  })
  .optional()

export const fetchAdminSubscriptions = createServerFn({ method: 'GET' })
  .validator(listSchema)
  .handler(async ({ data }) => {
    await requireAdminUser()
    return listAdminSubscriptions(data?.status)
  })

const reviewSchema = z.object({
  id: z.string().uuid(),
  note: z.string().trim().max(500).optional(),
})

/**
 * Setujui pengajuan PRO: hitung ulang jendela masa aktifnya lewat
 * `nextProWindow()` (SATU-SATUNYA tempat aturan "sambung sisa masa aktif"
 * ditulis — lihat `src/lib/subscription.ts`), lalu tandai baris ini `active`.
 */
export const approveSubscription = createServerFn({ method: 'POST' })
  .validator(reviewSchema)
  .handler(async ({ data }) => {
    const admin = await requireAdminUser()

    const sub = await findSubscriptionById(data.id)
    if (!sub) throw new Error('Pengajuan tidak ditemukan')
    if (sub.status !== 'pending') {
      throw new Error('Pengajuan ini sudah diproses sebelumnya')
    }
    if (sub.externalId) {
      throw new Error('Pembayaran Midtrans diverifikasi otomatis, bukan oleh admin')
    }

    // Masa aktif PRO dihitung per BRAND: sambung dari langganan aktif brand itu.
    const activeWindows = await listActiveSubscriptions(sub.brandId)
    const { startedAt, endsAt } = nextProWindow(activeWindows, sub.durationDays)

    await db
      .update(subscriptions)
      .set({
        status: 'active',
        startedAt,
        endsAt,
        reviewedBy: admin.id,
        reviewedAt: new Date(),
        reviewNote: data.note?.trim() || null,
        updatedAt: new Date(),
      })
      .where(eq(subscriptions.id, data.id))
  })

export const rejectSubscription = createServerFn({ method: 'POST' })
  .validator(reviewSchema)
  .handler(async ({ data }) => {
    const admin = await requireAdminUser()

    const sub = await findSubscriptionById(data.id)
    if (!sub) throw new Error('Pengajuan tidak ditemukan')
    if (sub.status !== 'pending') {
      throw new Error('Pengajuan ini sudah diproses sebelumnya')
    }
    if (sub.externalId) {
      throw new Error('Pembayaran Midtrans diverifikasi otomatis, bukan oleh admin')
    }

    await db
      .update(subscriptions)
      .set({
        status: 'rejected',
        reviewedBy: admin.id,
        reviewedAt: new Date(),
        reviewNote: data.note?.trim() || null,
        updatedAt: new Date(),
      })
      .where(eq(subscriptions.id, data.id))
  })

// ── Pengaturan pembayaran PRO (harga membership + QRIS) ──────────────────────
// Disimpan di satu baris singleton `subscription_settings`: member membacanya
// lewat `fetchSubscriptionPaymentInfo()` untuk form pengajuan upgrade, admin
// menulisnya lewat dua server function di bawah. Keduanya lewat helper upsert
// bersama supaya QRIS & harga tidak punya jalur tulis sendiri-sendiri.

const MAX_QRIS_BYTES = 1_000_000 // 1MB, sama dengan batas QRIS di payment-methods-functions.ts & bukti transfer di subscription-functions.ts

const qrisImageSchema = z
  .string()
  .refine((v) => /^data:image\/(png|jpe?g|webp);base64,/.test(v), {
    message: 'Format QRIS harus PNG, JPEG, atau WEBP',
  })
  .refine(
    (v) => {
      const base64 = v.split(',')[1] ?? ''
      return (base64.length * 3) / 4 <= MAX_QRIS_BYTES
    },
    { message: 'Ukuran gambar QRIS maksimal 1MB' },
  )

/** Upsert baris singleton `subscription_settings` — dipakai QRIS & harga. */
async function upsertSubscriptionSettings(
  patch: Partial<{
    qrisImage: string
    qrisString: string
    proPrice: string
    originalPrice: string | null
    adminFeePercent: string
  }>,
  adminId: string,
) {
  const existing = await getSubscriptionSettings()

  if (existing) {
    await db
      .update(subscriptionSettings)
      .set({ ...patch, updatedAt: new Date(), updatedBy: adminId })
      .where(eq(subscriptionSettings.id, existing.id))
  } else {
    await db
      .insert(subscriptionSettings)
      .values({ ...patch, updatedBy: adminId })
  }
}

/** Admin lihat pengaturan pembayaran PRO yang lagi aktif (QRIS + harga). */
export const fetchSubscriptionSettingsAdmin = createServerFn({
  method: 'GET',
}).handler(async () => {
  await requireAdminUser()
  return getSubscriptionSettings()
})

/** Admin upload/ganti QRIS pembayaran PRO. */
export const updateSubscriptionQris = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      qrisImage: qrisImageSchema,
      qrisString: z
        .string()
        .max(1000)
        .refine((v) => isValidQris(v) && isStaticQris(v), {
          message: 'Bukan QRIS statis yang valid',
        }),
    }),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdminUser()
    await upsertSubscriptionSettings(
      { qrisImage: data.qrisImage, qrisString: data.qrisString },
      admin.id,
    )
    return { success: true }
  })

/**
 * Admin atur harga membership PRO: harga promo (yang ditransfer member) dan
 * harga awal opsional (dicoret, cuma tampilan). Cuma berlaku buat pengajuan BARU.
 */
export const updateSubscriptionPrice = createServerFn({ method: 'POST' })
  .validator(
    z
      .object({
        proPrice: z.number().nonnegative('Harga tidak boleh negatif'),
        originalPrice: z
          .number()
          .nonnegative('Harga awal tidak boleh negatif')
          .nullable(),
      })
      .refine((d) => d.originalPrice === null || d.originalPrice > d.proPrice, {
        message: 'Harga awal harus lebih besar dari harga promo',
        path: ['originalPrice'],
      }),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdminUser()
    await upsertSubscriptionSettings(
      {
        proPrice: data.proPrice.toFixed(2),
        originalPrice:
          data.originalPrice === null ? null : data.originalPrice.toFixed(2),
      },
      admin.id,
    )
    return { success: true }
  })

/**
 * Admin atur biaya admin partner (persen dari harga produk di tagihan partner
 * yang lunas, maks 2 desimal). Hanya berlaku untuk tagihan yang lunas SETELAH
 * diubah; yang sudah lunas menyimpan snapshot persennya sendiri.
 */
export const updateAdminFeePercent = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      percent: z
        .number()
        .min(0, 'Persen tidak boleh negatif')
        .max(100, 'Persen maksimal 100')
        // Toleransi floating point: 2.55 * 100 = 254.99999999999997.
        .refine(
          (n) => Math.abs(Math.round(n * 100) - n * 100) < 1e-6,
          'Maksimal 2 angka di belakang koma',
        ),
    }),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdminUser()
    await upsertSubscriptionSettings(
      { adminFeePercent: data.percent.toFixed(2) },
      admin.id,
    )
    return { success: true }
  })
