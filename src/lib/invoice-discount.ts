// Diskon bertahap tagihan partner. Logika murni, tanpa database: dipakai
// server saat membuat tagihan dan browser untuk pratinjau di modal kirim.
//
// Partner mengatur jenjang per event. Diskon dihitung dari subtotal satu
// tagihan (semua submit yang ditagih bersama, setelah harga paket). Yang
// berlaku hanya satu jenjang: minimal belanja tertinggi yang tercapai.

export type DiscountTier =
  | {
      /** Subtotal tagihan minimal supaya jenjang ini berlaku. */
      minSubtotal: number
      type: 'percent'
      percent: number
      /** Batas potongan. Null = tanpa batas. */
      maxDiscount: number | null
    }
  | {
      minSubtotal: number
      type: 'fixed'
      /** Potongan nominal tetap. */
      amount: number
    }

export const MAX_DISCOUNT_TIERS = 10

export type InvoiceDiscount = {
  subtotal: number
  discount: number
  total: number
  /** Jenjang yang dipakai. Null = tidak ada diskon. */
  tier: DiscountTier | null
}

/** Jenjang dengan minimal belanja tertinggi yang tercapai subtotal. */
export function pickDiscountTier(
  subtotal: number,
  tiers: ReadonlyArray<DiscountTier>,
): DiscountTier | null {
  let best: DiscountTier | null = null
  for (const tier of tiers) {
    if (subtotal < tier.minSubtotal) continue
    if (!best || tier.minSubtotal > best.minSubtotal) best = tier
  }
  return best
}

/** Potongan satu jenjang, dibulatkan ke rupiah, tidak pernah melebihi subtotal. */
export function tierDiscount(subtotal: number, tier: DiscountTier): number {
  if (subtotal <= 0) return 0
  const raw =
    tier.type === 'percent'
      ? Math.round((subtotal * tier.percent) / 100)
      : tier.amount
  const capped =
    tier.type === 'percent' && tier.maxDiscount !== null
      ? Math.min(raw, tier.maxDiscount)
      : raw
  return Math.max(0, Math.min(capped, subtotal))
}

/**
 * Diskon satu tagihan. `disabled` = partner memilih "Tanpa diskon" untuk
 * tagihan ini.
 */
export function computeInvoiceDiscount(
  subtotal: number,
  tiers: ReadonlyArray<DiscountTier>,
  options: { disabled?: boolean } = {},
): InvoiceDiscount {
  const tier = options.disabled ? null : pickDiscountTier(subtotal, tiers)
  const discount = tier ? tierDiscount(subtotal, tier) : 0
  return {
    subtotal,
    discount,
    total: subtotal - discount,
    tier: discount > 0 ? tier : null,
  }
}

/** Urut dari minimal belanja terkecil, untuk disimpan dan ditampilkan. */
export function sortDiscountTiers(
  tiers: ReadonlyArray<DiscountTier>,
): Array<DiscountTier> {
  return [...tiers].sort((a, b) => a.minSubtotal - b.minSubtotal)
}

const isWholeRupiah = (n: number) => Number.isInteger(n) && n > 0

/**
 * Cek isian jenjang. Mengembalikan pesan kesalahan pertama, atau null kalau
 * valid. `index` = baris jenjang yang salah (urutan isian), null kalau
 * kesalahannya untuk semua baris.
 */
export function validateDiscountTiers(
  tiers: ReadonlyArray<DiscountTier>,
): { index: number | null; message: string } | null {
  if (tiers.length > MAX_DISCOUNT_TIERS) {
    return {
      index: null,
      message: `Maksimal ${MAX_DISCOUNT_TIERS} jenjang diskon.`,
    }
  }
  const seen = new Set<number>()
  for (const [index, tier] of tiers.entries()) {
    if (!isWholeRupiah(tier.minSubtotal)) {
      return { index, message: 'Minimal belanja wajib diisi.' }
    }
    if (seen.has(tier.minSubtotal)) {
      return {
        index,
        message: 'Minimal belanja tidak boleh sama dengan jenjang lain.',
      }
    }
    seen.add(tier.minSubtotal)
    if (tier.type === 'percent') {
      if (
        !Number.isFinite(tier.percent) ||
        tier.percent <= 0 ||
        tier.percent > 100
      ) {
        return { index, message: 'Persen diskon harus antara 1 dan 100.' }
      }
      if (tier.maxDiscount !== null && !isWholeRupiah(tier.maxDiscount)) {
        return {
          index,
          message: 'Maksimum diskon harus lebih dari 0, atau kosongkan.',
        }
      }
    } else {
      if (!isWholeRupiah(tier.amount)) {
        return { index, message: 'Jumlah diskon wajib diisi.' }
      }
      if (tier.amount >= tier.minSubtotal) {
        return {
          index,
          message: 'Jumlah diskon harus lebih kecil dari minimal belanja.',
        }
      }
    }
  }
  return null
}
