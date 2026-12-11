/**
 * Aturan kode gabung event partner. Murni (tanpa `db`) supaya aman diimpor
 * dari client dan gampang dites. Query-nya di `join-code-queries.ts`.
 *
 * Kode 8 karakter dari 31 huruf/angka yang tidak mirip satu sama lain
 * (tanpa 0/O, 1/I/L): ~850 miliar kombinasi, dan salah kode dibatasi per
 * brand, jadi tidak bisa ditebak dengan coba-coba.
 */

export const JOIN_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const JOIN_CODE_LENGTH = 8

/** Jendela dan batas salah kode per brand. */
export const JOIN_CODE_WINDOW_MS = 15 * 60 * 1000
export const MAX_WRONG_JOIN_CODES = 10

export const JOIN_REQUEST_MESSAGE_MAX = 300

export type JoinRequestStatus = 'menunggu' | 'disetujui' | 'ditolak'

/** `randomInt(n)` harus mengembalikan bilangan bulat acak 0..n-1. */
export function generateJoinCode(randomInt: (max: number) => number): string {
  let code = ''
  for (let i = 0; i < JOIN_CODE_LENGTH; i++) {
    code += JOIN_CODE_ALPHABET[randomInt(JOIN_CODE_ALPHABET.length)]
  }
  return code
}

/**
 * Rapikan kode yang diketik jastiper: huruf besar, buang spasi dan tanda
 * baca (mis. "abcd-efgh" dari chat).
 */
export function normalizeJoinCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

export function isJoinCodeFormat(code: string): boolean {
  return (
    code.length === JOIN_CODE_LENGTH &&
    [...code].every((ch) => JOIN_CODE_ALPHABET.includes(ch))
  )
}

/** Path link gabung yang dibagikan partner. */
export function joinCodePath(code: string): string {
  return `/gabung/${code}`
}

/** Kunci pembatas salah kode di tabel `login_attempts`. */
export function joinCodeThrottleKey(brandId: string): string {
  return `join-code:${brandId}`
}

/** Pesan error yang dipakai server dan ditampilkan client. */
export const JOIN_CODE_ERRORS = {
  required:
    'Event ini butuh kode dari partner. Masukkan kode atau minta bergabung.',
  invalid: 'Kode tidak cocok. Periksa lagi atau minta kode baru ke partner.',
  throttled: 'Terlalu banyak kode yang salah. Coba lagi dalam 15 menit.',
  linkInvalid:
    'Link ini sudah tidak berlaku. Minta link terbaru ke partner penyelenggara.',
  requestExists: 'Kamu sudah pernah meminta bergabung ke event ini.',
  requestNotPartnerEvent: 'Event ini bisa langsung diikuti tanpa kode.',
  requestNotFound: 'Permintaan tidak ditemukan',
  requestDecided: 'Permintaan ini sudah diputuskan.',
} as const

/**
 * Umur akun untuk kartu permintaan bergabung ("8 bulan lalu"): satuan
 * terbesar yang sudah penuh, minimal 0 hari. Diformat client dengan
 * `Intl.RelativeTimeFormat`.
 */
export function accountAge(
  createdAt: Date,
  now: Date,
): { value: number; unit: 'day' | 'month' | 'year' } {
  const days = Math.max(
    0,
    Math.floor((now.getTime() - createdAt.getTime()) / 86_400_000),
  )
  if (days >= 365) return { value: Math.floor(days / 365), unit: 'year' }
  if (days >= 30) return { value: Math.floor(days / 30), unit: 'month' }
  return { value: days, unit: 'day' }
}
