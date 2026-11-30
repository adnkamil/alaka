/**
 * Pencocokan order → customer.
 *
 * Order cuma menyimpan `customer_name` (varchar) + `customer_phone`, TIDAK ada
 * foreign key ke tabel `customers`. Jadi waktu halaman Invoice/Tagihan butuh
 * data tambahan milik pelanggan (no. HP, dan alamat kirim), order dicocokkan
 * balik ke daftar Customer milik jastiper lewat **nomor HP**.
 *
 * Nama TIDAK dipakai untuk mencocokkan: nama di pesanan bisa berbeda dengan
 * nama di Customer (typo, singkatan, atau label "Nama 6608" dari saran), tapi
 * nomor HP pelanggan yang sama berarti orang yang sama.
 *
 * Modul ini sengaja murni (tanpa `db`) supaya aturannya bisa diuji tanpa
 * database — sama seperti `fee-suggestions.ts` dan `order-totals.ts`.
 */

import { toLocalPhoneNumber } from './format'

/** Bagian customer yang dibutuhkan buat mencocokkan + label saran. */
export interface MatchableCustomer {
  name: string
  phone?: string | null
}

/**
 * Label saran customer: "Nama 4digitTerakhirHP" kalau nomornya ada, kalau tidak
 * cukup namanya. Dipakai `AddOrderSheet` waktu menampilkan/mengisi saran.
 */
export function customerLabel(customer: MatchableCustomer) {
  const last4 = (customer.phone ?? '').replace(/\D/g, '').slice(-4)
  return last4 ? `${customer.name} ${last4}` : customer.name
}

/**
 * Kunci pencocokan nomor: semua bentuk ("0812-3456-6608", "+62 812 3456 6608",
 * "81234566608") diubah ke bentuk lokal "081234566608". Kosong kalau nomor
 * tidak ada atau terlalu pendek untuk dianggap nomor.
 */
export function phoneMatchKey(phone: string | null | undefined): string {
  const local = toLocalPhoneNumber(phone)
  return local.length >= 8 ? local : ''
}

/**
 * Cari customer yang nomor HP-nya sama dengan `customerPhone` sebuah order.
 *
 * - Order tanpa nomor (atau nomornya tidak valid) → `undefined`. Nama tidak
 *   dipakai sebagai cadangan.
 * - Customer tanpa nomor tidak pernah cocok.
 * - Kalau ada lebih dari satu customer dengan nomor yang sama, yang pertama
 *   di daftar yang dipakai.
 *
 * Tidak ketemu = `undefined` (halaman invoice tetap jalan, cuma tanpa info
 * tambahan).
 */
export function findCustomerForOrder<T extends MatchableCustomer>(
  customers: Array<T>,
  customerPhone: string | null | undefined,
): T | undefined {
  const key = phoneMatchKey(customerPhone)
  if (!key) return undefined

  return customers.find((customer) => phoneMatchKey(customer.phone) === key)
}

/**
 * Cari customer dari label saran ("Nama 4digitTerakhirHP") yang tersimpan
 * sebagai nama pesanan. Form pesanan mengisi nama dengan `customerLabel` waktu
 * saran dipilih, jadi label itu cukup untuk tahu customer mana yang dimaksud.
 *
 * Hanya label lengkap dengan 4 digit HP yang dicocokkan (nama polos tetap tidak
 * dipakai, lihat catatan di atas), dan hasilnya harus tunggal: kalau dua
 * customer punya label yang sama, tidak ada yang dipilih.
 */
export function findCustomerByLabel<T extends MatchableCustomer>(
  customers: Array<T>,
  customerName: string | null | undefined,
): T | undefined {
  const target = normalizeLabel(customerName)
  if (!/\s\d{4}$/.test(target)) return undefined

  const matches = customers.filter(
    (customer) =>
      phoneMatchKey(customer.phone) &&
      normalizeLabel(customerLabel(customer)) === target,
  )
  // Customer dobel (nama + nomor sama) tetap dianggap satu orang.
  const keys = new Set(matches.map((customer) => phoneMatchKey(customer.phone)))
  return keys.size === 1 ? matches[0] : undefined
}

/**
 * Customer untuk sebuah pesanan: lewat nomor HP pesanan dulu, kalau pesanan
 * belum punya nomor baru lewat label saran di nama pesanan.
 */
export function resolveCustomerForOrder<T extends MatchableCustomer>(
  customers: Array<T>,
  order: { customerName: string; customerPhone: string | null | undefined },
): T | undefined {
  if (phoneMatchKey(order.customerPhone)) {
    return findCustomerForOrder(customers, order.customerPhone)
  }
  return findCustomerByLabel(customers, order.customerName)
}

/** Dipakai cek duplikat di daftar Customer: nama sama tanpa beda huruf/spasi. */
export function normalizeCustomerName(name: string) {
  return name.trim().replace(/\s+/g, ' ').toLowerCase()
}

function normalizeLabel(label: string | null | undefined) {
  return normalizeCustomerName(label ?? '')
}

/**
 * Customer yang bentrok dengan input baru: nomor HP sama (bentuk penulisan
 * apa pun), atau nama sama kalau dua-duanya tanpa nomor.
 */
export function findDuplicateCustomer<T extends MatchableCustomer>(
  customers: Array<T>,
  input: { name: string; phone?: string | null },
): { customer: T; reason: 'phone' | 'name' } | undefined {
  const key = phoneMatchKey(input.phone)
  if (key) {
    const customer = customers.find((c) => phoneMatchKey(c.phone) === key)
    return customer ? { customer, reason: 'phone' } : undefined
  }
  const name = normalizeCustomerName(input.name)
  const customer = customers.find(
    (c) => !phoneMatchKey(c.phone) && normalizeCustomerName(c.name) === name,
  )
  return customer ? { customer, reason: 'name' } : undefined
}

export interface CustomerSyncPlan {
  /** Nomor baru dari import → ditambahkan sebagai customer, nama dari file. */
  toCreate: Array<{ name: string; phone: string }>
  /**
   * Nomor sudah terdaftar tapi namanya beda dengan di file. Nama di daftar
   * Customer TIDAK diubah; ini cuma buat diberitahukan di pratinjau.
   */
  nameMismatches: Array<{ importName: string; customerName: string }>
}

/**
 * Aturan simpan customer dari import Excel:
 *
 * - Nomor yang belum ada di daftar Customer → customer baru (nama dari file).
 * - Nomor yang sudah ada → tidak diubah. Nomor HP itu identitasnya; nama di
 *   Customer sudah dirapikan jastiper, jadi tidak ditimpa nama dari file.
 * - Baris tanpa nomor (atau nomor tidak valid) → dilewati.
 * - Satu nomor muncul beberapa kali di file → satu customer, nama baris pertama.
 */
export function planCustomerSync(
  imported: Array<{ customerName: string; customerPhone?: string | null }>,
  existing: Array<MatchableCustomer>,
): CustomerSyncPlan {
  const plan: CustomerSyncPlan = { toCreate: [], nameMismatches: [] }
  const seen = new Set<string>()

  for (const row of imported) {
    const key = phoneMatchKey(row.customerPhone)
    if (!key || seen.has(key)) continue
    seen.add(key)

    const match = existing.find((c) => phoneMatchKey(c.phone) === key)
    if (!match) {
      plan.toCreate.push({ name: row.customerName.trim(), phone: key })
    } else if (
      normalizeCustomerName(match.name) !==
      normalizeCustomerName(row.customerName)
    ) {
      plan.nameMismatches.push({
        importName: row.customerName.trim(),
        customerName: match.name,
      })
    }
  }

  return plan
}
