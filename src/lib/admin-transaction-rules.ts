// Aturan murni halaman Transaksi admin (`/admin/transaksi`): status tampilan
// dan rentang bulan WIB. Tanpa db supaya bisa dipakai client dan dites.
import { isPaymentWindowOver, midtransFailureNote } from './midtrans-rules'

export type TransactionKind = 'pro' | 'topup'

/**
 * Status yang dilihat admin, digabung dari status baris DB:
 * - paid             : uang sudah masuk (PRO aktif/berakhir, top up disetujui)
 * - awaiting_payment : tagihan Midtrans masih terbuka
 * - awaiting_review  : pengajuan manual lama yang belum diverifikasi admin
 * - expired          : batas bayar Midtrans lewat tanpa pembayaran
 * - failed           : dibatalkan/ditolak (Midtrans atau admin)
 */
export type TransactionStatus =
  | 'paid'
  | 'awaiting_payment'
  | 'awaiting_review'
  | 'expired'
  | 'failed'

type RowState = {
  kind: TransactionKind
  /** Status DB: `subscription_status` atau `partner_topup_status`. */
  status: string
  externalId: string | null
  paymentExpiresAt: Date | string | null
  reviewNote: string | null
}

const PAID_STATUSES: Record<TransactionKind, ReadonlyArray<string>> = {
  pro: ['active', 'expired'],
  topup: ['approved'],
}

export function transactionStatus(row: RowState, now: Date = new Date()): TransactionStatus {
  if (PAID_STATUSES[row.kind].includes(row.status)) return 'paid'
  if (row.status === 'pending') {
    if (!row.externalId) return 'awaiting_review'
    // Baris pending tidak otomatis ditutup saat batas bayarnya lewat.
    return isPaymentWindowOver(row.paymentExpiresAt, now) ? 'expired' : 'awaiting_payment'
  }
  return row.reviewNote === midtransFailureNote('expire') ? 'expired' : 'failed'
}

/** Pembayaran Midtrans yang belum lunas boleh dicek ulang ke API Midtrans. */
export function canRecheck(externalId: string | null, status: TransactionStatus) {
  return externalId !== null && status !== 'paid'
}

const MONTH_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/
const WIB_OFFSET_MS = 7 * 3600 * 1000

/** "2026-12" -> awal bulan itu dan awal bulan berikutnya (jam dinding WIB). */
export function wibMonthRange(month: string): { start: Date; end: Date } {
  const match = MONTH_PATTERN.exec(month)
  if (!match) throw new Error(`Bulan tidak valid: ${month}`)
  const year = Number(match[1])
  const monthIndex = Number(match[2]) - 1
  return {
    start: new Date(Date.UTC(year, monthIndex, 1) - WIB_OFFSET_MS),
    end: new Date(Date.UTC(year, monthIndex + 1, 1) - WIB_OFFSET_MS),
  }
}

/** Bulan WIB saat ini, format "YYYY-MM" (nilai `<input type="month">`). */
export function currentWibMonth(now: Date = new Date()): string {
  return new Date(now.getTime() + WIB_OFFSET_MS).toISOString().slice(0, 7)
}

export function isValidMonth(month: string) {
  return MONTH_PATTERN.test(month)
}

/** `count` bulan WIB terakhir, terbaru dulu: ["2026-12", "2026-11", …]. */
export function recentWibMonths(count: number, now: Date = new Date()): Array<string> {
  const [year, month] = currentWibMonth(now).split('-').map(Number)
  return Array.from({ length: count }, (_, i) =>
    new Date(Date.UTC(year, month - 1 - i, 1)).toISOString().slice(0, 7),
  )
}

/** "2026-12" -> "Desember 2026". */
export function formatMonthLabel(month: string): string {
  const [year, monthNumber] = month.split('-').map(Number)
  return new Intl.DateTimeFormat('id-ID', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, monthNumber - 1, 1)))
}

/** "PRO-0b6f1c8e-…" -> "PRO-0b6f1c8e…" untuk kolom sempit; salin tetap pakai yang utuh. */
export function shortOrderId(orderId: string): string {
  const dash = orderId.indexOf('-')
  return dash < 0 || orderId.length <= dash + 9 ? orderId : `${orderId.slice(0, dash + 9)}…`
}
