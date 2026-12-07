import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { requireAdminUser } from './admin'
import { isValidMonth } from './admin-transaction-rules'
import type { TransactionKind, TransactionStatus } from './admin-transaction-rules'

/**
 * Halaman Transaksi admin: semua pembayaran ke ALAKA (upgrade PRO + top up
 * saldo partner) dalam satu daftar. Hanya untuk dipantau, tidak ada approve:
 * status lunas ditentukan Midtrans. Handler memakai import dinamis supaya `db`
 * tidak ikut ke bundle client.
 */

export type AdminTransactionRow = {
  id: string
  kind: TransactionKind
  /** order_id Midtrans (`PRO-…` / `TOPUP-…`). Null untuk pengajuan manual lama. */
  orderId: string | null
  /** Nama brand (PRO) atau partner (top up). */
  payerName: string
  payerEmail: string | null
  amount: number
  status: TransactionStatus
  /** Mis. "Midtrans · gopay". Null kalau belum dibayar / tidak tercatat. */
  paymentLabel: string | null
  note: string | null
  /** Pengajuan manual lama: ada foto bukti transfer. */
  hasProof: boolean
  /** Pengajuan PRO manual lama: pengirim, referensi, catatan user. */
  manualDetail: string | null
  createdAt: Date
  paidAt: Date | null
}

const ROW_LIMIT_PER_KIND = 1000

/**
 * Transaksi yang DIBUAT di bulan `month` (WIB), terbaru dulu. Pengajuan manual
 * lama yang masih menunggu verifikasi selalu ikut, bulan apa pun, supaya tidak
 * terlewat.
 */
export const fetchAdminTransactions = createServerFn({ method: 'GET' })
  .validator(z.object({ month: z.string().refine(isValidMonth, 'Bulan tidak valid') }))
  .handler(async ({ data }): Promise<Array<AdminTransactionRow>> => {
    await requireAdminUser()
    const { db } = await import('../db')
    const { and, desc, eq, gte, isNull, lt, or, sql } = await import('drizzle-orm')
    const { brands, partnerTopups, partners, subscriptions, users } = await import('../db/schema')
    const { transactionStatus, wibMonthRange } = await import('./admin-transaction-rules')
    const { start, end } = wibMonthRange(data.month)
    const now = new Date()

    const [proRows, topupRows] = await Promise.all([
      db
        .select({
          id: subscriptions.id,
          status: subscriptions.status,
          amount: subscriptions.amount,
          externalId: subscriptions.externalId,
          paymentExpiresAt: subscriptions.paymentExpiresAt,
          paymentProvider: subscriptions.paymentProvider,
          paymentProofStored: subscriptions.paymentProofStored,
          // Bukti lama (base64 di kolom) cukup dicek keberadaannya, isinya
          // dimuat terpisah saat admin membuka bukti.
          hasLegacyProof: sql<boolean>`${subscriptions.paymentProofImage} is not null`,
          paymentSenderName: subscriptions.paymentSenderName,
          paymentReference: subscriptions.paymentReference,
          paymentNote: subscriptions.paymentNote,
          reviewNote: subscriptions.reviewNote,
          createdAt: subscriptions.createdAt,
          paidAt: subscriptions.paidAt,
          brandName: brands.name,
          ownerEmail: users.email,
        })
        .from(subscriptions)
        .innerJoin(brands, eq(brands.id, subscriptions.brandId))
        // Pemilik brand; brand milik akun admin (uji coba) tidak dihitung,
        // sama seperti metrik dashboard.
        .innerJoin(users, and(eq(users.brandId, subscriptions.brandId), eq(users.brandRole, 'owner')))
        .where(
          and(
            or(
              and(gte(subscriptions.createdAt, start), lt(subscriptions.createdAt, end)),
              and(eq(subscriptions.status, 'pending'), isNull(subscriptions.externalId)),
            ),
            eq(users.isAdmin, false),
          ),
        )
        .orderBy(desc(subscriptions.createdAt))
        .limit(ROW_LIMIT_PER_KIND),
      db
        .select({
          id: partnerTopups.id,
          status: partnerTopups.status,
          amount: partnerTopups.amount,
          externalId: partnerTopups.externalId,
          paymentExpiresAt: partnerTopups.paymentExpiresAt,
          reviewNote: partnerTopups.reviewNote,
          paymentProofStored: partnerTopups.paymentProofStored,
          createdAt: partnerTopups.createdAt,
          paidAt: partnerTopups.paidAt,
          partnerName: partners.name,
          partnerEmail: partners.email,
        })
        .from(partnerTopups)
        .innerJoin(partners, eq(partners.id, partnerTopups.partnerId))
        .where(
          or(
            and(gte(partnerTopups.createdAt, start), lt(partnerTopups.createdAt, end)),
            and(eq(partnerTopups.status, 'pending'), eq(partnerTopups.method, 'manual_qris')),
          ),
        )
        .orderBy(desc(partnerTopups.createdAt))
        .limit(ROW_LIMIT_PER_KIND),
    ])

    const rows: Array<AdminTransactionRow> = [
      ...proRows.map((r) => {
        const status = transactionStatus({ ...r, kind: 'pro' }, now)
        return {
          id: r.id,
          kind: 'pro' as const,
          orderId: r.externalId,
          payerName: r.brandName ?? r.ownerEmail,
          payerEmail: r.ownerEmail,
          amount: Number(r.amount),
          status,
          paymentLabel: status === 'paid' ? r.paymentProvider : null,
          note: r.reviewNote,
          hasProof: r.paymentProofStored || r.hasLegacyProof,
          manualDetail: r.externalId
            ? null
            : [
                r.paymentSenderName && `Pengirim: ${r.paymentSenderName}`,
                r.paymentReference && `Referensi: ${r.paymentReference}`,
                r.paymentNote && `Catatan user: ${r.paymentNote}`,
              ]
                .filter(Boolean)
                .join(' · ') || null,
          createdAt: r.createdAt,
          // Manual lama: paidAt = tanggal yang diaku user, belum tentu lunas.
          paidAt: status === 'paid' ? r.paidAt : null,
        }
      }),
      ...topupRows.map((r) => {
        const status = transactionStatus({ ...r, kind: 'topup' }, now)
        return {
          id: r.id,
          kind: 'topup' as const,
          orderId: r.externalId,
          payerName: r.partnerName,
          payerEmail: r.partnerEmail,
          amount: Number(r.amount),
          status,
          paymentLabel: status === 'paid' ? (r.externalId ? 'Midtrans' : 'QRIS manual') : null,
          note: r.reviewNote,
          hasProof: r.paymentProofStored,
          manualDetail: null,
          createdAt: r.createdAt,
          paidAt: status === 'paid' ? r.paidAt : null,
        }
      }),
    ]
    return rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
  })

/**
 * Tanya ulang status order ke Midtrans lalu terapkan ke ALAKA, sama seperti
 * webhook. Untuk kasus webhook tidak sampai: Midtrans sudah lunas tapi di
 * ALAKA masih menunggu/kedaluwarsa. Idempoten.
 */
export const recheckMidtransTransaction = createServerFn({ method: 'POST' })
  .validator(z.object({ orderId: z.string().trim().min(1).max(100) }))
  .handler(async ({ data }) => {
    await requireAdminUser()
    const { applyMidtransOrder } = await import('./midtrans-payments')
    const result = await applyMidtransOrder(data.orderId)
    if (!result) throw new Error('Order ID ini bukan transaksi ALAKA.')
    return result
  })
