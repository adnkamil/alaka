import assert from 'node:assert/strict'
import test from 'node:test'
import {
  canRecheck,
  currentWibMonth,
  formatMonthLabel,
  recentWibMonths,
  shortOrderId,
  transactionStatus,
  wibMonthRange,
} from './admin-transaction-rules'
import { midtransFailureNote } from './midtrans-rules'

const NOW = new Date('2026-12-04T10:00:00Z')
const base = { externalId: 'PRO-x', paymentExpiresAt: null, reviewNote: null }

test('PRO aktif atau berakhir dihitung lunas', () => {
  assert.equal(transactionStatus({ ...base, kind: 'pro', status: 'active' }, NOW), 'paid')
  assert.equal(transactionStatus({ ...base, kind: 'pro', status: 'expired' }, NOW), 'paid')
  assert.equal(transactionStatus({ ...base, kind: 'topup', status: 'approved' }, NOW), 'paid')
})

test('pending Midtrans: menunggu bayar sampai batasnya lewat', () => {
  const open = { ...base, kind: 'topup' as const, status: 'pending' }
  assert.equal(
    transactionStatus({ ...open, paymentExpiresAt: '2026-12-04T11:00:00Z' }, NOW),
    'awaiting_payment',
  )
  assert.equal(
    transactionStatus({ ...open, paymentExpiresAt: '2026-12-04T09:00:00Z' }, NOW),
    'expired',
  )
})

test('pending tanpa order Midtrans = pengajuan manual lama', () => {
  assert.equal(
    transactionStatus({ ...base, kind: 'pro', status: 'pending', externalId: null }, NOW),
    'awaiting_review',
  )
})

test('ditolak karena kedaluwarsa dibedakan dari gagal', () => {
  const rejected = { ...base, kind: 'pro' as const, status: 'rejected' }
  assert.equal(
    transactionStatus({ ...rejected, reviewNote: midtransFailureNote('expire') }, NOW),
    'expired',
  )
  assert.equal(
    transactionStatus({ ...rejected, reviewNote: midtransFailureNote('cancel') }, NOW),
    'failed',
  )
  assert.equal(transactionStatus({ ...rejected, reviewNote: 'Bukti palsu' }, NOW), 'failed')
})

test('cek ulang hanya untuk order Midtrans yang belum lunas', () => {
  assert.equal(canRecheck('PRO-x', 'expired'), true)
  assert.equal(canRecheck('PRO-x', 'paid'), false)
  assert.equal(canRecheck(null, 'awaiting_review'), false)
})

test('rentang bulan memakai jam dinding WIB', () => {
  const { start, end } = wibMonthRange('2026-12')
  assert.equal(start.toISOString(), '2026-11-30T17:00:00.000Z')
  assert.equal(end.toISOString(), '2026-12-31T17:00:00.000Z')
  assert.throws(() => wibMonthRange('2026-13'))
})

test('daftar bulan terakhir melewati pergantian tahun', () => {
  assert.deepEqual(recentWibMonths(3, new Date('2027-01-10T00:00:00Z')), [
    '2027-01',
    '2026-12',
    '2026-11',
  ])
  assert.equal(formatMonthLabel('2026-12'), 'Desember 2026')
})

test('order ID dipendekkan setelah 8 karakter pertama id', () => {
  assert.equal(shortOrderId('PRO-0b6f1c8e-2f7a-4f1e-9a51-3c2d4e5f6a7b'), 'PRO-0b6f1c8e…')
  assert.equal(shortOrderId('TOPUP-0b6f1c8e-2f7a'), 'TOPUP-0b6f1c8e…')
  assert.equal(shortOrderId('PRO-abc'), 'PRO-abc')
})

test('bulan berjalan mengikuti WIB, bukan UTC', () => {
  assert.equal(currentWibMonth(new Date('2026-11-30T18:00:00Z')), '2026-12')
  assert.equal(currentWibMonth(new Date('2026-11-30T16:00:00Z')), '2026-11')
})
