/**
 * Query server-only untuk kode gabung dan permintaan bergabung event partner.
 * Aturannya di `join-code.ts`. Sengaja `*-queries.ts`; lihat
 * `client-bundle-safety.test.ts`.
 */
import { randomInt } from 'node:crypto'
import { and, asc, eq, gt, isNotNull, isNull, lt, sql } from 'drizzle-orm'
import { db } from '../db'
import {
  brands,
  calendarEvents,
  eventJoinRequests,
  events,
  loginAttempts,
  notifications,
} from '../db/schema'
import {
  JOIN_CODE_ERRORS,
  JOIN_CODE_WINDOW_MS,
  MAX_WRONG_JOIN_CODES,
  generateJoinCode,
  joinCodeThrottleKey,
} from './join-code'
import type { JoinRequestStatus } from './join-code'
import { notifyPartner } from './partner-notification-queries'

const newCode = () => generateJoinCode((max) => randomInt(max))

function isUniqueViolation(error: unknown) {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === '23505'
  )
}

/** Simpan kode baru; ulangi kalau kebetulan bentrok dengan event lain. */
async function writeNewCode(
  calendarEventId: string,
  onlyIfEmpty: boolean,
): Promise<string | null> {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const rows = await db
        .update(calendarEvents)
        .set({ joinCode: newCode() })
        .where(
          onlyIfEmpty
            ? and(
                eq(calendarEvents.id, calendarEventId),
                isNull(calendarEvents.joinCode),
              )
            : eq(calendarEvents.id, calendarEventId),
        )
        .returning({ joinCode: calendarEvents.joinCode })
      return rows.at(0)?.joinCode ?? null
    } catch (error) {
      if (!isUniqueViolation(error)) throw error
    }
  }
  throw new Error('Gagal membuat kode. Coba lagi.')
}

/**
 * Kode gabung event partner. Event yang dibuat sebelum fitur ini belum punya
 * kode: dibuat sekali di sini. Pemanggil WAJIB sudah memastikan event ini
 * milik partner yang login.
 */
export async function ensureJoinCode(calendarEventId: string): Promise<string> {
  const rows = await db
    .select({ joinCode: calendarEvents.joinCode })
    .from(calendarEvents)
    .where(eq(calendarEvents.id, calendarEventId))
  const current = rows.at(0)?.joinCode
  if (current) return current
  const written = await writeNewCode(calendarEventId, true)
  if (written) return written
  // Permintaan lain baru saja mengisinya.
  const again = await db
    .select({ joinCode: calendarEvents.joinCode })
    .from(calendarEvents)
    .where(eq(calendarEvents.id, calendarEventId))
  const code = again.at(0)?.joinCode
  if (!code) throw new Error('Event tidak ditemukan')
  return code
}

/** Ganti kode. Kode lama langsung tidak berlaku; peserta lama tetap ikut. */
export async function regenerateJoinCode(
  calendarEventId: string,
): Promise<string> {
  const code = await writeNewCode(calendarEventId, false)
  if (!code) throw new Error('Event tidak ditemukan')
  return code
}

/** Event partner pemilik kode, atau null kalau kodenya tidak berlaku. */
export async function findCalendarEventIdByJoinCode(
  code: string,
): Promise<string | null> {
  const rows = await db
    .select({ id: calendarEvents.id })
    .from(calendarEvents)
    .where(
      and(
        eq(calendarEvents.joinCode, code),
        isNotNull(calendarEvents.partnerId),
      ),
    )
  return rows.at(0)?.id ?? null
}

/** Lempar error kalau brand ini terlalu sering memasukkan kode yang salah. */
export async function assertJoinCodeAllowed(brandId: string) {
  const rows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(loginAttempts)
    .where(
      and(
        eq(loginAttempts.key, joinCodeThrottleKey(brandId)),
        gt(loginAttempts.createdAt, new Date(Date.now() - JOIN_CODE_WINDOW_MS)),
      ),
    )
  if ((rows.at(0)?.count ?? 0) >= MAX_WRONG_JOIN_CODES) {
    throw new Error(JOIN_CODE_ERRORS.throttled)
  }
}

export async function recordWrongJoinCode(brandId: string) {
  await db.insert(loginAttempts).values({ key: joinCodeThrottleKey(brandId) })
  await db
    .delete(loginAttempts)
    .where(
      and(
        eq(loginAttempts.key, joinCodeThrottleKey(brandId)),
        lt(loginAttempts.createdAt, new Date(Date.now() - JOIN_CODE_WINDOW_MS)),
      ),
    )
    .catch(() => {})
}

/** Status permintaan bergabung brand ini ke satu event, atau null. */
export async function findJoinRequestStatus(
  brandId: string,
  calendarEventId: string,
): Promise<JoinRequestStatus | null> {
  const rows = await db
    .select({ status: eventJoinRequests.status })
    .from(eventJoinRequests)
    .where(
      and(
        eq(eventJoinRequests.brandId, brandId),
        eq(eventJoinRequests.calendarEventId, calendarEventId),
      ),
    )
  return rows.at(0)?.status ?? null
}

/**
 * Jastiper meminta bergabung ke event partner. Pemanggil sudah memastikan
 * event bisa diikuti dan brand belum ikut.
 */
export async function createJoinRequest(input: {
  calendarEventId: string
  brandId: string
  userId: string
  message: string | null
}) {
  const inserted = await db
    .insert(eventJoinRequests)
    .values({
      calendarEventId: input.calendarEventId,
      brandId: input.brandId,
      userId: input.userId,
      message: input.message,
    })
    .onConflictDoNothing()
    .returning({ id: eventJoinRequests.id })
  if (inserted.length === 0) throw new Error(JOIN_CODE_ERRORS.requestExists)

  try {
    const row = await db
      .select({
        eventName: calendarEvents.name,
        partnerId: calendarEvents.partnerId,
        brandName: brands.name,
      })
      .from(calendarEvents)
      .innerJoin(brands, eq(brands.id, input.brandId))
      .where(eq(calendarEvents.id, input.calendarEventId))
      .then((r) => r.at(0))
    if (row?.partnerId) {
      await notifyPartner({
        partnerId: row.partnerId,
        kind: 'permintaan_gabung',
        title: `${row.brandName ?? 'Jastiper'} minta bergabung`,
        body: row.eventName,
        // Tab Jastiper (tempat daftar permintaan) adalah tab bawaan.
        link: `/partner/event/${input.calendarEventId}`,
      })
    }
  } catch (error) {
    console.error('Gagal mengirim notifikasi partner', error)
  }
}

/**
 * Permintaan bergabung yang menunggu keputusan partner, paling lama dulu.
 * `partnerEventCount` = berapa event partner (partner mana pun) yang pernah
 * di-submit brand ini, untuk membantu partner mengenali akun asli.
 *
 * TIDAK mengecek pemanggil: pemanggil WAJIB sudah memastikan event ini milik
 * partner yang login.
 */
export async function listPendingJoinRequests(calendarEventId: string) {
  const partnerEventCount = sql<number>`(
    select count(*) from ${events} e
    join ${calendarEvents} ce on ce.id = e.calendar_event_id
    where e.brand_id = ${brands.id}
      and ce.partner_id is not null
      and e.submitted_at is not null
  )::int`
  return db
    .select({
      id: eventJoinRequests.id,
      brandName: brands.name,
      waNumber: brands.waNumber,
      brandCreatedAt: brands.createdAt,
      partnerEventCount,
      message: eventJoinRequests.message,
      createdAt: eventJoinRequests.createdAt,
    })
    .from(eventJoinRequests)
    .innerJoin(brands, eq(brands.id, eventJoinRequests.brandId))
    .where(
      and(
        eq(eventJoinRequests.calendarEventId, calendarEventId),
        eq(eventJoinRequests.status, 'menunggu'),
        // Yang sudah ikut lewat kode tidak perlu diputuskan lagi.
        sql`not exists (
          select 1 from ${events} e
          where e.brand_id = ${eventJoinRequests.brandId}
            and e.calendar_event_id = ${eventJoinRequests.calendarEventId}
        )`,
      ),
    )
    .orderBy(asc(eventJoinRequests.createdAt))
}

export type PendingJoinRequest = Awaited<
  ReturnType<typeof listPendingJoinRequests>
>[number]

/** Satu permintaan beserta event partner pemiliknya, untuk dicek pemanggil. */
export async function getJoinRequest(requestId: string) {
  const rows = await db
    .select({
      id: eventJoinRequests.id,
      calendarEventId: eventJoinRequests.calendarEventId,
      brandId: eventJoinRequests.brandId,
      userId: eventJoinRequests.userId,
      status: eventJoinRequests.status,
      partnerId: calendarEvents.partnerId,
      eventName: calendarEvents.name,
    })
    .from(eventJoinRequests)
    .innerJoin(
      calendarEvents,
      eq(calendarEvents.id, eventJoinRequests.calendarEventId),
    )
    .where(eq(eventJoinRequests.id, requestId))
  return rows.at(0) ?? null
}

/**
 * Tandai permintaan diputuskan. Hanya berhasil dari status `menunggu`, jadi
 * dua klik bersamaan tidak memutuskan dua kali.
 */
export async function markJoinRequestDecided(
  requestId: string,
  status: 'disetujui' | 'ditolak',
): Promise<boolean> {
  const rows = await db
    .update(eventJoinRequests)
    .set({ status, decidedAt: new Date() })
    .where(
      and(
        eq(eventJoinRequests.id, requestId),
        eq(eventJoinRequests.status, 'menunggu'),
      ),
    )
    .returning({ id: eventJoinRequests.id })
  return rows.length > 0
}

/** Kabari jastiper hasil permintaannya. Gagal kirim hanya dicatat. */
export async function notifyJoinRequestDecided(input: {
  brandId: string
  calendarEventId: string
  eventName: string
  approved: boolean
  eventId: string | null
}) {
  try {
    await db.insert(notifications).values(
      input.approved && input.eventId
        ? {
            brandId: input.brandId,
            kind: 'gabung_disetujui',
            title: `Permintaan bergabung disetujui`,
            body: `Kamu sudah ikut ${input.eventName}. Mulai susun pesananmu.`,
            target: 'event',
            eventId: input.eventId,
            calendarEventId: input.calendarEventId,
          }
        : {
            brandId: input.brandId,
            kind: 'gabung_ditolak',
            title: `Permintaan bergabung ditolak`,
            body: `Partner belum bisa menerimamu di ${input.eventName}. Kamu tetap bisa ikut kalau mendapat kode dari partner.`,
            target: 'kalender',
            calendarEventId: input.calendarEventId,
          },
    )
  } catch (error) {
    console.error('Gagal mengirim notifikasi jastiper', error)
  }
}
