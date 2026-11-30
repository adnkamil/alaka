import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  customerLabel,
  findCustomerByLabel,
  findCustomerForOrder,
  findDuplicateCustomer,
  phoneMatchKey,
  planCustomerSync,
  resolveCustomerForOrder,
} from './customer-matching'

/**
 * Tes pencocokan order → customer (dipakai halaman Invoice & Tagihan untuk
 * ambil no. HP + alamat kirim). Pencocokan lewat NOMOR HP, bukan nama.
 * Modulnya murni, jadi bisa diuji tanpa database (`pnpm test`).
 */

const budi = { name: 'Budi', phone: '081234566608', address: 'Jl. A' }
const adnan = { name: 'Adnan', phone: '085156832285', address: 'Jl. B' }
const tanpaHp = { name: 'Rina', phone: null, address: 'Jl. C' }

describe('customerLabel', () => {
  it('pakai 4 digit terakhir no. HP', () => {
    assert.equal(customerLabel(budi), 'Budi 6608')
  })

  it('tanpa no. HP cukup namanya', () => {
    assert.equal(customerLabel(tanpaHp), 'Rina')
    assert.equal(customerLabel({ name: 'Budi', phone: null }), 'Budi')
  })
})

describe('phoneMatchKey', () => {
  it('menyamakan semua bentuk nomor', () => {
    assert.equal(phoneMatchKey('081234566608'), '081234566608')
    assert.equal(phoneMatchKey('0812-3456-6608'), '081234566608')
    assert.equal(phoneMatchKey('+62 812 3456 6608'), '081234566608')
    assert.equal(phoneMatchKey('81234566608'), '081234566608')
  })

  it('kosong / terlalu pendek = tidak ada kunci', () => {
    assert.equal(phoneMatchKey(null), '')
    assert.equal(phoneMatchKey(''), '')
    assert.equal(phoneMatchKey('6654'), '')
  })
})

describe('findCustomerForOrder', () => {
  it('cocok lewat nomor walau bentuk penulisannya beda', () => {
    assert.equal(findCustomerForOrder([budi], '+62 812-3456-6608'), budi)
    assert.equal(findCustomerForOrder([budi], '0812 3456 6608'), budi)
  })

  it('nama di pesanan boleh beda asal nomornya sama', () => {
    // Kasus typo: pesanan "adnsn" dengan nomor milik customer "Adnan".
    assert.equal(findCustomerForOrder([adnan], '085156832285'), adnan)
  })

  it('nama sama tapi nomor beda → tidak cocok', () => {
    const budiLain = { name: 'Budi', phone: '081299990000', address: 'Jl. D' }
    assert.equal(findCustomerForOrder([budi], '081299990000'), undefined)
    assert.equal(findCustomerForOrder([budiLain], '081234566608'), undefined)
  })

  it('order tanpa nomor tidak dicocokkan, walau namanya sama', () => {
    assert.equal(findCustomerForOrder([budi], null), undefined)
    assert.equal(findCustomerForOrder([budi], ''), undefined)
    assert.equal(findCustomerForOrder([budi], undefined), undefined)
  })

  it('customer tanpa nomor tidak pernah cocok', () => {
    assert.equal(findCustomerForOrder([tanpaHp], '081234566608'), undefined)
  })

  it('daftar kosong = tidak ketemu', () => {
    assert.equal(findCustomerForOrder([], '081234566608'), undefined)
  })
})

describe('findCustomerByLabel', () => {
  it('label saran "Nama 1234" → customer-nya', () => {
    assert.equal(findCustomerByLabel([budi, adnan], 'Budi 6608'), budi)
    assert.equal(findCustomerByLabel([budi], '  budi   6608 '), budi)
  })

  it('nama polos tanpa 4 digit tidak dicocokkan', () => {
    assert.equal(findCustomerByLabel([budi], 'Budi'), undefined)
  })

  it('label bentrok dengan nomor berbeda → tidak dipilih', () => {
    const budiLain = { name: 'Budi', phone: '089900006608', address: null }
    assert.equal(findCustomerByLabel([budi, budiLain], 'Budi 6608'), undefined)
  })

  it('customer dobel (nama + nomor sama) tetap ketemu', () => {
    const budiDobel = { ...budi, address: null }
    assert.equal(findCustomerByLabel([budi, budiDobel], 'Budi 6608'), budi)
  })
})

describe('resolveCustomerForOrder', () => {
  it('pesanan tanpa nomor → pakai label di nama', () => {
    assert.equal(
      resolveCustomerForOrder([budi], {
        customerName: 'Budi 6608',
        customerPhone: null,
      }),
      budi,
    )
  })

  it('pesanan dengan nomor → nomor yang menentukan', () => {
    assert.equal(
      resolveCustomerForOrder([budi, adnan], {
        customerName: 'Budi 6608',
        customerPhone: '085156832285',
      }),
      adnan,
    )
  })
})

describe('findDuplicateCustomer', () => {
  it('nomor sama walau beda penulisan → dobel', () => {
    const result = findDuplicateCustomer([budi], {
      name: 'Budi Baru',
      phone: '+62 812-3456-6608',
    })
    assert.equal(result!.customer, budi)
    assert.equal(result!.reason, 'phone')
  })

  it('nomor beda → bukan dobel walau namanya sama', () => {
    assert.equal(
      findDuplicateCustomer([budi], { name: 'Budi', phone: '081299990000' }),
      undefined,
    )
  })

  it('tanpa nomor: nama sama dengan customer tanpa nomor → dobel', () => {
    assert.equal(
      findDuplicateCustomer([tanpaHp], { name: ' rina ', phone: '' })?.reason,
      'name',
    )
    assert.equal(findDuplicateCustomer([budi], { name: 'Budi' }), undefined)
  })
})

describe('planCustomerSync', () => {
  it('nomor baru → customer baru dengan nama dari file', () => {
    const plan = planCustomerSync(
      [{ customerName: 'Sari', customerPhone: '+62 811-1111-2222' }],
      [budi],
    )
    assert.deepEqual(plan.toCreate, [{ name: 'Sari', phone: '081111112222' }])
    assert.deepEqual(plan.nameMismatches, [])
  })

  it('nomor sudah ada → tidak dibuat, nama beda dicatat', () => {
    const plan = planCustomerSync(
      [
        { customerName: 'budi', customerPhone: '081234566608' },
        { customerName: 'Adnan Jkt', customerPhone: '085156832285' },
      ],
      [budi, adnan],
    )
    assert.deepEqual(plan.toCreate, [])
    assert.deepEqual(plan.nameMismatches, [
      { importName: 'Adnan Jkt', customerName: 'Adnan' },
    ])
  })

  it('tanpa nomor dilewati, nomor dobel di file cukup sekali', () => {
    const plan = planCustomerSync(
      [
        { customerName: 'Rina', customerPhone: null },
        { customerName: 'Sari', customerPhone: '081111112222' },
        { customerName: 'Sari Kak', customerPhone: '0811-1111-2222' },
      ],
      [],
    )
    assert.deepEqual(plan.toCreate, [{ name: 'Sari', phone: '081111112222' }])
  })
})
