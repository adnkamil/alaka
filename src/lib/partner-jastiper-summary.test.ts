import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  matchesQuickFilter,
  summarizeJastiper,
} from './partner-jastiper-summary'
import type {
  JastiperEventStat,
  PartnerJastiperRow,
} from './partner-jastiper-summary'

function stat(over: Partial<JastiperEventStat>): JastiperEventStat {
  return {
    calendarEventId: 'ev-1',
    eventName: 'Event 1',
    eventDate: '2026-01-10',
    joinedAt: new Date('2026-01-01T00:00:00Z'),
    submitCount: 0,
    invoiceCount: 0,
    billedPcs: 0,
    billedAmount: 0,
    outstandingAmount: 0,
    ...over,
  }
}

const row: PartnerJastiperRow = {
  brandId: 'b-1',
  brandName: 'Toko A',
  avatarUpdatedAt: null,
  waNumber: null,
  events: [
    stat({
      calendarEventId: 'ev-2',
      eventName: 'Event 2',
      eventDate: '2026-03-01',
      submitCount: 3,
      invoiceCount: 2,
      billedPcs: 10,
      billedAmount: 500_000,
      outstandingAmount: 200_000,
    }),
    stat({ submitCount: 1 }),
  ],
}

describe('ringkasan jastiper lintas event', () => {
  it('menjumlah semua event', () => {
    const s = summarizeJastiper(row)
    assert.equal(s.eventCount, 2)
    assert.equal(s.submitCount, 4)
    assert.equal(s.billedPcs, 10)
    assert.equal(s.billedAmount, 500_000)
    assert.equal(s.outstandingAmount, 200_000)
  })

  it('filter event hanya menghitung event itu', () => {
    const s = summarizeJastiper(row, 'ev-1')
    assert.equal(s.eventCount, 1)
    assert.equal(s.submitCount, 1)
    assert.equal(s.billedAmount, 0)
  })

  it('filter belum lunas', () => {
    assert.equal(
      matchesQuickFilter(summarizeJastiper(row), 'belum_lunas'),
      true,
    )
    assert.equal(
      matchesQuickFilter(summarizeJastiper(row, 'ev-1'), 'belum_lunas'),
      false,
    )
    assert.equal(
      matchesQuickFilter(summarizeJastiper(row, 'ev-1'), 'semua'),
      true,
    )
  })
})
