import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { buildPicklist, type PicklistSourceRow } from './partner-picklist-rules'

const base = (over: Partial<PicklistSourceRow>): PicklistSourceRow => ({
  productName: 'Kana Pants',
  size: 'M',
  variation: 'Marine Cove',
  brandName: 'Toko A',
  qty: 1,
  provided: false,
  ...over,
})

describe('buildPicklist', () => {
  it('menjumlahkan qty per produk, ukuran, dan variasi', () => {
    const out = buildPicklist([
      base({ qty: 2 }),
      base({ qty: 1, brandName: 'Toko B' }),
      base({ qty: 3 }),
    ])
    assert.equal(out.length, 1)
    assert.equal(out[0].requested, 6)
    assert.deepEqual(out[0].jastipers, ['Toko A', 'Toko B'])
  })

  it('menggabungkan barang satuan dan barang dari paket', () => {
    const out = buildPicklist([base({ qty: 1 }), base({ qty: 4 })])
    assert.equal(out.length, 1)
    assert.equal(out[0].requested, 5)
  })

  it('memisahkan qty diminta dan qty disediakan', () => {
    const out = buildPicklist([
      base({ qty: 3, provided: true }),
      base({ qty: 2 }),
    ])
    assert.equal(out[0].requested, 5)
    assert.equal(out[0].provided, 3)
  })

  it('memisahkan variasi berbeda', () => {
    const out = buildPicklist([base({}), base({ variation: 'Cream' })])
    assert.equal(out.length, 2)
  })

  it('mengabaikan qty nol atau negatif', () => {
    assert.equal(buildPicklist([base({ qty: 0 })]).length, 0)
  })
})
