import assert from 'node:assert/strict'
import test from 'node:test'
import { isSizeOrderSorted, sortSizes } from './size-order.ts'

test('ukuran huruf diurutkan dari kecil ke besar', () => {
  assert.deepEqual(sortSizes(['XL', 'M', 'L', 'S']), ['S', 'M', 'L', 'XL'])
  assert.deepEqual(sortSizes(['3XL', 'XXL', 'XS', 'xl', 'm']), ['XS', 'm', 'xl', 'XXL', '3XL'])
  assert.deepEqual(sortSizes(['2XS', 'XXXS', 'S']), ['XXXS', '2XS', 'S'])
})

test('ukuran angka diurutkan sebagai angka, setelah ukuran huruf', () => {
  assert.deepEqual(sortSizes(['40', '39', '38.5', '41,5']), ['38.5', '39', '40', '41,5'])
  assert.deepEqual(sortSizes(['30', 'L', '28']), ['L', '28', '30'])
})

test('all size di belakang, ukuran tak dikenal tetap urutan aslinya', () => {
  assert.deepEqual(sortSizes(['All size', 'Anak', 'M', 'Dewasa', 'S']), [
    'S',
    'M',
    'All size',
    'Anak',
    'Dewasa',
  ])
})

test('isSizeOrderSorted', () => {
  assert.equal(isSizeOrderSorted(['S', 'M', 'L', 'XL']), true)
  assert.equal(isSizeOrderSorted(['XL', 'M', 'L', 'S']), false)
  assert.equal(isSizeOrderSorted([]), true)
})
