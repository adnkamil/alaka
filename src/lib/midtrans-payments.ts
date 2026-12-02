// Pembayaran Midtrans untuk upgrade PRO jastiper dan top up saldo partner
// (server-only: db + server key).
//
// Alurnya sama untuk keduanya:
// 1. `start…Payment` membuat baris `pending` (order_id = `PRO-<id>` /
//    `TOPUP-<id>`) lalu transaksi Snap, dan mengembalikan token ke browser.
// 2. Pembayar membayar di popup Snap.
// 3. `applyMidtransOrder` membaca status dari API Midtrans lalu memberi PRO /
//    saldo. Dipanggil oleh webhook (`/api/midtrans/notification`) dan oleh
//    browser setelah popup ditutup. Idempoten: aman dipanggil berkali-kali.
import { and, eq } from 'drizzle-orm'
import { db } from '../db'
import { brands, partnerTopups, subscriptions } from '../db/schema'
import { createSnapTransaction, fetchMidtransStatus, getMidtransConfig } from './midtrans'
import {
  SNAP_EXPIRY_MINUTES,
  buildMidtransOrderId,
  isPaymentWindowOver,
  midtransFailureNote,
  midtransOutcome,
  parseMidtransOrderId,
  paymentMethodFromMidtrans,
  sameAmount,
  toMidtransAmount,
} from './midtrans-rules'
import type { MidtransOrderKind, MidtransOutcome } from './midtrans-rules'
import type { MidtransTransactionStatus } from './midtrans'
import { postCreditEntry } from './partner-credit-queries'
import { PRO_DURATION_DAYS, PRO_PLAN_CODE, nextProWindow } from './subscription'
import { getSubscriptionSettings } from './subscription-settings-queries'
import type { OrderTx } from './order-status-queries'

/** Yang dikirim ke browser untuk membuka popup Snap. */
export type SnapCheckout = {
  /** Id baris `subscriptions` / `partner_topups`. */
  id: string
  token: string
  clientKey: string
  isProduction: boolean
}

function paymentExpiry(now: Date) {
  return new Date(now.getTime() + SNAP_EXPIRY_MINUTES * 60_000)
}

function isUniqueViolation(err: unknown) {
  const e = err as { code?: string; cause?: { code?: string } }
  return (e.cause?.code ?? e.code) === '23505'
}

// ── Upgrade PRO ───────────────────────────────────────────────────────────────

type ProPayer = { id: string; brandId: string; name: string; email: string }

/**
 * Mulai (atau lanjutkan) pembayaran PRO untuk satu brand. Kalau masih ada
 * pembayaran yang belum lewat batas waktunya, token lamanya dipakai lagi supaya
 * tidak ada dua tagihan terbuka.
 */
export async function startProPayment(user: ProPayer): Promise<SnapCheckout> {
  const config = getMidtransConfig()
  const now = new Date()

  const pending = await db.query.subscriptions.findFirst({
    where: and(
      eq(subscriptions.brandId, user.brandId),
      eq(subscriptions.status, 'pending'),
    ),
  })
  if (pending) {
    if (!pending.externalId) {
      throw new Error('Kamu masih punya pengajuan yang menunggu verifikasi admin.')
    }
    if (pending.snapToken && !isPaymentWindowOver(pending.paymentExpiresAt, now)) {
      return {
        id: pending.id,
        token: pending.snapToken,
        clientKey: config.clientKey,
        isProduction: config.isProduction,
      }
    }
    // Batas bayarnya lewat (atau token tidak pernah jadi): tutup barisnya.
    // Kalau ternyata dibayar juga, notifikasi Midtrans tetap mengaktifkan PRO.
    await db
      .update(subscriptions)
      .set({
        status: 'rejected',
        reviewNote: midtransFailureNote('expire'),
        reviewedAt: now,
        updatedAt: now,
      })
      .where(and(eq(subscriptions.id, pending.id), eq(subscriptions.status, 'pending')))
  }

  // Harga di-snapshot saat pembayaran dibuat.
  const settings = await getSubscriptionSettings()
  if (!settings || Number(settings.proPrice) <= 0) {
    throw new Error('Harga PRO belum diatur. Hubungi admin ALAKA.')
  }
  const amount = toMidtransAmount(settings.proPrice)

  const id = globalThis.crypto.randomUUID()
  const orderId = buildMidtransOrderId('pro', id)
  try {
    await db.insert(subscriptions).values({
      id,
      userId: user.id,
      brandId: user.brandId,
      planCode: PRO_PLAN_CODE,
      status: 'pending',
      durationDays: PRO_DURATION_DAYS,
      amount: settings.proPrice,
      paymentProvider: 'Midtrans',
      externalId: orderId,
      paymentExpiresAt: paymentExpiry(now),
    })
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new Error('Pembayaran sedang dibuat di perangkat lain. Coba lagi sebentar.')
    }
    throw err
  }

  try {
    const snap = await createSnapTransaction({
      orderId,
      amount,
      itemId: PRO_PLAN_CODE,
      itemName: `ALAKA PRO ${PRO_DURATION_DAYS} hari`,
      customer: { name: user.name, email: user.email },
    })
    await db
      .update(subscriptions)
      .set({ snapToken: snap.token, updatedAt: new Date() })
      .where(eq(subscriptions.id, id))
    return { id, token: snap.token, clientKey: config.clientKey, isProduction: config.isProduction }
  } catch (err) {
    // Tanpa token baris ini tidak bisa dibayar: tutup supaya tidak mengunci
    // pembayaran berikutnya.
    await db
      .update(subscriptions)
      .set({ status: 'rejected', reviewNote: 'Gagal membuat pembayaran.', updatedAt: new Date() })
      .where(eq(subscriptions.id, id))
    throw err
  }
}

async function applyProStatus(
  tx: OrderTx,
  rowId: string,
  status: MidtransTransactionStatus,
  outcome: MidtransOutcome,
) {
  const row = await tx
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.id, rowId))
    .for('update')
    .then((rows) => rows.at(0))
  if (!row || row.externalId !== status.order_id) return

  const now = new Date()
  if (outcome === 'paid') {
    // Sudah aktif (atau sudah habis masanya): notifikasi ulang, abaikan.
    if (row.status === 'active' || row.status === 'expired') return
    if (!sameAmount(status.gross_amount, row.amount)) {
      console.error('Midtrans: nominal PRO tidak cocok', status.order_id, status.gross_amount, row.amount)
      return
    }
    // Masa PRO menyambung dari langganan aktif brand. Baris brand dikunci
    // supaya dua pembayaran bersamaan tidak menghitung jendela yang sama.
    await tx.select({ id: brands.id }).from(brands).where(eq(brands.id, row.brandId)).for('update')
    const activeWindows = await tx
      .select({ endsAt: subscriptions.endsAt, startedAt: subscriptions.startedAt, status: subscriptions.status })
      .from(subscriptions)
      .where(and(eq(subscriptions.brandId, row.brandId), eq(subscriptions.status, 'active')))
    const { startedAt, endsAt } = nextProWindow(activeWindows, row.durationDays, now)
    // settlement_time Midtrans: "2026-12-02 10:15:00" dalam WIB.
    const paidAt = status.settlement_time
      ? new Date(`${status.settlement_time.replace(' ', 'T')}+07:00`)
      : now
    await tx
      .update(subscriptions)
      .set({
        status: 'active',
        startedAt,
        endsAt,
        paidAt: Number.isNaN(paidAt.getTime()) ? now : paidAt,
        paymentMethod: paymentMethodFromMidtrans(status.payment_type),
        paymentProvider: status.payment_type ? `Midtrans · ${status.payment_type}` : 'Midtrans',
        reviewedAt: now,
        reviewNote: 'Dibayar lewat Midtrans.',
        updatedAt: now,
      })
      .where(eq(subscriptions.id, row.id))
    return
  }

  if (outcome === 'failed' && row.status === 'pending') {
    await tx
      .update(subscriptions)
      .set({
        status: 'rejected',
        reviewNote: midtransFailureNote(status.transaction_status),
        reviewedAt: now,
        updatedAt: now,
      })
      .where(eq(subscriptions.id, row.id))
  }
}

// ── Top up saldo partner ──────────────────────────────────────────────────────

type TopupPayer = { id: string; name: string; email: string }

/**
 * Mulai (atau lanjutkan) top up saldo partner. Pembayaran yang belum selesai
 * dengan nominal sama dilanjutkan; nominal berbeda menutup yang lama.
 */
export async function startTopupPayment(
  partner: TopupPayer,
  amountRupiah: number,
): Promise<SnapCheckout> {
  const config = getMidtransConfig()
  const amount = toMidtransAmount(amountRupiah)
  const now = new Date()

  const pending = await db
    .select()
    .from(partnerTopups)
    .where(and(eq(partnerTopups.partnerId, partner.id), eq(partnerTopups.status, 'pending')))
    .then((rows) => rows.at(0))
  if (pending) {
    if (pending.method !== 'midtrans') {
      throw new Error('Kamu masih punya top up yang menunggu verifikasi admin.')
    }
    const reusable =
      pending.snapToken &&
      !isPaymentWindowOver(pending.paymentExpiresAt, now) &&
      sameAmount(pending.amount, amount)
    if (reusable) {
      return {
        id: pending.id,
        token: pending.snapToken!,
        clientKey: config.clientKey,
        isProduction: config.isProduction,
      }
    }
    // Kalau yang lama ternyata dibayar juga, notifikasi Midtrans tetap
    // menambah saldo (lihat `applyTopupStatus`).
    await db
      .update(partnerTopups)
      .set({
        status: 'rejected',
        reviewNote: isPaymentWindowOver(pending.paymentExpiresAt, now)
          ? midtransFailureNote('expire')
          : 'Diganti dengan top up baru.',
        reviewedAt: now,
        updatedAt: now,
      })
      .where(and(eq(partnerTopups.id, pending.id), eq(partnerTopups.status, 'pending')))
  }

  const id = globalThis.crypto.randomUUID()
  const orderId = buildMidtransOrderId('topup', id)
  try {
    await db.insert(partnerTopups).values({
      id,
      partnerId: partner.id,
      amount: amount.toFixed(2),
      method: 'midtrans',
      status: 'pending',
      externalId: orderId,
      paymentExpiresAt: paymentExpiry(now),
    })
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new Error('Top up sedang dibuat di perangkat lain. Coba lagi sebentar.')
    }
    throw err
  }

  try {
    const snap = await createSnapTransaction({
      orderId,
      amount,
      itemId: 'TOPUP',
      itemName: 'Top up saldo ALAKA',
      customer: { name: partner.name, email: partner.email },
    })
    await db
      .update(partnerTopups)
      .set({ snapToken: snap.token, updatedAt: new Date() })
      .where(eq(partnerTopups.id, id))
    return { id, token: snap.token, clientKey: config.clientKey, isProduction: config.isProduction }
  } catch (err) {
    await db
      .update(partnerTopups)
      .set({ status: 'rejected', reviewNote: 'Gagal membuat pembayaran.', updatedAt: new Date() })
      .where(eq(partnerTopups.id, id))
    throw err
  }
}

/** Hasil penerapan top up, dipakai untuk mengirim notifikasi setelah commit. */
type TopupApplied = { partnerId: string; credited: boolean }

async function applyTopupStatus(
  tx: OrderTx,
  rowId: string,
  status: MidtransTransactionStatus,
  outcome: MidtransOutcome,
): Promise<TopupApplied | null> {
  const row = await tx
    .select()
    .from(partnerTopups)
    .where(eq(partnerTopups.id, rowId))
    .for('update')
    .then((rows) => rows.at(0))
  if (!row || row.externalId !== status.order_id) return null

  const now = new Date()
  if (outcome === 'paid') {
    if (row.status === 'approved') return { partnerId: row.partnerId, credited: false }
    if (!sameAmount(status.gross_amount, row.amount)) {
      console.error('Midtrans: nominal top up tidak cocok', status.order_id, status.gross_amount, row.amount)
      return null
    }
    // Termasuk baris yang sudah ditutup lokal (kedaluwarsa / diganti): uangnya
    // sudah masuk, jadi saldo tetap ditambah.
    await tx
      .update(partnerTopups)
      .set({ status: 'approved', paidAt: now, reviewedAt: now, reviewNote: null, updatedAt: now })
      .where(eq(partnerTopups.id, row.id))
    await postCreditEntry(tx, row.partnerId, {
      type: 'topup',
      amount: row.amount,
      topupId: row.id,
      createdBy: null,
    })
    return { partnerId: row.partnerId, credited: true }
  }

  if (outcome === 'failed' && row.status === 'pending') {
    await tx
      .update(partnerTopups)
      .set({
        status: 'rejected',
        reviewNote: midtransFailureNote(status.transaction_status),
        reviewedAt: now,
        updatedAt: now,
      })
      .where(eq(partnerTopups.id, row.id))
  }
  return { partnerId: row.partnerId, credited: false }
}

// ── Penerapan status (webhook + cek setelah popup) ────────────────────────────

export type MidtransApplyResult = {
  kind: MidtransOrderKind
  outcome: MidtransOutcome | 'not_found'
}

/**
 * Baca status order dari API Midtrans lalu terapkan ke baris ALAKA. null kalau
 * order_id bukan buatan ALAKA.
 */
export async function applyMidtransOrder(orderId: string): Promise<MidtransApplyResult | null> {
  const parsed = parseMidtransOrderId(orderId)
  if (!parsed) return null

  const status = await fetchMidtransStatus(orderId)
  // Belum ada transaksi di Midtrans: pembayar belum memilih metode bayar.
  if (!status) return { kind: parsed.kind, outcome: 'pending' }
  const outcome = midtransOutcome(status.transaction_status, status.fraud_status)
  if (outcome === 'ignored') {
    console.warn('Midtrans: status tidak diproses otomatis', orderId, status.transaction_status)
    return { kind: parsed.kind, outcome }
  }

  if (parsed.kind === 'pro') {
    await db.transaction((tx) => applyProStatus(tx, parsed.rowId, status, outcome))
    return { kind: 'pro', outcome }
  }

  const applied = await db.transaction((tx) =>
    applyTopupStatus(tx, parsed.rowId, status, outcome),
  )
  if (!applied) return { kind: 'topup', outcome: 'not_found' }
  if (applied.credited) {
    const { notifyPartner } = await import('./partner-notification-queries')
    await notifyPartner({
      partnerId: applied.partnerId,
      kind: 'topup_disetujui',
      title: 'Top up saldo berhasil',
      body: 'Pembayaran diterima, saldo kredit kamu sudah bertambah.',
      link: '/partner/saldo',
    })
  }
  return { kind: 'topup', outcome }
}
