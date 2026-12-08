import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { priceSubmission, rowPriceParts } from './submission-pricing'
import type { PricingRow } from './submission-pricing'
import type { PoolRule } from './partner-invoice-pooling'

const rule: PoolRule = {
  id: 'r1',
  name: 'Mix 2',
  minQty: 2,
  bundlePrice: 100000,
  productIds: ['p1'],
}

function row(over: Partial<PricingRow>): PricingRow {
  return {
    id: 'a',
    label: 'Kingu Achava (M)',
    qty: 1,
    price: { productId: 'p1', size: null, price: 60000 },
    addedAt: new Date(0),
    ...over,
  }
}

describe('priceSubmission', () => {
  it('memaketkan pcs menurut aturan, sisanya satuan', () => {
    const { amount, prices } = priceSubmission([row({ qty: 3 })], [rule])
    assert.equal(amount, 100000 + 60000)
    assert.deepEqual(prices.paketByItem.a, [
      { ruleName: 'Mix 2', bundlePrice: 100000, bundlePcs: 2, qty: 2 },
    ])
    assert.equal(prices.unitPriceByItem.a, 60000)
  })

  it('dihitung ulang saat jumlah dapat berkurang: paket pecah jadi satuan', () => {
    const { amount, prices } = priceSubmission([row({ qty: 1 })], [rule])
    assert.equal(amount, 60000)
    assert.equal(prices.paketByItem.a, undefined)
  })

  it('melewati barang tanpa harga dan baris 0 pcs', () => {
    const { amount } = priceSubmission(
      [row({ id: 'x', price: null, qty: 5 }), row({ id: 'y', qty: 0 })],
      [rule],
    )
    assert.equal(amount, 0)
  })

  it('paket bisa dibentuk dari dua baris berbeda', () => {
    const { amount } = priceSubmission(
      [row({ id: 'a' }), row({ id: 'b', addedAt: new Date(1) })],
      [rule],
    )
    assert.equal(amount, 100000)
  })
})

describe('rowPriceParts', () => {
  it('memisah bagian paket dan satuan satu baris', () => {
    const { prices } = priceSubmission([row({ qty: 3 })], [rule])
    const { parts, total } = rowPriceParts(['a'], 3, prices, 60000)
    assert.deepEqual(
      parts.map((p) => [p.kind, p.qty]),
      [
        ['paket', 2],
        ['satuan', 1],
      ],
    )
    assert.equal(total, 160000)
  })

  it('tanpa harga sama sekali: total null', () => {
    const { total } = rowPriceParts(
      ['a'],
      2,
      { paketByItem: {}, unitPriceByItem: {} },
      null,
    )
    assert.equal(total, null)
  })
})
