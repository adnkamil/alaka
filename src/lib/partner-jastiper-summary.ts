/** Kunci query menu Jastiper; detail memakai `[...kunci, brandId]`. */
export const partnerJastipersQueryKey = ['partner-jastipers'] as const

/**
 * Angka satu jastiper di satu event partner. Semua angka uang dan pcs diambil
 * dari tagihan yang tidak dibatalkan: barang yang belum ditagih tidak ikut.
 */
export type JastiperEventStat = {
  calendarEventId: string
  eventName: string
  /** `YYYY-MM-DD`. */
  eventDate: string
  /** Saat jastiper menekan "Ikut Event". */
  joinedAt: Date
  /** Jumlah submit jastiper ke partner di event ini. */
  submitCount: number
  /** Tagihan yang tidak dibatalkan. 0 = belum ada tagihan di event ini. */
  invoiceCount: number
  billedPcs: number
  /** Total pembelian: jumlah semua tagihan yang tidak dibatalkan. */
  billedAmount: number
  /** Tagihan yang belum lunas, termasuk yang buktinya menunggu konfirmasi. */
  outstandingAmount: number
}

export type PartnerJastiperRow = {
  brandId: string
  /** Kosong kalau brand belum memberi nama; tampilan memakai teks pengganti. */
  brandName: string
  avatarUpdatedAt: string | null
  waNumber: string | null
  /** Urut dari event terbaru. */
  events: Array<JastiperEventStat>
}

export type JastiperSummary = {
  eventCount: number
  submitCount: number
  billedPcs: number
  billedAmount: number
  outstandingAmount: number
}

/**
 * Rangkum event-event satu jastiper. `calendarEventId` membatasi ke satu
 * event (filter di daftar); kosong = semua event partner.
 */
export function summarizeJastiper(
  row: PartnerJastiperRow,
  calendarEventId?: string,
): JastiperSummary {
  const events = calendarEventId
    ? row.events.filter((e) => e.calendarEventId === calendarEventId)
    : row.events
  const sum = (pick: (e: JastiperEventStat) => number) =>
    events.reduce((s, e) => s + pick(e), 0)
  return {
    eventCount: events.length,
    submitCount: sum((e) => e.submitCount),
    billedPcs: sum((e) => e.billedPcs),
    billedAmount: sum((e) => e.billedAmount),
    outstandingAmount: sum((e) => e.outstandingAmount),
  }
}

export type JastiperQuickFilter = 'semua' | 'belum_lunas'

export function matchesQuickFilter(
  s: JastiperSummary,
  filter: JastiperQuickFilter,
): boolean {
  return filter === 'semua' || s.outstandingAmount > 0
}
