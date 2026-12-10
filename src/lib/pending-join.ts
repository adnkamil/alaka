/**
 * Kode gabung dari link partner yang dibuka sebelum login. Disimpan di
 * perangkat supaya setelah masuk atau daftar (email maupun Google) jastiper
 * langsung dibawa kembali ke `/gabung/<kode>`. Client-only.
 */

const KEY = 'alaka:pending-join-code'
/** Kode yang tertinggal lebih lama dari ini dianggap sudah tidak relevan. */
const MAX_AGE_MS = 24 * 60 * 60 * 1000

export function savePendingJoinCode(code: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ code, savedAt: Date.now() }))
  } catch {
    // Mode privat / penyimpanan penuh: jastiper cukup membuka link lagi.
  }
}

/** Ambil lalu hapus kode yang tersimpan (sekali pakai). */
export function takePendingJoinCode(): string | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    localStorage.removeItem(KEY)
    const parsed = JSON.parse(raw) as { code?: unknown; savedAt?: unknown }
    if (typeof parsed.code !== 'string' || typeof parsed.savedAt !== 'number') {
      return null
    }
    if (Date.now() - parsed.savedAt > MAX_AGE_MS) return null
    return parsed.code
  } catch {
    return null
  }
}
