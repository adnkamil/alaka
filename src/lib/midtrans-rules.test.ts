import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildMidtransOrderId,
  isPaymentWindowOver,
  midtransOutcome,
  parseMidtransOrderId,
  paymentMethodFromMidtrans,
  sameAmount,
  toMidtransAmount,
} from './midtrans-rules'

const ID = '0b6f1c8e-2f7a-4f1e-9a51-3c2d4e5f6a7b'

test('order id bolak-balik untuk PRO dan top up', () => {
  assert.deepEqual(parseMidtransOrderId(buildMidtransOrderId('pro', ID)), {
    kind: 'pro',
    rowId: ID,
  })
  assert.deepEqual(parseMidtransOrderId(buildMidtransOrderId('topup', ID)), {
    kind: 'topup',
    rowId: ID,
  })
})

test('order id asing atau rusak ditolak', () => {
  assert.equal(parseMidtransOrderId('ORDER-123'), null)
  assert.equal(parseMidtransOrderId('PRO-bukan-uuid'), null)
  assert.equal(parseMidtransOrderId(`PRO-${ID}x`), null)
})

test('status Midtrans dipetakan ke hasil ALAKA', () => {
  assert.equal(midtransOutcome('settlement'), 'paid')
  assert.equal(midtransOutcome('capture', 'accept'), 'paid')
  assert.equal(midtransOutcome('capture', 'challenge'), 'pending')
  assert.equal(midtransOutcome('capture', 'deny'), 'failed')
  assert.equal(midtransOutcome('pending'), 'pending')
  assert.equal(midtransOutcome('expire'), 'failed')
  assert.equal(midtransOutcome('cancel'), 'failed')
  assert.equal(midtransOutcome('deny'), 'failed')
  assert.equal(midtransOutcome('refund'), 'ignored')
  assert.equal(midtransOutcome('chargeback'), 'ignored')
})

test('jenis pembayaran dipetakan ke kolom payment_method', () => {
  assert.equal(paymentMethodFromMidtrans('qris'), 'qris')
  assert.equal(paymentMethodFromMidtrans('gopay'), 'wallet')
  assert.equal(paymentMethodFromMidtrans('bank_transfer'), 'bank')
  assert.equal(paymentMethodFromMidtrans('credit_card'), null)
  assert.equal(paymentMethodFromMidtrans(undefined), null)
})

test('nominal Midtrans harus rupiah bulat positif', () => {
  assert.equal(toMidtransAmount('49000.00'), 49000)
  assert.equal(toMidtransAmount(10000), 10000)
  assert.throws(() => toMidtransAmount('0'))
  assert.throws(() => toMidtransAmount('49000.50'))
  assert.throws(() => toMidtransAmount('abc'))
})

test('gross_amount dibandingkan per sen', () => {
  assert.equal(sameAmount('49000.00', '49000'), true)
  assert.equal(sameAmount('49000.00', 49000), true)
  assert.equal(sameAmount('48999.00', '49000.00'), false)
})

test('batas bayar', () => {
  const now = new Date('2026-12-02T10:00:00Z')
  assert.equal(isPaymentWindowOver(null, now), false)
  assert.equal(isPaymentWindowOver(new Date('2026-12-02T10:30:00Z'), now), false)
  assert.equal(isPaymentWindowOver(new Date('2026-12-02T09:59:00Z'), now), true)
})
