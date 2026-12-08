// Penyimpanan notifikasi slot dan minimal pembelian (server-only).
// Aturan dan teksnya ada di `slot-notifications.ts`.
import { and, eq, gt, inArray, isNotNull, isNull, lte } from 'drizzle-orm'
import { db } from '../db'
import { calendarEvents, events, notifications } from '../db/schema'
import { loadActiveRules } from './invoice-pooling-queries'
import { computeDraftTotal } from './min-purchase'
import { loadDraftSources } from './min-purchase-queries'
import {
  dueSlotNotifications,
  minChangedText,
  minReminderText,
  slotNotificationKey,
  slotOpenedText,
} from './slot-notifications'
import type { SlotNotificationKind } from './slot-notifications'

/**
 * Buat notifikasi "slot dibuka" dan "pengingat minimal" yang sudah waktunya
 * untuk satu brand. Dipanggil saat jastiper membuka app (badge lonceng dan
 * halaman Notifikasi), karena belum ada cron. `dedup_key` unik menjaga supaya
 * panggilan bersamaan tidak membuat notifikasi dobel.
 *
 * Total draft hanya dihitung untuk event yang notifikasinya belum ada, jadi
 * panggilan rutin biasanya cukup dua query ringan.
 */
export async function materializeSlotNotifications(
  brandId: string,
  now = new Date(),
): Promise<void> {
  const rows = await db
    .select({
      eventId: events.id,
      eventName: calendarEvents.name,
      calendarEventId: calendarEvents.id,
      partnerId: calendarEvents.partnerId,
      opensAt: calendarEvents.slotOpensAt,
      closesAt: calendarEvents.slotClosesAt,
      minPurchase: calendarEvents.minPurchaseAmount,
    })
    .from(events)
    .innerJoin(calendarEvents, eq(calendarEvents.id, events.calendarEventId))
    .where(
      and(
        eq(events.brandId, brandId),
        eq(events.isActive, true),
        isNull(events.submittedAt),
        isNotNull(calendarEvents.partnerId),
        lte(calendarEvents.slotOpensAt, now),
        gt(calendarEvents.slotClosesAt, now),
      ),
    )

  const due = rows.flatMap((row) => {
    if (!row.opensAt || !row.closesAt || !row.partnerId) return []
    const candidate = {
      ...row,
      partnerId: row.partnerId,
      opensAt: row.opensAt,
      closesAt: row.closesAt,
      minPurchase: row.minPurchase === null ? null : Number(row.minPurchase),
    }
    return dueSlotNotifications(candidate, now).map((kind) => ({
      kind,
      key: slotNotificationKey(kind, row.eventId),
      candidate,
    }))
  })
  if (due.length === 0) return

  const existing = new Set(
    (
      await db
        .select({ key: notifications.dedupKey })
        .from(notifications)
        .where(
          inArray(
            notifications.dedupKey,
            due.map((d) => d.key),
          ),
        )
    ).map((r) => r.key),
  )
  const missing = due.filter((d) => !existing.has(d.key))
  if (missing.length === 0) return

  // Total draft per event, dihitung dengan aturan paket partner yang aktif:
  // sama dengan halaman Cek pesanan.
  const totals = await db.transaction(async (tx) => {
    const eventIds = [...new Set(missing.map((d) => d.candidate.eventId))]
    const sources = await loadDraftSources(tx, { eventIds })
    const result = new Map<string, number>()
    for (const eventId of eventIds) {
      const { partnerId } = missing.find(
        (d) => d.candidate.eventId === eventId,
      )!.candidate
      const draft = computeDraftTotal(
        sources.get(eventId) ?? [],
        await loadActiveRules(tx, partnerId),
      )
      result.set(eventId, draft.total)
    }
    return result
  })

  const values = missing.flatMap(({ kind, key, candidate }) => {
    const draftTotal = totals.get(candidate.eventId) ?? 0
    const text = textFor(kind, { ...candidate, draftTotal })
    if (!text) return []
    return [
      {
        brandId,
        kind,
        title: text.title,
        body: text.body,
        target: 'event',
        calendarEventId: candidate.calendarEventId,
        eventId: candidate.eventId,
        dedupKey: key,
      },
    ]
  })
  if (values.length === 0) return
  await db
    .insert(notifications)
    .values(values)
    .onConflictDoNothing({ target: notifications.dedupKey })
}

function textFor(
  kind: SlotNotificationKind,
  input: {
    eventName: string
    closesAt: Date
    minPurchase: number | null
    draftTotal: number
  },
) {
  if (kind === 'slot_dibuka') return slotOpenedText(input)
  if (input.minPurchase === null) return null
  return minReminderText({ ...input, minPurchase: input.minPurchase })
}

/**
 * Beri tahu jastiper yang sudah ikut event dan belum pernah submit bahwa
 * partner mengubah minimal pembelian. Pemanggil membungkusnya dengan `.catch`:
 * gagal kirim notifikasi tidak boleh membatalkan penyimpanan slot.
 */
export async function notifyMinPurchaseChanged(input: {
  calendarEventId: string
  eventName: string
  previous: number | null
  next: number | null
}): Promise<void> {
  const text = minChangedText(input)
  if (!text) return
  const joined = await db
    .select({ eventId: events.id, brandId: events.brandId })
    .from(events)
    .where(
      and(
        eq(events.calendarEventId, input.calendarEventId),
        isNull(events.submittedAt),
      ),
    )
  if (joined.length === 0) return
  await db.insert(notifications).values(
    joined.map((row) => ({
      brandId: row.brandId,
      kind: 'minimal_pembelian',
      title: text.title,
      body: text.body,
      target: 'event',
      calendarEventId: input.calendarEventId,
      eventId: row.eventId,
    })),
  )
}
