// Aturan murni pembayaran Midtrans (tanpa db, tanpa fetch, tanpa node:crypto),
// aman di-import dari client maupun server. Pemanggilan API ada di
// `midtrans.ts`, penerapan ke db ada di `midtrans-payments.ts`.

/** Lama pembayaran Snap boleh diselesaikan sebelum transaksi kedaluwarsa. */
export const SNAP_EXPIRY_MINUTES = 60

/** Jenis tagihan yang dibayar lewat Midtrans, dibaca dari awalan order_id. */
export type MidtransOrderKind = 'pro' | 'topup'

const ORDER_PREFIX: Record<MidtransOrderKind, string> = {
  pro: 'PRO-',
  topup: 'TOPUP-',
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** order_id Midtrans untuk satu baris `subscriptions` / `partner_topups`. */
export function buildMidtransOrderId(kind: MidtransOrderKind, rowId: string) {
  return `${ORDER_PREFIX[kind]}${rowId}`
}

/** Kebalikan `buildMidtransOrderId`. null kalau bukan order buatan ALAKA. */
export function parseMidtransOrderId(
  orderId: string,
): { kind: MidtransOrderKind; rowId: string } | null {
  for (const kind of Object.keys(ORDER_PREFIX) as Array<MidtransOrderKind>) {
    const prefix = ORDER_PREFIX[kind]
    if (!orderId.startsWith(prefix)) continue
    const rowId = orderId.slice(prefix.length)
    return UUID_PATTERN.test(rowId) ? { kind, rowId: rowId.toLowerCase() } : null
  }
  return null
}

/**
 * Arti status transaksi Midtrans bagi ALAKA:
 * - paid    : uang sudah pasti diterima, berikan PRO / saldo
 * - failed  : transaksi berakhir tanpa uang masuk
 * - pending : belum selesai (belum bayar, atau kartu ditahan untuk dicek)
 * - ignored : status setelah lunas (refund, chargeback) yang tidak diproses otomatis
 */
export type MidtransOutcome = 'paid' | 'failed' | 'pending' | 'ignored'

export function midtransOutcome(
  transactionStatus: string,
  fraudStatus?: string | null,
): MidtransOutcome {
  switch (transactionStatus) {
    case 'settlement':
      return 'paid'
    case 'capture':
      // Kartu kredit: `challenge` menunggu keputusan di dashboard Midtrans.
      if (fraudStatus === 'accept' || !fraudStatus) return 'paid'
      if (fraudStatus === 'deny') return 'failed'
      return 'pending'
    case 'pending':
    case 'authorize':
      return 'pending'
    case 'deny':
    case 'cancel':
    case 'expire':
    case 'failure':
      return 'failed'
    default:
      return 'ignored'
  }
}

/** Catatan yang disimpan saat transaksi gagal, ditampilkan ke pembayar. */
export function midtransFailureNote(transactionStatus: string): string {
  switch (transactionStatus) {
    case 'expire':
      return 'Pembayaran kedaluwarsa.'
    case 'cancel':
      return 'Pembayaran dibatalkan.'
    case 'deny':
      return 'Pembayaran ditolak oleh penyedia pembayaran.'
    default:
      return 'Pembayaran gagal.'
  }
}

/**
 * Kolom `payment_method` (bank / wallet / qris) dari `payment_type` Midtrans.
 * null untuk jenis yang tidak punya padanan (mis. kartu kredit).
 */
export function paymentMethodFromMidtrans(
  paymentType: string | null | undefined,
): 'bank' | 'wallet' | 'qris' | null {
  switch (paymentType) {
    case 'qris':
      return 'qris'
    case 'gopay':
    case 'shopeepay':
    case 'dana':
    case 'ovo':
      return 'wallet'
    case 'bank_transfer':
    case 'echannel':
    case 'permata':
      return 'bank'
    default:
      return null
  }
}

/**
 * Nominal untuk Midtrans: rupiah bulat positif. Midtrans menolak desimal untuk
 * IDR, jadi harga yang punya sen dianggap salah konfigurasi.
 */
export function toMidtransAmount(value: string | number): number {
  const n = typeof value === 'string' ? Number(value) : value
  if (!Number.isFinite(n) || n <= 0 || !Number.isInteger(n)) {
    throw new Error(`Nominal pembayaran tidak valid: ${value}`)
  }
  return n
}

/** Apakah `gross_amount` dari Midtrans ("49000.00") sama dengan nominal tagihan. */
export function sameAmount(
  grossAmount: string | number,
  expected: string | number,
): boolean {
  const a = Math.round(Number(grossAmount) * 100)
  const b = Math.round(Number(expected) * 100)
  return Number.isFinite(a) && a === b
}

/**
 * Baris pending gateway yang batas bayarnya sudah lewat. Tidak dianggap
 * "menunggu" lagi oleh UI, dan dirapikan saat pembayaran baru dimulai.
 */
export function isPaymentWindowOver(
  paymentExpiresAt: Date | string | null,
  now: Date = new Date(),
): boolean {
  if (!paymentExpiresAt) return false
  return new Date(paymentExpiresAt).getTime() <= now.getTime()
}
