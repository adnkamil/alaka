import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { requirePartner } from './partner-auth'
import { isPaymentWindowOver } from './midtrans-rules'
import { isPartnerTopupAmount } from './partner-credit'

/**
 * Saldo kredit partner dari sisi partner: ringkasan saldo + riwayat, dan top up
 * lewat Midtrans Snap (saldo bertambah otomatis begitu lunas). Verifikasi admin ada di
 * `admin-partner-credit-functions.ts`. Handler memakai import dinamis supaya
 * `db` tidak ikut ke bundle client.
 */

export type PartnerCreditEntry = {
  id: string
  type: 'topup' | 'admin_fee' | 'adjustment'
  amount: number
  balanceAfter: number
  note: string | null
  /** Tagihan asal biaya admin (type `admin_fee`). */
  invoice: { id: string; number: number } | null
  createdAt: Date
}

export type PartnerTopupRow = {
  id: string
  amount: number
  status: 'pending' | 'approved' | 'rejected'
  /** `midtrans` = menunggu pembayaran, `manual_qris` = menunggu verifikasi admin. */
  method: 'manual_qris' | 'midtrans'
  /** Batas bayar Midtrans (null untuk manual). */
  paymentExpiresAt: Date | null
  /** Pending Midtrans yang batas bayarnya sudah lewat. */
  expired: boolean
  reviewNote: string | null
  createdAt: Date
  reviewedAt: Date | null
}

export type PartnerCreditOverview = {
  balance: number
  pendingTopup: PartnerTopupRow | null
  entries: Array<PartnerCreditEntry>
  topups: Array<PartnerTopupRow>
}

/** Saldo, top up yang menunggu, riwayat mutasi, dan riwayat top up partner. */
export const fetchPartnerCreditOverview = createServerFn({ method: 'GET' }).handler(
  async (): Promise<PartnerCreditOverview> => {
    const partner = await requirePartner()
    const { db } = await import('../db')
    const { desc, eq } = await import('drizzle-orm')
    const { invoices, partnerCreditLedger, partnerTopups, partners } = await import(
      '../db/schema'
    )

    const [balanceRow, entryRows, topupRows] = await Promise.all([
      db
        .select({ creditBalance: partners.creditBalance })
        .from(partners)
        .where(eq(partners.id, partner.id))
        .then((rows) => rows.at(0)),
      db
        .select({
          id: partnerCreditLedger.id,
          type: partnerCreditLedger.type,
          amount: partnerCreditLedger.amount,
          balanceAfter: partnerCreditLedger.balanceAfter,
          note: partnerCreditLedger.note,
          invoiceId: partnerCreditLedger.invoiceId,
          invoiceNumber: invoices.number,
          createdAt: partnerCreditLedger.createdAt,
        })
        .from(partnerCreditLedger)
        .leftJoin(invoices, eq(invoices.id, partnerCreditLedger.invoiceId))
        .where(eq(partnerCreditLedger.partnerId, partner.id))
        .orderBy(desc(partnerCreditLedger.createdAt))
        .limit(50),
      db
        .select({
          id: partnerTopups.id,
          amount: partnerTopups.amount,
          status: partnerTopups.status,
          method: partnerTopups.method,
          paymentExpiresAt: partnerTopups.paymentExpiresAt,
          reviewNote: partnerTopups.reviewNote,
          createdAt: partnerTopups.createdAt,
          reviewedAt: partnerTopups.reviewedAt,
        })
        .from(partnerTopups)
        .where(eq(partnerTopups.partnerId, partner.id))
        .orderBy(desc(partnerTopups.createdAt))
        .limit(20),
    ])

    const now = new Date()
    const topups = topupRows.map((t) => ({
      ...t,
      amount: Number(t.amount),
      expired: t.status === 'pending' && isPaymentWindowOver(t.paymentExpiresAt, now),
    }))
    return {
      balance: Number(balanceRow?.creditBalance ?? 0),
      pendingTopup: topups.find((t) => t.status === 'pending' && !t.expired) ?? null,
      entries: entryRows.map((e) => ({
        id: e.id,
        type: e.type,
        amount: Number(e.amount),
        balanceAfter: Number(e.balanceAfter),
        note: e.note,
        invoice:
          e.invoiceId && e.invoiceNumber !== null
            ? { id: e.invoiceId, number: e.invoiceNumber }
            : null,
        createdAt: e.createdAt,
      })),
      topups,
    }
  },
)

const startTopupSchema = z.object({
  amount: z.number().refine(isPartnerTopupAmount, 'Pilih nominal top up yang tersedia.'),
})

/**
 * Mulai top up lewat Midtrans (atau lanjutkan yang belum selesai dengan nominal
 * sama). Mengembalikan token Snap untuk dibuka di browser.
 */
export const startPartnerTopupPayment = createServerFn({ method: 'POST' })
  .validator(startTopupSchema)
  .handler(async ({ data }) => {
    const partner = await requirePartner()
    const { startTopupPayment } = await import('./midtrans-payments')
    return startTopupPayment(
      { id: partner.id, name: partner.name, email: partner.email },
      data.amount,
    )
  })

/**
 * Cek status top up setelah popup Snap ditutup. Webhook biasanya sudah lebih
 * dulu memprosesnya; ini jaring pengaman (dan jalan satu-satunya di dev).
 */
export const confirmPartnerTopupPayment = createServerFn({ method: 'POST' })
  .validator(z.object({ id: z.uuid() }))
  .handler(async ({ data }) => {
    const partner = await requirePartner()
    const { db } = await import('../db')
    const { and, eq } = await import('drizzle-orm')
    const { partnerTopups } = await import('../db/schema')
    const row = await db
      .select({ externalId: partnerTopups.externalId })
      .from(partnerTopups)
      .where(and(eq(partnerTopups.id, data.id), eq(partnerTopups.partnerId, partner.id)))
      .then((rows) => rows.at(0))
    if (!row?.externalId) throw new Error('Top up tidak ditemukan.')
    const { applyMidtransOrder } = await import('./midtrans-payments')
    const result = await applyMidtransOrder(row.externalId)
    return { outcome: result?.outcome ?? 'pending' }
  })
