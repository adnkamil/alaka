// Urutan ukuran baju/celana/sepatu dari terkecil ke terbesar, untuk tombol
// "Urutkan otomatis" di editor varian partner. Tanpa import database.

/** XS, S, M, L, XL, 2XL, XXL, 3XL, ... (huruf besar/kecil sama saja). */
const LETTER_SIZE = /^(\d*)(x*)(s|m|l)$/i
/** 39, 40.5, 28 ... (sepatu, lingkar pinggang). */
const NUMBER_SIZE = /^\d{1,3}(?:[.,]\d)?$/
/** All size, free size, one size, freesize: selalu di belakang. */
const ALL_SIZE = /^(?:all|free|one) ?size$/i

/**
 * Peringkat satu ukuran. Grup: 0 = huruf (XS..5XL), 1 = angka, 2 = all size,
 * 3 = tidak dikenali (urutan aslinya dipertahankan).
 */
function sizeRank(raw: string): [group: number, value: number] {
  const name = raw.trim()
  const letter = LETTER_SIZE.exec(name)
  if (letter) {
    const [, digits, xs, base] = letter
    // "2XL" = dua X; "XXL" juga dua X. Bentuk campur seperti "2XXL" tidak dikenali.
    if (digits && xs.length !== 1) return [3, 0]
    const extra = digits ? Number(digits) : xs.length
    const b = base.toLowerCase()
    if (b === 'm') return extra === 0 ? [0, 0] : [3, 0]
    return [0, b === 's' ? -(extra + 1) : extra + 1]
  }
  if (NUMBER_SIZE.test(name)) return [1, Number(name.replace(',', '.'))]
  if (ALL_SIZE.test(name)) return [2, 0]
  return [3, 0]
}

/** Urutkan ukuran dari terkecil ke terbesar. Ukuran yang tidak dikenali tetap di belakang sesuai urutan semula. */
export function sortSizes(sizes: ReadonlyArray<string>): Array<string> {
  return sizes
    .map((name, index) => ({ name, index, rank: sizeRank(name) }))
    .sort(
      (a, b) =>
        a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1] || a.index - b.index,
    )
    .map(({ name }) => name)
}

/** True kalau urutannya sudah sama dengan hasil `sortSizes`. */
export function isSizeOrderSorted(sizes: ReadonlyArray<string>): boolean {
  const sorted = sortSizes(sizes)
  return sorted.every((name, i) => name === sizes[i])
}
