import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  MAX_DISCOUNT_TIERS,
  computeInvoiceDiscount,
  pickDiscountTier,
  sortDiscountTiers,
  tierDiscount,
  validateDiscountTiers,
} from './invoice-discount'
import type { DiscountTier } from './invoice-discount'

const pct = (
  minSubtotal: number,
  percent: number,
  maxDiscount: number | null = null,
): DiscountTier => ({ minSubtotal, type: 'percent', percent, maxDiscount })
const fixed = (minSubtotal: number, amount: number): DiscountTier => ({
  minSubtotal,
  type: 'fixed',
  amount,
})

const tiers = [pct(1_000_000, 10), pct(500_000, 5)]

test('pickDiscountTier: minimal belanja tertinggi yang tercapai', () => {
  assert.equal(pickDiscountTier(499_999, tiers), null)
  assert.equal(pickDiscountTier(500_000, tiers)?.minSubtotal, 500_000)
  assert.equal(pickDiscountTier(999_999, tiers)?.minSubtotal, 500_000)
  assert.equal(pickDiscountTier(1_000_000, tiers)?.minSubtotal, 1_000_000)
  assert.equal(pickDiscountTier(5_000_000, []), null)
})

test('tierDiscount: persen dibulatkan ke rupiah', () => {
  assert.equal(tierDiscount(333_333, pct(1, 5)), 16_667)
})

test('tierDiscount: persen dibatasi maksimum, kosong = tanpa batas', () => {
  assert.equal(tierDiscount(2_000_000, pct(1, 10, 150_000)), 150_000)
  assert.equal(tierDiscount(1_000_000, pct(1, 10, 150_000)), 100_000)
  assert.equal(tierDiscount(2_000_000, pct(1, 10, null)), 200_000)
})

test('tierDiscount: nominal tetap, tidak melebihi subtotal', () => {
  assert.equal(tierDiscount(800_000, fixed(500_000, 75_000)), 75_000)
  assert.equal(tierDiscount(50_000, fixed(1, 75_000)), 50_000)
  assert.equal(tierDiscount(0, fixed(1, 75_000)), 0)
})

test('computeInvoiceDiscount: subtotal, diskon, total', () => {
  assert.deepEqual(computeInvoiceDiscount(1_200_000, tiers), {
    subtotal: 1_200_000,
    discount: 120_000,
    total: 1_080_000,
    tier: pct(1_000_000, 10),
  })
  assert.deepEqual(computeInvoiceDiscount(300_000, tiers), {
    subtotal: 300_000,
    discount: 0,
    total: 300_000,
    tier: null,
  })
})

test('computeInvoiceDiscount: dimatikan untuk tagihan ini', () => {
  const r = computeInvoiceDiscount(1_200_000, tiers, { disabled: true })
  assert.equal(r.discount, 0)
  assert.equal(r.total, 1_200_000)
  assert.equal(r.tier, null)
})

test('computeInvoiceDiscount: jenjang campuran persen dan nominal', () => {
  const mixed = [pct(500_000, 5, 40_000), fixed(1_000_000, 75_000)]
  assert.equal(computeInvoiceDiscount(900_000, mixed).discount, 40_000)
  assert.equal(computeInvoiceDiscount(1_500_000, mixed).discount, 75_000)
})

test('sortDiscountTiers: urut minimal belanja naik', () => {
  assert.deepEqual(
    sortDiscountTiers(tiers).map((t) => t.minSubtotal),
    [500_000, 1_000_000],
  )
})

test('validateDiscountTiers: isian valid', () => {
  assert.equal(validateDiscountTiers([]), null)
  assert.equal(
    validateDiscountTiers([pct(500_000, 5), pct(1_000_000, 10, 150_000)]),
    null,
  )
  assert.equal(validateDiscountTiers([fixed(500_000, 25_000)]), null)
})

test('validateDiscountTiers: menolak isian salah', () => {
  assert.equal(validateDiscountTiers([pct(0, 5)])?.index, 0)
  assert.equal(
    validateDiscountTiers([pct(500_000, 5), fixed(500_000, 10_000)])?.index,
    1,
  )
  assert.ok(validateDiscountTiers([pct(500_000, 0)]))
  assert.ok(validateDiscountTiers([pct(500_000, 101)]))
  assert.ok(validateDiscountTiers([pct(500_000, 5, 0)]))
  assert.ok(validateDiscountTiers([fixed(500_000, 0)]))
  assert.ok(validateDiscountTiers([fixed(500_000, 500_000)]))
  assert.equal(
    validateDiscountTiers(
      Array.from({ length: MAX_DISCOUNT_TIERS + 1 }, (_, i) =>
        pct((i + 1) * 100_000, 5),
      ),
    )?.index,
    null,
  )
})
