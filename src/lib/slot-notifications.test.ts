import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  dueSlotNotifications,
  minChangedText,
  minReminderText,
  slotOpenedText,
} from './slot-notifications'

const HOUR = 60 * 60 * 1000
const opensAt = new Date('2026-12-10T02:00:00Z')
const closesAt = new Date(opensAt.getTime() + 72 * HOUR)
const at = (ms: number) => new Date(opensAt.getTime() + ms)

describe('dueSlotNotifications', () => {
  const candidate = { eventId: 'e1', opensAt, closesAt, minPurchase: 500_000 }

  it('tidak ada apa-apa sebelum slot dibuka atau setelah ditutup', () => {
    assert.deepEqual(dueSlotNotifications(candidate, at(-1)), [])
    assert.deepEqual(dueSlotNotifications(candidate, closesAt), [])
  })

  it('slot dibuka saja selama belum masuk 24 jam terakhir', () => {
    assert.deepEqual(dueSlotNotifications(candidate, at(HOUR)), ['slot_dibuka'])
  })

  it('pengingat muncul di 24 jam terakhir kalau ada minimal', () => {
    assert.deepEqual(dueSlotNotifications(candidate, at(48 * HOUR)), [
      'slot_dibuka',
      'pengingat_minimal',
    ])
    assert.deepEqual(
      dueSlotNotifications({ ...candidate, minPurchase: null }, at(48 * HOUR)),
      ['slot_dibuka'],
    )
  })

  it('slot yang lebih pendek dari 24 jam tidak diberi pengingat', () => {
    const short = { ...candidate, closesAt: at(12 * HOUR) }
    assert.deepEqual(dueSlotNotifications(short, at(6 * HOUR)), ['slot_dibuka'])
  })
})

describe('teks notifikasi', () => {
  it('slot dibuka menyebut kekurangan atau bahwa minimal sudah terpenuhi', () => {
    const base = { eventName: 'Bazaar', closesAt, minPurchase: 500_000 }
    assert.match(
      slotOpenedText({ ...base, draftTotal: 380_000 }).body,
      /kurang Rp\s?120\.000/,
    )
    assert.match(
      slotOpenedText({ ...base, draftTotal: 500_000 }).body,
      /sudah memenuhi/,
    )
    assert.doesNotMatch(
      slotOpenedText({ ...base, minPurchase: null, draftTotal: 0 }).body,
      /minimal/i,
    )
  })

  it('pengingat hanya untuk draft yang sudah diisi tapi masih kurang', () => {
    const base = { eventName: 'Bazaar', closesAt, minPurchase: 500_000 }
    assert.equal(minReminderText({ ...base, draftTotal: 0 }), null)
    assert.equal(minReminderText({ ...base, draftTotal: 500_000 }), null)
    assert.match(
      minReminderText({ ...base, draftTotal: 380_000 })?.body ?? '',
      /Kurang Rp\s?120\.000/,
    )
  })

  it('perubahan minimal: tetapkan, ubah, hapus, atau tidak berubah', () => {
    const name = { eventName: 'Bazaar' }
    assert.equal(minChangedText({ ...name, previous: 1, next: 1 }), null)
    assert.match(
      minChangedText({ ...name, previous: null, next: 500_000 })?.body ?? '',
      /menetapkan/,
    )
    assert.match(
      minChangedText({ ...name, previous: 300_000, next: 500_000 })?.body ?? '',
      /dari Rp\s?300\.000 menjadi Rp\s?500\.000/,
    )
    assert.match(
      minChangedText({ ...name, previous: 300_000, next: null })?.body ?? '',
      /menghapus/,
    )
  })
})
