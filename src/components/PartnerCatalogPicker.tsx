import { useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { ChevronLeft, Minus, Plus, Search, X } from 'lucide-react'
import { useBackToClose } from '../lib/back-to-close'
import type {
  PartnerEventItemCatalog,
  PartnerItemProduct,
  PartnerItemVariant,
} from '../lib/partner-item-label'
import { ruleCoversVariant } from '../lib/partner-pricing'

export interface CatalogPick {
  partnerVariantId: string
  productName: string
  label: string
  price: number
  qty: number
}

interface PartnerCatalogPickerProps {
  customerName: string
  catalog: PartnerEventItemCatalog
  /** Jumlah per varian yang sudah ada di pesanan (variantId -> qty). */
  pickedQty: Record<string, number>
  /** "add" = tambah barang; "replace" = ubah varian barang yang sudah ada. */
  mode: 'add' | 'replace'
  initialVariantId: string | null
  initialQty: number
  onPick: (pick: CatalogPick) => void
  onDelete?: () => void
  onClose: () => void
  /** Pesan singkat setelah barang ditambahkan (mode add). */
  toast?: string | null
  /** Keterangan di atas daftar produk, mis. katalog dibatasi ke satu paket. */
  notice?: string | null
  /** Batas atas jumlah yang boleh dipilih (selain stok), mis. sisa pcs yang diganti. */
  maxQty?: number | null
}

const PINK = 'var(--app-danger)'

/** Durasi animasi tutup sheet; samakan dengan `.app-sheet-*` di styles.css. */
const SHEET_LEAVE_MS = 200
/** Seret turun lebih dari ini (px) untuk menutup sheet. */
const SHEET_DISMISS_PX = 110

function rupiah(n: number) {
  return `Rp${n.toLocaleString('id-ID')}`
}

/** Warna pastel tetap per nama produk (placeholder foto). */
function tintFor(name: string): string {
  let hash = 0
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) % 360
  return `hsl(${hash} 35% 85%)`
}

function unique(values: Array<string | null>): Array<string> {
  return Array.from(new Set(values.filter((v): v is string => Boolean(v))))
}

/**
 * Nilai unik yang dipakai varian, diurutkan sesuai urutan partner (`order`).
 * Nilai yang tidak ada di `order` ditaruh di belakang, urutan aslinya tetap.
 */
function ordered(values: Array<string | null>, order: Array<string> | undefined): Array<string> {
  const list = unique(values)
  if (!order?.length) return list
  const rank = (name: string) => {
    const i = order.indexOf(name)
    return i < 0 ? order.length : i
  }
  return list
    .map((name, index) => ({ name, index }))
    .sort((a, b) => rank(a.name) - rank(b.name) || a.index - b.index)
    .map(({ name }) => name)
}

/** Foto variasi pertama (urut variasi), dipakai kalau produk belum punya foto. */
function firstVariationPhoto(product: PartnerItemProduct): string | null {
  const photos = product.variationPhotos ?? {}
  for (const v of product.variants) {
    if (v.variation && photos[v.variation]) return photos[v.variation]
  }
  return null
}

function priceLabel(product: PartnerItemProduct): string {
  const prices = product.variants.map((v) => v.price)
  if (prices.length === 0) return '—'
  const min = Math.min(...prices)
  const max = Math.max(...prices)
  return min === max ? rupiah(min) : `${rupiah(min)} – ${rupiah(max)}`
}

/**
 * Halaman "Katalog" (frame 2) dengan sheet konfirmasi varian (frame 3).
 * Halaman ini full-screen; dibuka dari form tambah pesanan.
 */
export default function PartnerCatalogPicker({
  customerName,
  catalog,
  pickedQty,
  mode,
  initialVariantId,
  initialQty,
  onPick,
  onDelete,
  onClose,
  toast = null,
  notice = null,
  maxQty = null,
}: PartnerCatalogPickerProps) {
  const pickedTotal = Object.values(pickedQty).reduce((sum, qty) => sum + qty, 0)
  const [query, setQuery] = useState('')
  const [onlyPicked, setOnlyPicked] = useState(false)
  /** null = semua; selain itu id aturan paket. */
  const [ruleFilter, setRuleFilter] = useState<string | null>(null)
  const initialProduct =
    initialVariantId === null
      ? null
      : (catalog.products.find((p) => p.variants.some((v) => v.id === initialVariantId)) ??
        null)
  const [product, setProduct] = useState<PartnerItemProduct | null>(initialProduct)

  const pickedOf = (p: PartnerItemProduct) =>
    p.variants.reduce((sum, v) => sum + (pickedQty[v.id] ?? 0), 0)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return catalog.products.filter((p) => {
      if (onlyPicked && pickedOf(p) === 0) return false
      if (ruleFilter !== null && !(p.rules ?? []).some((r) => r.id === ruleFilter)) return false
      return !q || p.name.toLowerCase().includes(q)
    })
    // pickedOf membaca pickedQty yang sudah masuk dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog.products, query, onlyPicked, ruleFilter, pickedQty])

  // Halaman katalog (frame 2)
  return (
    <div className="app-shell flex min-h-full max-w-lg flex-col">
      <div
        className="sticky top-0 z-10 flex items-center gap-3 border-b p-4"
        style={{ borderColor: 'var(--app-border)', background: 'var(--app-card)', paddingTop: 'max(1rem, env(safe-area-inset-top))' }}
      >
        <button type="button" onClick={onClose} aria-label="Kembali" className="-ml-2 flex h-11 w-11 items-center justify-center">
          <ChevronLeft size={20} />
        </button>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Katalog partner</p>
          <p className="truncate text-xs" style={{ color: 'var(--app-text-soft)' }}>
            Untuk pesanan {customerName || '—'}
          </p>
        </div>
      </div>

      <div className="space-y-3 p-4">
        {notice && (
          <p
            className="rounded-xl p-3 text-xs"
            style={{ background: 'var(--app-accent-soft)', color: 'var(--app-accent-strong)' }}
          >
            {notice}
          </p>
        )}
        <label className="relative flex items-center">
          <Search size={16} className="absolute left-3" style={{ color: 'var(--app-text-soft)' }} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari nama atau kode produk"
            className="app-input w-full pl-9"
            style={{ fontSize: 16, minHeight: 44 }}
            aria-label="Cari produk katalog"
            onKeyDown={(e) => {
              // Picker ada di dalam <form>; Enter di kolom cari tidak boleh submit pesanan.
              if (e.key === 'Enter') e.preventDefault()
            }}
          />
        </label>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 text-xs [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <button
            type="button"
            onClick={() => setOnlyPicked(false)}
            aria-pressed={!onlyPicked}
            className="min-h-[36px] flex-shrink-0 whitespace-nowrap rounded-full border px-4 py-1.5"
            style={{ borderColor: !onlyPicked ? 'var(--app-accent)' : 'var(--app-border)' }}
          >
            Semua
          </button>
          <button
            type="button"
            onClick={() => setOnlyPicked(true)}
            aria-pressed={onlyPicked}
            className="min-h-[36px] flex-shrink-0 whitespace-nowrap rounded-full border px-4 py-1.5"
            style={{ borderColor: onlyPicked ? 'var(--app-accent)' : 'var(--app-border)' }}
          >
            Sudah dipilih
          </button>
          {(catalog.rules ?? []).map((rule) => (
            <button
              key={rule.id}
              type="button"
              onClick={() => setRuleFilter(ruleFilter === rule.id ? null : rule.id)}
              aria-pressed={ruleFilter === rule.id}
              className="min-h-[36px] flex-shrink-0 whitespace-nowrap rounded-full border px-4 py-1.5"
              style={{
                borderColor: ruleFilter === rule.id ? 'var(--app-accent)' : 'var(--app-border)',
              }}
            >
              {rule.name}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2 px-4 pb-28">
        {query.trim() && filtered.length > 0 && (
          <p className="text-xs" style={{ color: 'var(--app-text-soft)' }}>
            {filtered.length} hasil untuk &quot;{query.trim()}&quot;
          </p>
        )}
        {filtered.length === 0 && (
          <div className="flex flex-col items-center gap-3 py-10 text-center">
            <p className="font-semibold">
              {query.trim() ? `Tidak ada "${query.trim()}" di katalog` : 'Belum ada barang yang dipilih'}
            </p>
            <p className="max-w-xs text-sm" style={{ color: 'var(--app-text-soft)' }}>
              Hanya barang katalog yang sudah didaftarkan ke event ini yang bisa ditambahkan. Coba kata kunci lain, atau hubungi partner kalau barangnya belum terdaftar.
            </p>
            {(query || onlyPicked) && (
              <button
                type="button"
                onClick={() => {
                  setQuery('')
                  setOnlyPicked(false)
                }}
                className="app-btn-outline"
                style={{ minHeight: 40, fontSize: 14 }}
              >
                Hapus pencarian
              </button>
            )}
          </div>
        )}
        {filtered.map((p) => {
          const count = pickedOf(p)
          const sizes = unique(p.variants.map((v) => v.size))
          const variations = unique(p.variants.map((v) => v.variation))
          const meta =
            sizes.length === 0 && variations.length === 0
              ? 'Tanpa varian'
              : [
                  variations.length ? `${variations.length} variasi` : null,
                  sizes.length ? `${sizes.length} ukuran` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => setProduct(p)}
              className="flex min-h-[64px] w-full items-center gap-3 rounded-xl border p-3 text-left"
              style={{ borderColor: 'var(--app-border)' }}
            >
              {(p.photoUrl ?? firstVariationPhoto(p)) ? (
                <img src={(p.photoUrl ?? firstVariationPhoto(p))!} alt="" className="h-12 w-12 flex-shrink-0 rounded-lg object-cover" />
              ) : (
                <span className="h-12 w-12 flex-shrink-0 rounded-lg" style={{ background: tintFor(p.name) }} aria-hidden="true" />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{p.name}</p>
                <p className="text-sm font-semibold" style={{ color: 'var(--app-accent)' }}>{priceLabel(p)}</p>
                <p className="text-xs" style={{ color: 'var(--app-text-soft)' }}>{meta}</p>
                {p.variants.every((v) => v.stock <= 0) ? (
                  <span className="mt-1 mr-1 inline-block rounded-md px-2 py-0.5 text-[11px]" style={{ background: 'var(--app-card-hover)', color: 'var(--app-text-soft)' }}>
                    Habis
                  </span>
                ) : (
                  <span className="mt-1 mr-1 inline-block text-[11px]" style={{ color: 'var(--app-text-soft)' }}>
                    Stok {p.variants.reduce((sum, v) => sum + v.stock, 0)}
                  </span>
                )}
                {count > 0 && (
                  <span className="mt-1 inline-block rounded-md px-2 py-0.5 text-[11px]" style={{ background: 'var(--app-danger-soft)', color: PINK }}>
                    Di pesanan ×{count}
                  </span>
                )}
              </div>
              <ChevronLeft size={18} className="rotate-180" style={{ color: 'var(--app-text-soft)' }} />
            </button>
          )
        })}
      </div>

      {toast && (
        <div className="fixed bottom-24 left-1/2 z-[65] w-[calc(100%-2rem)] max-w-[28rem] -translate-x-1/2 rounded-xl px-4 py-3 text-sm" style={{ background: 'var(--app-text)', color: 'var(--app-card)' }} role="status">
          {toast}
        </div>
      )}
      <div
        className="fixed bottom-0 left-1/2 z-[65] w-full max-w-lg -translate-x-1/2 border-t p-4"
        style={{ background: 'var(--app-card)', borderColor: 'var(--app-border)', paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}
      >
        <button type="button" onClick={onClose} className="app-btn-primary w-full" style={{ minHeight: 44, fontSize: 14 }}>
          Selesai · {pickedTotal} barang di pesanan
        </button>
      </div>

      {product && (
        <VariantSheet
          product={product}
          pickedQty={pickedQty}
          mode={mode}
          initialVariantId={product.variants.some((v) => v.id === initialVariantId) ? initialVariantId : null}
          initialQty={initialQty}
          onPick={(pick) => {
            onPick(pick)
            setProduct(null)
          }}
          onDelete={onDelete}
          qtyLimit={maxQty}
          onClose={() => setProduct(null)}
        />
      )}
    </div>
  )
}

/** Sheet konfirmasi varian (frame 3). */
function VariantSheet({
  product,
  pickedQty,
  mode,
  initialVariantId,
  initialQty,
  onPick,
  onDelete,
  qtyLimit,
  onClose,
}: {
  product: PartnerItemProduct
  pickedQty: Record<string, number>
  mode: 'add' | 'replace'
  initialVariantId: string | null
  initialQty: number
  onPick: (pick: CatalogPick) => void
  onDelete?: () => void
  /** Batas atas jumlah selain stok. Null = hanya dibatasi stok. */
  qtyLimit: number | null
  onClose: () => void
}) {
  const sizes = ordered(product.variants.map((v) => v.size), product.sizes)
  const variations = ordered(product.variants.map((v) => v.variation), product.variations)
  const initial = product.variants.find((v) => v.id === initialVariantId) ?? null
  const [size, setSize] = useState<string | null>(initial?.size ?? (sizes.length === 1 ? sizes[0] : null))
  const [variation, setVariation] = useState<string | null>(
    initial?.variation ?? (variations.length === 1 ? variations[0] : null),
  )
  const [qty, setQty] = useState(initialQty)

  const matches = (v: PartnerItemVariant, s: string | null, va: string | null) =>
    (s === null || v.size === s) && (va === null || v.variation === va)

  // Kombinasi yang tidak dijual ditampilkan disabled (frame 3B).
  const available = (kind: 'size' | 'variation', value: string) =>
    product.variants.some(
      (v) =>
        v.stock > 0 &&
        (kind === 'size' ? v.size === value : v.variation === value) &&
        (kind === 'size' ? matches(v, null, variation) : matches(v, size, null)),
    )

  const groupsComplete = (sizes.length === 0 || size !== null) && (variations.length === 0 || variation !== null)
  const variant = groupsComplete ? (product.variants.find((v) => matches(v, size, variation)) ?? null) : null
  const alreadyInOrder = variant ? (pickedQty[variant.id] ?? 0) : 0
  const soldOut = variant !== null && variant.stock <= 0
  const maxQty = Math.min(
    qtyLimit === null ? Number.POSITIVE_INFINITY : Math.max(1, qtyLimit),
    variant ? Math.max(1, variant.stock) : Number.POSITIVE_INFINITY,
  )
  // Jumlah yang dipakai: tetap di bawah batas walau varian diganti ke yang stoknya lebih sedikit.
  const effQty = Math.min(qty, maxQty)
  const label = [size, variation].filter(Boolean).join(' / ')

  const variationPhotos = product.variationPhotos ?? {}
  // Foto header: foto variasi yang dipilih, lalu foto produk, lalu foto variasi pertama.
  const headerPhoto =
    (variation ? variationPhotos[variation] : undefined) ??
    product.photoUrl ??
    firstVariationPhoto(product)

  const ctaLabel =
    variant === null
      ? 'Pilih variasi dulu'
      : soldOut
        ? 'Stok habis'
        : mode === 'replace'
        ? `Simpan perubahan · ${rupiah(variant.price * effQty)}`
        : alreadyInOrder > 0
          ? `Tambah jumlah · ${rupiah(variant.price * effQty)}`
          : `Tambah ke pesanan · ${rupiah(variant.price * effQty)}`

  const totalStock = product.variants.reduce((sum, v) => sum + v.stock, 0)
  const stockLabel = variant ? (soldOut ? 'Stok habis' : `Stok ${variant.stock}`) : `Stok ${totalStock}`

  // --- Perilaku sheet: animasi tutup, seret turun, Escape, tombol back ---
  const [leaving, setLeaving] = useState(false)
  const [dragY, setDragY] = useState(0)
  const [dragging, setDragging] = useState(false)
  const dragStartY = useRef<number | null>(null)
  const leaveTimer = useRef<number | undefined>(undefined)

  /** Mainkan animasi turun dulu, baru jalankan `after` (tutup / simpan). */
  const dismiss = (after: () => void) => {
    if (leaving) return
    setLeaving(true)
    setDragging(false)
    leaveTimer.current = window.setTimeout(after, SHEET_LEAVE_MS)
  }
  const close = () => dismiss(onClose)
  const closeRef = useRef(close)
  closeRef.current = close

  useBackToClose(true, close)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current()
    }
    document.addEventListener('keydown', onKey)
    // Halaman katalog di belakang tidak ikut ter-scroll selama sheet terbuka.
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
      window.clearTimeout(leaveTimer.current)
    }
  }, [])

  const onDragStart = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (leaving || (e.target as HTMLElement).closest('button')) return
    dragStartY.current = e.clientY
    setDragging(true)
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onDragMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragStartY.current === null) return
    setDragY(Math.max(0, e.clientY - dragStartY.current))
  }
  const onDragEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragStartY.current === null) return
    const dy = e.clientY - dragStartY.current
    dragStartY.current = null
    setDragging(false)
    if (dy > SHEET_DISMISS_PX) close()
    else setDragY(0)
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center">
      <div
        className="app-sheet-backdrop absolute inset-0 bg-black/50"
        data-state={leaving ? 'leaving' : 'open'}
        onClick={close}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={mode === 'replace' ? 'Ubah varian' : 'Pilih varian'}
        className="app-sheet-panel relative flex max-h-[88dvh] w-full max-w-lg flex-col rounded-t-3xl shadow-2xl"
        style={{
          background: 'var(--app-card)',
          transform: leaving ? 'translateY(100%)' : dragY > 0 ? `translateY(${dragY}px)` : undefined,
          transition: dragging ? 'none' : undefined,
        }}
      >
        {/* Area pegangan: handle + ringkasan produk, bisa diseret turun untuk menutup. */}
        <div
          className="touch-none select-none px-5 pt-2"
          onPointerDown={onDragStart}
          onPointerMove={onDragMove}
          onPointerUp={onDragEnd}
          onPointerCancel={onDragEnd}
        >
          <div className="mx-auto mb-3 h-1.5 w-10 rounded-full" style={{ background: 'var(--app-border)' }} aria-hidden="true" />
          <div className="flex items-end gap-3 border-b pb-4" style={{ borderColor: 'var(--app-border)' }}>
            {headerPhoto ? (
              <img
                src={headerPhoto}
                alt={variation ?? product.name}
                draggable={false}
                className="h-24 w-24 flex-shrink-0 rounded-xl border object-cover"
                style={{ borderColor: 'var(--app-border)' }}
              />
            ) : (
              <span className="h-24 w-24 flex-shrink-0 rounded-xl" style={{ background: tintFor(product.name) }} aria-hidden="true" />
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xl font-bold" style={{ color: 'var(--app-accent)' }}>
                {variant ? rupiah(variant.price) : priceLabel(product)}
              </p>
              <p className="text-xs" style={{ color: soldOut ? PINK : 'var(--app-text-soft)' }}>
                {stockLabel}
              </p>
              <p className="mt-1 line-clamp-2 text-sm font-semibold">{product.name}</p>
              <p className="truncate text-xs" style={{ color: 'var(--app-text-soft)' }}>
                {label ? `Dipilih: ${label}` : sizes.length || variations.length ? 'Belum pilih varian' : 'Tanpa varian'}
              </p>
            </div>
            <button
              type="button"
              onClick={close}
              aria-label="Tutup"
              className="-mt-1 -mr-2 flex h-11 w-11 flex-shrink-0 items-center justify-center self-start rounded-full"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-4">
          {(product.rules ?? []).length > 0 && (
            <div>
              <p className="mb-2 text-sm font-semibold">Paket</p>
              <div className="flex flex-wrap gap-2">
                {(product.rules ?? []).map((rule) => {
                  const inRule =
                    size === null && sizes.length > 0
                      ? null
                      : ruleCoversVariant(
                          { productIds: [product.id], productSizes: rule.productSizes },
                          product.id,
                          size,
                        )
                  return (
                    <Chip
                      key={rule.id}
                      label={rule.name}
                      selected={inRule === true}
                      disabled={inRule === false}
                      filled
                      onClick={() => {}}
                    />
                  )
                })}
              </div>
            </div>
          )}

          {variations.length > 0 && (
            <div>
              <p className="mb-2 text-sm font-semibold">Variasi</p>
              <div className="flex flex-wrap gap-2">
                {variations.map((va) => (
                  <Chip
                    key={va}
                    label={va}
                    image={variationPhotos[va] ?? null}
                    selected={variation === va}
                    disabled={!available('variation', va)}
                    onClick={() => setVariation(va)}
                  />
                ))}
              </div>
            </div>
          )}
          {sizes.length > 0 && (
            <div>
              <p className="mb-2 text-sm font-semibold">Ukuran</p>
              <div className="flex flex-wrap gap-2">
                {sizes.map((s) => (
                  <Chip key={s} label={s} selected={size === s} disabled={!available('size', s)} onClick={() => setSize(s)} />
                ))}
              </div>
            </div>
          )}
          {variant === null && (sizes.length > 0 || variations.length > 0) && (
            <p className="text-xs" style={{ color: PINK }}>
              {size && variation === null && variations.length > 0
                ? `${label} tidak dijual. Pilih variasi lain.`
                : 'Pilih variasi dan ukuran dulu.'}
            </p>
          )}

          {mode === 'add' && alreadyInOrder > 0 && (
            <p className="rounded-xl p-3 text-xs" style={{ background: 'var(--app-danger-soft)', color: PINK }}>
              Varian ini sudah ada di pesanan (×{alreadyInOrder}). Jumlah akan ditambahkan ke barang yang sama, bukan baris baru.
            </p>
          )}
        </div>

        <div
          className="space-y-3 border-t px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]"
          style={{ borderColor: 'var(--app-border)' }}
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold">Jumlah</p>
              {qtyLimit !== null && (
                <p className="text-xs" style={{ color: 'var(--app-text-soft)' }}>
                  Maksimal {qtyLimit} pcs
                </p>
              )}
            </div>
            <div className="flex items-center rounded-full border" style={{ borderColor: 'var(--app-border)' }}>
              <button
                type="button"
                aria-label="Kurangi jumlah"
                onClick={() => setQty(Math.max(1, effQty - 1))}
                disabled={effQty <= 1}
                className="flex h-10 w-10 items-center justify-center rounded-full disabled:opacity-40"
              >
                <Minus size={16} />
              </button>
              <span className="pm-num w-8 text-center font-bold" aria-live="polite">{effQty}</span>
              <button
                type="button"
                aria-label="Tambah jumlah"
                onClick={() => setQty(Math.min(maxQty, effQty + 1))}
                disabled={effQty >= maxQty}
                className="flex h-10 w-10 items-center justify-center rounded-full disabled:opacity-40"
              >
                <Plus size={16} />
              </button>
            </div>
          </div>

          <button
            type="button"
            disabled={variant === null || soldOut || effQty > variant.stock || leaving}
            onClick={() => {
              if (!variant || soldOut) return
              const pick: CatalogPick = {
                partnerVariantId: variant.id,
                productName: product.name,
                label,
                price: variant.price,
                qty: effQty,
              }
              dismiss(() => onPick(pick))
            }}
            className="app-btn-primary w-full"
            style={{ minHeight: 48, fontSize: 15 }}
          >
            {ctaLabel}
          </button>
          {mode === 'replace' && onDelete && (
            <button
              type="button"
              onClick={onDelete}
              className="min-h-[40px] w-full text-sm font-semibold"
              style={{ color: PINK }}
            >
              Hapus dari pesanan
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

function Chip({
  label,
  selected,
  disabled,
  onClick,
  filled = false,
  image = null,
}: {
  label: string
  /** Foto kecil di kiri label (foto variasi). */
  image?: string | null
  selected: boolean
  disabled: boolean
  onClick: () => void
  /** Gaya tombol terisi saat terpilih (dipakai untuk chip aturan paket). */
  filled?: boolean
}) {
  const solid = filled && selected
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={selected}
      onClick={onClick}
      className={
        solid
          ? 'min-h-[40px] rounded-2xl border px-4 py-2 text-sm font-semibold'
          : image
            ? 'flex min-h-[40px] items-center gap-2 rounded-full border py-1 pr-3 pl-1 text-sm'
            : 'min-h-[40px] rounded-full border px-4 py-1.5 text-sm'
      }
      style={{
        borderColor: selected ? 'var(--app-accent)' : 'var(--app-border)',
        background: solid ? 'var(--app-accent)' : 'transparent',
        color: disabled ? 'var(--app-text-mute)' : solid ? '#fff' : selected ? 'var(--app-accent)' : 'inherit',
        opacity: disabled ? 0.5 : 1,
        textDecoration: disabled ? 'line-through' : 'none',
      }}
    >
      {image && (
        <img
          src={image}
          alt=""
          className="h-7 w-7 flex-shrink-0 rounded-full object-cover"
          style={{ opacity: disabled ? 0.5 : 1 }}
        />
      )}
      {label}
    </button>
  )
}
