import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { requireBrandPermission } from './brand-permissions'
import { brandIdOf } from './brand'
import { getSessionUser } from './auth'
import { requireVerifiedEmail } from './email-verified'
import { applyMidtransOrder, startProPayment } from './midtrans-payments'
import {
  findSubscriptionForBrand,
  getSubscriptionState,
} from './subscription-queries'
import { getSubscriptionSettings } from './subscription-settings-queries'

/**
 * Sisi MEMBER dari alur langganan PRO: bayar lewat Midtrans Snap + baca
 * status/riwayat milik sendiri. PRO aktif otomatis begitu Midtrans melaporkan
 * lunas (`midtrans-payments.ts`). Pengajuan manual lama (bukti transfer) masih
 * bisa ditinjau admin di `src/lib/admin-functions.ts`.
 */

/**
 * Mulai pembayaran PRO (atau lanjutkan yang belum selesai). Mengembalikan
 * token Snap untuk dibuka di browser.
 */
export const startSubscriptionPayment = createServerFn({ method: 'POST' }).handler(
  async () => {
    const user = await getSessionUser()
    if (!user) throw new Error('Belum login')
    requireBrandPermission(user, 'subscription.manage')
    // Pembayaran terkait identitas akun: email harus sudah terbukti milik user.
    requireVerifiedEmail(user)
    return startProPayment({
      id: user.id,
      brandId: brandIdOf(user),
      name: user.name,
      email: user.email,
    })
  },
)

/**
 * Cek status pembayaran PRO setelah popup Snap ditutup. Webhook biasanya
 * sudah lebih dulu memprosesnya; ini jaring pengaman (dan satu-satunya jalan
 * di development, karena Midtrans tidak bisa mengirim webhook ke localhost).
 */
export const confirmSubscriptionPayment = createServerFn({ method: 'POST' })
  .validator(z.object({ id: z.uuid() }))
  .handler(async ({ data }) => {
    const user = await getSessionUser()
    if (!user) throw new Error('Belum login')
    requireBrandPermission(user, 'subscription.manage')
    const row = await findSubscriptionForBrand(data.id, brandIdOf(user))
    if (!row?.externalId) throw new Error('Pembayaran tidak ditemukan')
    const result = await applyMidtransOrder(row.externalId)
    return { outcome: result?.outcome ?? 'pending' }
  })

/** Harga membership PRO buat ditampilkan di halaman langganan. */
export const fetchSubscriptionPaymentInfo = createServerFn({
  method: 'GET',
}).handler(async () => {
  const user = await getSessionUser()
  if (!user) throw new Error('Belum login')
  requireBrandPermission(user, 'subscription.manage')
  const settings = await getSubscriptionSettings()
  return {
    proPrice: settings?.proPrice ?? '0',
    originalPrice: settings?.originalPrice ?? null,
  }
})

/**
 * Harga membership PRO untuk landing page publik — TANPA login.
 * Sengaja hanya mengembalikan harga (bukan QRIS atau pengaturan lain).
 */
export const fetchPublicPricing = createServerFn({
  method: 'GET',
}).handler(async () => {
  const settings = await getSubscriptionSettings()
  return {
    proPrice: settings?.proPrice ?? '0',
    originalPrice: settings?.originalPrice ?? null,
  }
})

/** Status akses + pengajuan pending + riwayat langganan milik user yang login. */
export const fetchMySubscriptionState = createServerFn({
  method: 'GET',
}).handler(async () => {
  const user = await getSessionUser()
  if (!user) throw new Error('Belum login')
  requireBrandPermission(user, 'subscription.manage')
  return getSubscriptionState(user)
})
