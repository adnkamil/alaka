import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { mergeReviewedRows } from './partner-review-merge'
import type { ReviewRow } from './submit-review-queries'

function row(over: Partial<ReviewRow>): ReviewRow {
  return {
    kind: 'satuan',
    id: 'r',
    label: '',
    productName: 'Kingu Airlie Polo',
    size: 'L',
    variation: 'Rosewood',
    unitPrice: 30000,
    qty: 1,
    status: 'disetujui',
    bundleId: null,
    partnerVariantId: null,
    stock: null,
    pricing: null,
    addedAt: new Date(0),
    ...over,
  }
}

describe('mergeReviewedRows', () => {
  it('menggabungkan satuan dan komponen paket jadi disetujui sebagian', () => {
    const [m, ...rest] = mergeReviewedRows([
      row({ id: 'a', qty: 2 }),
      row({ id: 'b', kind: 'komponen', qty: 1, status: 'disanggah' }),
    ])
    assert.equal(rest.length, 0)
    assert.equal(m.requested, 3)
    assert.equal(m.approved, 2)
    assert.equal(m.status, 'sebagian')
  })

  it('semua disetujui, semua ditolak, semua dibatalkan', () => {
    assert.equal(mergeReviewedRows([row({ qty: 2 }), row({ kind: 'komponen' })])[0].status, 'disetujui')
    assert.equal(mergeReviewedRows([row({ status: 'disanggah' })])[0].status, 'ditolak')
    assert.equal(mergeReviewedRows([row({ status: 'dibatalkan' })])[0].status, 'dibatalkan')
  })

  it('tidak menggabungkan varian berbeda', () => {
    assert.equal(mergeReviewedRows([row({}), row({ size: 'M' })]).length, 2)
  })
})

const paket2 = (qty: number, bundlePrice = 50000) => ({
  ruleName: 'Paket 2',
  bundlePrice,
  bundlePcs: 2,
  qty,
})

/** Rincian harga ringkas: [jenis, pcs, harga]. */
function partsOf(m: ReturnType<typeof mergeReviewedRows>[number]) {
  return m.priceParts.map((p) => [
    p.kind,
    p.qty,
    p.kind === 'paket' ? p.bundlePrice : p.unitPrice,
  ])
}

describe('mergeReviewedRows dengan harga', () => {
  it('satu baris per varian: bagian paket dan sisa satuan di baris yang sama', () => {
    const rows = mergeReviewedRows(
      [
        row({ id: 'a', qty: 3 }),
        row({ id: 'b', kind: 'komponen', qty: 1, status: 'disanggah' }),
      ],
      { a: [paket2(2)] },
    )
    assert.equal(rows.length, 1)
    const [m] = rows
    assert.deepEqual([m.requested, m.approved, m.status], [4, 3, 'sebagian'])
    assert.deepEqual(partsOf(m), [
      ['paket', 2, 50000],
      ['satuan', 1, 30000],
    ])
    assert.equal(m.total, 50000 + 30000)
  })

  it('tombol batalkan mencakup semua barang disetujui varian itu', () => {
    const [m] = mergeReviewedRows(
      [
        row({ id: 'a', qty: 2 }),
        row({ id: 'c', kind: 'komponen', qty: 1 }),
        row({ id: 'b', kind: 'komponen', qty: 1, status: 'disanggah' }),
      ],
      { a: [paket2(2)] },
    )
    assert.deepEqual(
      m.cancelTargets.map((t) => t.id),
      ['a', 'c'],
    )
  })

  it('tanpa sisa satuan, hanya bagian paket', () => {
    const [m] = mergeReviewedRows([row({ id: 'a', qty: 2 })], {
      a: [paket2(2)],
    })
    assert.deepEqual(partsOf(m), [['paket', 2, 50000]])
  })

  it('tanpa paket: satuan berharga katalog, ditolak tanpa harga', () => {
    const [ok] = mergeReviewedRows([row({})], {})
    assert.deepEqual(partsOf(ok), [['satuan', 1, 30000]])
    const [no] = mergeReviewedRows([row({ status: 'disanggah' })], {})
    assert.deepEqual(no.priceParts, [])
    assert.equal(no.total, null)
    // Tanpa data harga sama sekali (tagihan lama): kosong.
    const [inv] = mergeReviewedRows([row({})])
    assert.equal(inv.total, null)
  })

  it('membawa stok varian ke baris gabungan', () => {
    const [m] = mergeReviewedRows([
      row({ id: 'a', qty: 1, stock: 7 }),
      row({ id: 'b', kind: 'komponen', qty: 1, stock: 7 }),
    ])
    assert.equal(m.stock, 7)
  })

  it('total: satuan = pcs x harga, paket = pcs x harga paket / pcs per paket', () => {
    const [m] = mergeReviewedRows(
      [row({ id: 'a', qty: 5, unitPrice: 30000 })],
      { a: [paket2(4, 100000)] },
    )
    assert.equal(m.total, 200000 + 30000)
  })

  it('paket campur produk: harga paket dibagi rata per pcs', () => {
    // Paket 100K berisi 2 pcs; barang ini hanya 1 pcs di dalamnya.
    const [m] = mergeReviewedRows([row({ id: 'a', qty: 1 })], {
      a: [paket2(1, 100000)],
    })
    assert.equal(m.total, 50000)
  })
})

describe('mergeReviewedRows dengan harga snapshot tagihan', () => {
  it('memakai harga satuan snapshot, bukan harga katalog saat ini', () => {
    const [m] = mergeReviewedRows(
      [row({ id: 'a', qty: 2, unitPrice: 35000 })],
      {},
      { a: 30000 },
    )
    assert.deepEqual(partsOf(m), [['satuan', 2, 30000]])
    assert.equal(m.total, 60000)
  })

  it('snapshot dari barang lain di grup tetap dipakai', () => {
    // Barang a seluruhnya masuk paket, jadi sisa satuan hanya dari b.
    const [m] = mergeReviewedRows(
      [
        row({ id: 'a', qty: 2, unitPrice: 35000 }),
        row({ id: 'b', kind: 'komponen', qty: 1, unitPrice: 35000 }),
      ],
      { a: [{ ruleName: 'Mix 2', bundlePrice: 50000, bundlePcs: 2, qty: 2 }] },
      { b: 30000 },
    )
    assert.deepEqual(partsOf(m), [
      ['paket', 2, 50000],
      ['satuan', 1, 30000],
    ])
  })
})
