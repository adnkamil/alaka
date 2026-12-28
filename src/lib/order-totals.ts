/**
 * Aturan uang pesanan jastip: `fee` berlaku PER UNIT, jadi total satu baris
 * barang = (harga asli + fee) * qty.
 *
 * Contoh: barang 30.000 + fee 4.000, qty 2 -> (30.000 + 4.000) x 2 = 68.000.
 *
 * Semua perhitungan uang pesanan (form, detail event, invoice, laporan) harus
 * lewat helper ini supaya hasilnya konsisten.
 */
export interface OrderItemLike {
  originalPrice: string | number
  fee: string | number
  qty: number
  /** Alur submit bertahap. 'disanggah' = tidak tersedia dari partner, tidak ditagih. */
  submitStatus?: string | null
}

/**
 * Jumlah yang ikut dihitung uang. Barang yang disanggah partner tetap tampil
 * sebagai riwayat, tapi qty-nya tidak masuk total maupun invoice.
 */
export function billableQty(item: Pick<OrderItemLike, 'qty' | 'submitStatus'>) {
  return item.submitStatus === 'disanggah' ? 0 : item.qty
}

/**
 * Harga nett per unit: harga asli + fee.
 * Dipakai waktu invoice menyembunyikan rincian fee (`events.hide_fee`) — yang
 * ditampilkan cukup harga nett, bukan pecahan "harga + fee".
 */
export function unitNetPrice(
  item: Pick<OrderItemLike, 'originalPrice' | 'fee'>,
) {
  return Number(item.originalPrice) + Number(item.fee)
}

/** Total satu baris item: (harga asli + fee) * qty. */
export function lineTotal(item: OrderItemLike) {
  return unitNetPrice(item) * billableQty(item)
}

/** Ringkasan pesanan: subtotal (harga barang), total fee, dan grand total. */
export function summarizeItems(items: Array<OrderItemLike>) {
  let subtotal = 0
  let totalFee = 0

  for (const item of items) {
    const qty = billableQty(item)
    subtotal += Number(item.originalPrice) * qty
    totalFee += Number(item.fee) * qty
  }

  return { subtotal, totalFee, total: subtotal + totalFee }
}

/** Jumlah unit barang (sum qty), dipakai buat label "n item". */
export function totalUnits(items: Array<OrderItemLike>) {
  return items.reduce((sum, item) => sum + billableQty(item), 0)
}

/** Status pembayaran pesanan. `dp` = sudah bayar sebagian (uang muka). */
export type PaymentStatus = 'unpaid' | 'dp' | 'paid' | 'shipped'

/**
 * Status pembayaran otomatis dari nominal terbayar.
 * Dipakai kalau status bukan 'shipped' (dikirim itu penanda manual jastiper).
 */
export function derivePaymentStatus(
  paidAmount: number,
  total: number,
): Exclude<PaymentStatus, 'shipped'> {
  if (paidAmount <= 0) return 'unpaid'
  if (paidAmount >= total) return 'paid'
  return 'dp'
}

/**
 * Nominal terbayar waktu status pesanan diubah atau pesanan diedit.
 * 'paid' dan 'shipped' dianggap lunas penuh, 'unpaid' nol, dan 'dp' memakai
 * nominal yang dikirim (atau nominal lama), tidak boleh lewat total.
 */
export function resolvePaidAmount(
  status: PaymentStatus,
  total: number,
  requested: number | undefined,
  current: number,
): number {
  if (status === 'unpaid') return 0
  if (status === 'paid' || status === 'shipped') return total
  return Math.min(Math.max(requested ?? current, 0), total)
}

/** Sisa tagihan (tidak pernah minus). */
export function remainingAmount(paidAmount: string | number, total: number) {
  return Math.max(0, total - Number(paidAmount))
}
