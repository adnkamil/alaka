import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { itemPriceRows, itemPricesOf } from './invoice-item-prices'

describe('itemPriceRows', () => {
  it('mencatat sisa satuan dan bagian paket per barang', () => {
    const rows = itemPriceRows(
      [
        { submissionId: 's', kind: 'satuan', qty: 1, unitPrice: 30000, itemId: 'a' },
        // Baris paket dan baris tanpa itemId tidak dicatat dari lines.
        { submissionId: 's', kind: 'paket', qty: 1, unitPrice: 50000 },
        { submissionId: 's', kind: 'satuan', qty: 1, unitPrice: 9000 },
      ],
      [
        {
          ruleName: 'Mix 3',
          bundlePrice: 75000,
          parts: [
            { itemId: 'a', submissionId: 's', qty: 2 },
            { itemId: 'b', submissionId: 's', qty: 1 },
          ],
        },
      ],
    )
    assert.deepEqual(
      rows.map((r) => [r.itemId, r.kind, r.qty, r.unitPrice, r.bundlePcs]),
      [
        ['a', 'satuan', 1, 30000, null],
        ['a', 'paket', 2, 75000, 3],
        ['b', 'paket', 1, 75000, 3],
      ],
    )
  })
})

describe('itemPricesOf', () => {
  it('menggabungkan paket yang aturan dan harganya sama', () => {
    const prices = itemPricesOf([
      { itemId: 'a', submissionId: 's', kind: 'paket', qty: 2, unitPrice: 75000, ruleName: 'Mix 3', bundlePcs: 3 },
      { itemId: 'a', submissionId: 's', kind: 'paket', qty: 3, unitPrice: 75000, ruleName: 'Mix 3', bundlePcs: 3 },
      { itemId: 'a', submissionId: 's', kind: 'satuan', qty: 1, unitPrice: 30000, ruleName: null, bundlePcs: null },
    ])
    assert.deepEqual(prices.paketByItem.a, [
      { ruleName: 'Mix 3', bundlePrice: 75000, bundlePcs: 3, qty: 5 },
    ])
    assert.equal(prices.unitPriceByItem.a, 30000)
  })
})
