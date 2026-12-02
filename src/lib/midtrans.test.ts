import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { verifyMidtransSignature } from './midtrans'

const SERVER_KEY = 'SB-Mid-server-test'

function sign(orderId: string, statusCode: string, gross: string) {
  return createHash('sha512')
    .update(`${orderId}${statusCode}${gross}${SERVER_KEY}`)
    .digest('hex')
}

test('signature Midtrans yang benar diterima', () => {
  const payload = {
    order_id: 'PRO-abc',
    status_code: '200',
    gross_amount: '49000.00',
    signature_key: sign('PRO-abc', '200', '49000.00'),
  }
  assert.equal(verifyMidtransSignature(payload, SERVER_KEY), true)
})

test('signature yang diubah atau hilang ditolak', () => {
  const good = sign('PRO-abc', '200', '49000.00')
  assert.equal(
    verifyMidtransSignature(
      { order_id: 'PRO-abc', status_code: '200', gross_amount: '1.00', signature_key: good },
      SERVER_KEY,
    ),
    false,
  )
  assert.equal(
    verifyMidtransSignature(
      { order_id: 'PRO-abc', status_code: '200', gross_amount: '49000.00' },
      SERVER_KEY,
    ),
    false,
  )
  assert.equal(
    verifyMidtransSignature(
      { order_id: 'PRO-abc', status_code: '200', gross_amount: '49000.00', signature_key: good },
      'kunci-lain',
    ),
    false,
  )
})
