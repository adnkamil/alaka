// Notifikasi slot dan minimal pembelian untuk jastiper. Logika murni, tanpa
// database. Query dan penyimpanan ada di `slot-notification-queries.ts`.
//
// - `slot_dibuka`: slot event sudah dibuka dan jastiper belum pernah submit.
// - `pengingat_minimal`: slot ditutup kurang dari REMINDER_WINDOW_MS lagi,
//   belum pernah submit, dan draft masih di bawah minimal.
// - `minimal_pembelian`: partner mengisi, mengubah, atau menghapus minimal.
//
// Dua yang pertama dibuat saat jastiper membuka app (tidak ada cron), dengan
// `dedup_key` supaya masing-masing paling banyak sekali per event.
import { formatWibDateTime } from './event-slot'
import { formatRupiah } from './partner-product-rules'

export const REMINDER_WINDOW_MS = 24 * 60 * 60 * 1000

export type SlotNotificationKind = 'slot_dibuka' | 'pengingat_minimal'

/** Event jastiper yang slotnya sedang terbuka dan belum pernah disubmit. */
export type SlotCandidate = {
  eventId: string
  opensAt: Date
  closesAt: Date
  minPurchase: number | null
}

export function slotNotificationKey(
  kind: SlotNotificationKind,
  eventId: string,
): string {
  return `${kind}:${eventId}`
}

/**
 * Notifikasi yang mungkin perlu dibuat untuk satu kandidat, sebelum melihat
 * total draft. Pengingat dilewati kalau seluruh slot lebih pendek dari jendela
 * pengingat: isi notifikasi "slot dibuka" sudah memuat kekurangannya.
 */
export function dueSlotNotifications(
  candidate: SlotCandidate,
  now: Date,
): Array<SlotNotificationKind> {
  const t = now.getTime()
  const opens = candidate.opensAt.getTime()
  const closes = candidate.closesAt.getTime()
  if (t < opens || t >= closes) return []
  const due: Array<SlotNotificationKind> = ['slot_dibuka']
  const reminderFrom = closes - REMINDER_WINDOW_MS
  if (
    candidate.minPurchase !== null &&
    t >= reminderFrom &&
    opens < reminderFrom
  ) {
    due.push('pengingat_minimal')
  }
  return due
}

export type NotificationText = { title: string; body: string }

export function slotOpenedText(input: {
  eventName: string
  closesAt: Date
  minPurchase: number | null
  draftTotal: number
}): NotificationText {
  const { eventName, closesAt, minPurchase, draftTotal } = input
  const deadline = `Kirim sebelum ${formatWibDateTime(closesAt)}.`
  let body = `Pesanan bisa dikirim ke partner sekarang. ${deadline}`
  if (minPurchase !== null) {
    body =
      draftTotal >= minPurchase
        ? `Pesanan kamu ${formatRupiah(draftTotal)} sudah memenuhi minimal ${formatRupiah(minPurchase)}. ${deadline}`
        : `Minimal pembelian ${formatRupiah(minPurchase)}, pesanan kamu baru ${formatRupiah(draftTotal)} (kurang ${formatRupiah(minPurchase - draftTotal)}). ${deadline}`
  }
  return { title: `Slot dibuka: ${eventName}`, body }
}

/**
 * Pengingat hanya untuk jastiper yang sudah mulai menyusun pesanan (total > 0)
 * tapi masih di bawah minimal, sama dengan definisi "tertahan" di analisa
 * partner. Null = tidak perlu diingatkan.
 */
export function minReminderText(input: {
  eventName: string
  closesAt: Date
  minPurchase: number
  draftTotal: number
}): NotificationText | null {
  const { eventName, closesAt, minPurchase, draftTotal } = input
  if (draftTotal <= 0 || draftTotal >= minPurchase) return null
  return {
    title: `Pesanan belum memenuhi minimal: ${eventName}`,
    body: `Kurang ${formatRupiah(minPurchase - draftTotal)} dari minimal ${formatRupiah(minPurchase)}. Slot ditutup ${formatWibDateTime(closesAt)}; pesanan yang belum dikirim tidak akan dicek partner.`,
  }
}

/** Null = minimal tidak berubah, tidak perlu notifikasi. */
export function minChangedText(input: {
  eventName: string
  previous: number | null
  next: number | null
}): NotificationText | null {
  const { eventName, previous, next } = input
  if (previous === next) return null
  const title = `Minimal pembelian: ${eventName}`
  if (next === null) {
    return {
      title,
      body: 'Partner menghapus minimal pembelian. Pesanan bisa dikirim tanpa minimal.',
    }
  }
  return {
    title,
    body:
      previous === null
        ? `Partner menetapkan minimal pembelian ${formatRupiah(next)} untuk submit pertama.`
        : `Partner mengubah minimal pembelian dari ${formatRupiah(previous)} menjadi ${formatRupiah(next)} untuk submit pertama.`,
  }
}
