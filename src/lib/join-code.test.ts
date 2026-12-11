import assert from 'node:assert/strict'
import test from 'node:test'
import {
  JOIN_CODE_ALPHABET,
  JOIN_CODE_LENGTH,
  accountAge,
  generateJoinCode,
  isJoinCodeFormat,
  joinCodePath,
  normalizeJoinCode,
} from './join-code'

test('generateJoinCode memakai huruf yang tidak membingungkan', () => {
  let n = 0
  const code = generateJoinCode((max) => n++ % max)
  assert.equal(code.length, JOIN_CODE_LENGTH)
  assert.equal(code, JOIN_CODE_ALPHABET.slice(0, JOIN_CODE_LENGTH))
  assert.ok(isJoinCodeFormat(code))
  for (const ch of 'O0I1L') assert.ok(!JOIN_CODE_ALPHABET.includes(ch))
})

test('normalizeJoinCode merapikan kode yang diketik atau disalin', () => {
  assert.equal(normalizeJoinCode(' abcd-efgh '), 'ABCDEFGH')
  assert.equal(normalizeJoinCode('ab cd.ef_gh'), 'ABCDEFGH')
})

test('isJoinCodeFormat menolak panjang atau huruf yang salah', () => {
  assert.ok(isJoinCodeFormat('ABCDEFGH'))
  assert.ok(!isJoinCodeFormat('ABCDEFG'))
  assert.ok(!isJoinCodeFormat('ABCDEFGHJ'))
  assert.ok(!isJoinCodeFormat('ABCDEFG0'))
  assert.ok(!isJoinCodeFormat('abcdefgh'))
})

test('joinCodePath', () => {
  assert.equal(joinCodePath('ABCDEFGH'), '/gabung/ABCDEFGH')
})

test('accountAge memilih satuan terbesar yang sudah penuh', () => {
  const now = new Date('2026-12-10T00:00:00Z')
  const ago = (days: number) => new Date(now.getTime() - days * 86_400_000)
  assert.deepEqual(accountAge(ago(0), now), { value: 0, unit: 'day' })
  assert.deepEqual(accountAge(ago(2), now), { value: 2, unit: 'day' })
  assert.deepEqual(accountAge(ago(29), now), { value: 29, unit: 'day' })
  assert.deepEqual(accountAge(ago(245), now), { value: 8, unit: 'month' })
  assert.deepEqual(accountAge(ago(800), now), { value: 2, unit: 'year' })
  // Jam perangkat sedikit di belakang server: tidak jadi negatif.
  assert.deepEqual(accountAge(ago(-1), now), { value: 0, unit: 'day' })
})
