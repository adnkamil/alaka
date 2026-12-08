import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDownUp, GripVertical, ImagePlus, X } from 'lucide-react'
import {
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import RupiahInput from './ui/RupiahInput'
import {
  blobToDataUrl,
  fileToProductPhotoBlob,
} from '../lib/product-photo-image'
import {
  getPartnerProductVariants,
  savePartnerProductVariants,
} from '../lib/partner-variant-functions'
import { getAutoStockCheckActive } from '../lib/stock-check-functions'
import PartnerTableToolbar from './ui/PartnerTableToolbar'
import Pagination from './ui/Pagination'
import { useClientPager } from '../lib/use-client-pager'
import { usePartnerI18n, usePartnerT } from './PartnerI18n'
import { isSizeOrderSorted, sortSizes } from '../lib/size-order'

export type PartnerVariantEditorHandle = {
  /** `targetId` dipakai halaman tambah produk: id produk yang baru dibuat. */
  save: (targetId?: string) => Promise<void>
  /** Pesan galat kalau isian belum lengkap, atau null kalau siap disimpan. */
  validate: () => string | null
  /** Harga produk tanpa varian (null kalau kosong). */
  price: () => number | null
}

/** Data awal untuk produk yang belum dibuat (halaman tambah produk). */
const EMPTY_VARIANTS = {
  hasVariants: false,
  price: null as number | null,
  stock: 0,
  sizes: [] as Array<string>,
  variations: [] as Array<string>,
  variationPhotos: {} as Record<string, string>,
  variants: [] as Array<{
    size: string | null
    variation: string | null
    price: number
    stock: number
    isActive: boolean
  }>,
}

type Cell = { on: boolean; price: string; stock: string }

/** Perubahan foto satu variasi yang belum disimpan. */
type PhotoChange = { action: 'remove' } | { action: 'replace'; dataUrl: string }

/** Isian stok kosong dianggap 0 (habis). */
function stockNumber(raw: string): number {
  const value = Math.floor(Number(raw))
  return Number.isFinite(value) && value > 0 ? value : 0
}

function cellKey(size: string | null, variation: string | null) {
  return `${size ?? ''}\u0001${variation ?? ''}`
}

/**
 * Editor varian produk partner. Gaya mengikuti PartnerProductForm: kartu
 * `app-card`, input `app-input`, chip `pm-chip`, dan switch hijau.
 */
export default function PartnerVariantEditor({
  productId,
  onSizesChange,
  ref,
}: {
  /** Kosong di halaman tambah produk: editor mulai dari data kosong. */
  productId?: string
  /** Dipanggil saat daftar ukuran berubah (dipakai kartu Paket). */
  onSizesChange?: (sizes: Array<string>) => void
  ref?: React.Ref<PartnerVariantEditorHandle>
}) {
  const queryClient = useQueryClient()
  const { t: dict, errorMessage } = usePartnerI18n()
  const v = dict.variant
  const { data: loaded, error: loadError } = useQuery({
    queryKey: ['partner-product-variants', productId],
    queryFn: () =>
      getPartnerProductVariants({ data: { productId: productId! } }),
    enabled: productId !== undefined,
  })
  const data = productId === undefined ? EMPTY_VARIANTS : loaded

  // Stok dikunci selama pengecekan stok otomatis berjalan.
  const { data: stockActive } = useQuery({
    queryKey: ['auto-stock-check-active'],
    queryFn: () => getAutoStockCheckActive(),
    refetchInterval: 5_000,
  })
  const stockLocked = stockActive?.active === true

  const [hasVariants, setHasVariants] = useState(false)
  const [price, setPrice] = useState('')
  const [stock, setStock] = useState('0')
  const [sizes, setSizes] = useState<Array<string>>([])
  const [variations, setVariations] = useState<Array<string>>([])
  const [cells, setCells] = useState<Record<string, Cell>>({})
  const [newSize, setNewSize] = useState('')
  const [newVariation, setNewVariation] = useState('')
  useEffect(() => {
    onSizesChange?.(sizes)
  }, [sizes])
  const [bulkPrice, setBulkPrice] = useState('')
  const [bulkStock, setBulkStock] = useState('')
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(
    null,
  )

  useEffect(() => {
    if (!data) return
    setHasVariants(data.hasVariants)
    setPrice(data.price === null ? '' : String(data.price))
    setStock(String(data.stock))
    setSizes(data.sizes)
    setVariations(data.variations)
    const next: Record<string, Cell> = {}
    for (const variant of data.variants) {
      if (!variant.isActive) continue
      next[cellKey(variant.size, variant.variation)] = {
        on: true,
        price: String(variant.price),
        stock: String(variant.stock),
      }
    }
    setCells(next)
    setPhotoChanges({})
  }, [data])

  // Foto per variasi (opsional). Satu input file dipakai bergantian.
  const [photoChanges, setPhotoChanges] = useState<Record<string, PhotoChange>>(
    {},
  )
  const [photoBusy, setPhotoBusy] = useState<string | null>(null)
  const photoInput = useRef<HTMLInputElement>(null)
  const photoTarget = useRef<string | null>(null)

  function photoOf(name: string): string | null {
    const change = photoChanges[name] as PhotoChange | undefined
    if (change?.action === 'replace') return change.dataUrl
    if (change?.action === 'remove') return null
    return data?.variationPhotos[name] ?? null
  }

  function pickPhoto(name: string) {
    photoTarget.current = name
    photoInput.current?.click()
  }

  async function handlePhotoFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    // Reset supaya memilih file yang sama dua kali tetap memicu onChange.
    e.target.value = ''
    const name = photoTarget.current
    if (!file || !name) return
    setStatus(null)
    setPhotoBusy(name)
    try {
      const dataUrl = await blobToDataUrl(await fileToProductPhotoBlob(file))
      setPhotoChanges((c) => ({ ...c, [name]: { action: 'replace', dataUrl } }))
    } catch (err) {
      setStatus({
        ok: false,
        text: errorMessage(err, v.photoFailed),
      })
    } finally {
      setPhotoBusy(null)
    }
  }

  function removePhoto(name: string) {
    setPhotoChanges((c) => {
      // Foto yang belum pernah disimpan cukup dilepas.
      if (!data?.variationPhotos[name]) {
        const { [name]: _dropped, ...rest } = c
        return rest
      }
      return { ...c, [name]: { action: 'remove' } }
    })
  }

  const rowLabels = useMemo<Array<string | null>>(
    () => (variations.length ? variations : [null]),
    [variations],
  )
  const colLabels = useMemo<Array<string | null>>(
    () => (sizes.length ? sizes : [null]),
    [sizes],
  )
  // Baris (variasi) dipaginasi dan bisa dicari; kolom (ukuran) tampil semua.
  const [rowSearch, setRowSearch] = useState('')
  const filteredRowLabels = rowLabels.filter((row) =>
    (row ?? v.standard).toLowerCase().includes(rowSearch.trim().toLowerCase()),
  )
  const rowPager = useClientPager(filteredRowLabels)
  // Tanpa grup ukuran dan variasi, satu-satunya baris diberi label "Standar".
  const showVariationCol = variations.length > 0 || sizes.length === 0

  function addValue(kind: 'size' | 'variation') {
    const raw = kind === 'size' ? newSize : newVariation
    const name = raw.trim()
    const list = kind === 'size' ? sizes : variations
    if (name && !list.includes(name)) {
      if (kind === 'size') setSizes([...sizes, name])
      else setVariations([...variations, name])
    }
    if (kind === 'size') setNewSize('')
    else setNewVariation('')
  }

  function removeValue(kind: 'size' | 'variation', name: string) {
    if (kind === 'size') {
      setSizes(sizes.filter((s) => s !== name))
      setCells(
        Object.fromEntries(
          Object.entries(cells).filter(([k]) => !k.startsWith(`${name}\u0001`)),
        ),
      )
    } else {
      setVariations(variations.filter((item) => item !== name))
      setCells(
        Object.fromEntries(
          Object.entries(cells).filter(([k]) => !k.endsWith(`\u0001${name}`)),
        ),
      )
    }
  }

  function setCell(
    size: string | null,
    variation: string | null,
    patch: Partial<Cell>,
  ) {
    const key = cellKey(size, variation)
    const current = cells[key] ?? { on: false, price: '', stock: '0' }
    setCells({ ...cells, [key]: { ...current, ...patch } })
  }

  /** Isi harga/stok ke semua kombinasi sekaligus (hanya kolom yang diisi) dan nyalakan semuanya. */
  function applyToAll() {
    if (bulkPrice === '' && bulkStock === '') return
    const next = { ...cells }
    for (const row of rowLabels) {
      for (const col of colLabels) {
        const key = cellKey(col, row)
        const current = next[key] ?? { on: false, price: '', stock: '0' }
        next[key] = {
          on: true,
          price: bulkPrice === '' ? current.price : bulkPrice,
          stock:
            bulkStock === '' ? current.stock : String(stockNumber(bulkStock)),
        }
      }
    }
    setCells(next)
  }

  function validate(): string | null {
    if (!hasVariants && price === '') return v.priceRequired
    return null
  }

  async function handleSave(targetId?: string) {
    const id = targetId ?? productId
    if (!id) throw new Error(v.notSavedYet)
    setStatus(null)
    try {
      const chosen: Array<{
        size: string | null
        variation: string | null
        price: number
        stock: number
      }> = []
      if (hasVariants) {
        for (const row of rowLabels) {
          for (const col of colLabels) {
            const cell = cells[cellKey(col, row)]
            if (!cell?.on) continue
            const value = Number(cell.price)
            chosen.push({
              size: col,
              variation: row,
              price: Number.isFinite(value) ? value : 0,
              stock: stockNumber(cell.stock),
            })
          }
        }
      }
      await savePartnerProductVariants({
        data: {
          productId: id,
          hasVariants,
          price: price === '' ? null : Number(price),
          stock: stockNumber(stock),
          sizes,
          variations,
          variants: chosen,
          // Hanya variasi yang masih ada; variasi yang dihapus ikut kehilangan fotonya.
          variationPhotos: Object.fromEntries(
            Object.entries(photoChanges).filter(([name]) =>
              variations.includes(name),
            ),
          ),
        },
      })
      await queryClient.invalidateQueries({
        queryKey: ['partner-product-variants', id],
      })
      setStatus({ ok: true, text: v.saved })
    } catch (err) {
      setStatus({
        ok: false,
        text: errorMessage(err, v.saveFailed),
      })
      throw err
    }
  }

  useImperativeHandle(ref, () => ({
    save: handleSave,
    validate,
    price: () => (price === '' ? null : Number(price)),
  }))

  if (loadError) {
    return (
      <div className="app-card p-4 text-sm text-[var(--app-danger)]">
        {v.loadFailed}
      </div>
    )
  }
  if (!data) return null

  return (
    <section className="app-card flex flex-col gap-4 p-4 lg:p-5">
      {stockLocked && (
        <p className="text-xs font-semibold text-[var(--app-warning)]">
          {v.stockLocked}
        </p>
      )}
      <fieldset disabled={stockLocked} className="contents">
        <input
          ref={photoInput}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handlePhotoFile}
        />
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="pm-display text-base">{v.title}</h2>
            <p
              className="text-[11px]"
              style={{ color: 'var(--app-text-soft)' }}
            >
              {hasVariants ? v.hintOn : v.hintOff}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={hasVariants}
            aria-label={v.toggle}
            onClick={() => setHasVariants((on) => !on)}
            className="relative h-[26px] w-[46px] shrink-0 rounded-full transition-colors"
            style={{ background: hasVariants ? 'var(--app-success)' : 'var(--pm-switch-off)' }}
          >
            <span
              className="absolute top-[3px] h-5 w-5 rounded-full bg-white shadow transition-all"
              style={{ left: hasVariants ? 23 : 3 }}
            />
          </button>
        </div>

        {!hasVariants && (
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold">{v.price}</span>
            <RupiahInput
              value={price}
              onChange={setPrice}
              className="app-input pm-num"
              placeholder="0"
            />
          </label>
        )}

        {!hasVariants && (
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold">{v.stock}</span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              value={stock}
              onChange={(e) => setStock(e.target.value)}
              className="app-input pm-num"
              placeholder="0"
            />
            <span
              className="text-[11px]"
              style={{ color: 'var(--app-text-soft)' }}
            >
              {v.stockZeroHint}
            </span>
          </label>
        )}

        {hasVariants && (
          <>
            <ValueEditor
              label={v.variation}
              placeholder={v.variationPlaceholder}
              addLabel={v.add}
              removeLabel={v.removeValue}
              values={variations}
              draft={newVariation}
              onDraft={setNewVariation}
              onAdd={() => addValue('variation')}
              onRemove={(name) => removeValue('variation', name)}
              onReorder={setVariations}
              disabled={stockLocked}
              reorderHint={v.reorderHint}
              reorderLabel={v.reorderValue}
            />
            <ValueEditor
              label={v.size}
              placeholder={v.sizePlaceholder}
              addLabel={v.add}
              removeLabel={v.removeValue}
              values={sizes}
              draft={newSize}
              onDraft={setNewSize}
              onAdd={() => addValue('size')}
              onRemove={(name) => removeValue('size', name)}
              onReorder={setSizes}
              disabled={stockLocked}
              sortLabel={v.sortSizes}
              onSort={isSizeOrderSorted(sizes) ? undefined : () => setSizes(sortSizes(sizes))}
              reorderHint={v.reorderHint}
              reorderLabel={v.reorderValue}
            />

            <div className="flex flex-col gap-2">
              <span className="text-xs font-semibold">{v.list}</span>
              <div className="flex flex-col gap-2 sm:flex-row">
                <RupiahInput
                  value={bulkPrice}
                  onChange={setBulkPrice}
                  placeholder={v.price}
                  className="app-input pm-num"
                />
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={bulkStock}
                  onChange={(e) => setBulkStock(e.target.value)}
                  placeholder={v.stock}
                  aria-label={v.stockForAll}
                  className="app-input pm-num"
                />
                <button
                  type="button"
                  onClick={applyToAll}
                  disabled={bulkPrice === '' && bulkStock === ''}
                  className="app-btn-primary shrink-0 disabled:opacity-50"
                  style={{ minHeight: 44, fontSize: 14 }}
                >
                  {v.applyAll}
                </button>
              </div>
              <span
                className="text-[11px]"
                style={{ color: 'var(--app-text-soft)' }}
              >
                {v.applyAllHint}
              </span>
            </div>

            <PartnerTableToolbar
              search={rowSearch}
              onSearchChange={(value) => {
                setRowSearch(value)
                rowPager.resetPage()
              }}
              placeholder={v.searchVariation}
            />
            <div
              className="overflow-x-auto rounded-2xl border"
              style={{ borderColor: 'var(--app-border)' }}
            >
              <table className="w-full min-w-[560px] text-[13px]">
                <thead style={{ background: 'var(--app-card-soft)' }}>
                  <tr>
                    {showVariationCol && <Th>{v.colVariation}</Th>}
                    {sizes.length > 0 && <Th>{v.colSize}</Th>}
                    <Th>{v.colPrice}</Th>
                    <Th>{v.colStock}</Th>
                    <Th>{v.colOnSale}</Th>
                  </tr>
                </thead>
                <tbody>
                  {rowPager.paged.map((row) =>
                    colLabels.map((col, index) => {
                      const cell = cells[cellKey(col, row)] ?? {
                        on: false,
                        price: '',
                        stock: '0',
                      }
                      return (
                        <tr
                          key={`${row ?? '-'}|${col ?? '-'}`}
                          className="border-t"
                          style={{
                            borderColor: 'var(--app-border)',
                            opacity: cell.on ? 1 : 0.6,
                          }}
                        >
                          {showVariationCol && index === 0 && (
                            <td
                              rowSpan={colLabels.length}
                              className="border-r px-3 py-2 text-center align-middle font-bold"
                              style={{ borderColor: 'var(--app-border)' }}
                            >
                              {row === null ? (
                                v.standard
                              ) : (
                                <span className="flex flex-col items-center gap-1.5">
                                  <VariationPhoto
                                    name={row}
                                    url={photoOf(row)}
                                    busy={photoBusy === row}
                                    onPick={() => pickPhoto(row)}
                                    onRemove={() => removePhoto(row)}
                                  />
                                  {row}
                                </span>
                              )}
                            </td>
                          )}
                          {sizes.length > 0 && (
                            <td className="px-3 py-2 text-center font-semibold">
                              {col}
                            </td>
                          )}
                          <td className="px-3 py-2">
                            <RupiahInput
                              disabled={!cell.on}
                              value={cell.price}
                              onChange={(value) => setCell(col, row, { price: value })}
                              placeholder={v.price}
                              className="app-input pm-num w-[150px] !py-2 disabled:opacity-50"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="number"
                              inputMode="numeric"
                              min={0}
                              step={1}
                              disabled={!cell.on}
                              value={cell.stock}
                              onChange={(e) =>
                                setCell(col, row, { stock: e.target.value })
                              }
                              placeholder="0"
                              aria-label={v.stockOf(row ?? v.standardLower, col ?? '')}
                              className="app-input pm-num w-[110px] !py-2 disabled:opacity-50"
                            />
                          </td>
                          <td className="px-3 py-2 text-center">
                            <input
                              type="checkbox"
                              checked={cell.on}
                              onChange={(e) =>
                                setCell(col, row, { on: e.target.checked })
                              }
                              className="h-4 w-4 accent-[var(--app-success)]"
                              aria-label={v.onSaleOf(row ?? v.standardLower, col ?? '')}
                            />
                          </td>
                        </tr>
                      )
                    }),
                  )}
                </tbody>
              </table>
            </div>
            <Pagination {...rowPager.pager} />
          </>
        )}

        {status && (
          <p
            className="text-sm"
            style={{ color: status.ok ? 'var(--app-success)' : 'var(--app-danger)' }}
            role="status"
          >
            {status.text}
          </p>
        )}
      </fieldset>
    </section>
  )
}

/** Kotak foto satu variasi: kosong = tombol tambah, terisi = thumbnail + hapus. */
function VariationPhoto({
  name,
  url,
  busy,
  onPick,
  onRemove,
}: {
  name: string
  url: string | null
  busy: boolean
  onPick: () => void
  onRemove: () => void
}) {
  const v = usePartnerT().variant
  if (url) {
    return (
      <span className="relative block size-14">
        <button
          type="button"
          onClick={onPick}
          title={v.changePhoto}
          aria-label={v.changePhotoOf(name)}
          className="block size-14 overflow-hidden rounded-lg border"
          style={{ borderColor: 'var(--app-border)' }}
        >
          <img src={url} alt={name} className="size-full object-cover" />
        </button>
        <button
          type="button"
          onClick={onRemove}
          aria-label={v.removePhotoOf(name)}
          className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full bg-black/70 text-white"
        >
          <X size={12} />
        </button>
      </span>
    )
  }
  return (
    <button
      type="button"
      onClick={onPick}
      disabled={busy}
      title={v.addPhoto}
      aria-label={v.addPhotoOf(name)}
      className="flex size-14 items-center justify-center rounded-lg border border-dashed disabled:opacity-50"
      style={{ borderColor: 'var(--app-border)', color: 'var(--app-accent-strong)' }}
    >
      {busy ? (
        <span className="text-[11px] font-semibold">...</span>
      ) : (
        <ImagePlus size={20} />
      )}
    </button>
  )
}

function Th({ children }: { children: React.ReactNode }) {
  return (
    <th
      className="px-3 py-3 text-center text-[11px] font-semibold"
      style={{ color: 'var(--app-text-soft)' }}
    >
      {children}
    </th>
  )
}

function ValueEditor(props: {
  label: string
  placeholder: string
  values: Array<string>
  draft: string
  onDraft: (v: string) => void
  onAdd: () => void
  onRemove: (name: string) => void
  /** Urutan baru nilai; disimpan sebagai `position` dan dipakai katalog jastiper. */
  onReorder: (values: Array<string>) => void
  disabled?: boolean
  addLabel: string
  removeLabel: (name: string) => string
  reorderHint: string
  reorderLabel: (name: string, position: number, total: number) => string
  /** Tombol urutkan otomatis; disembunyikan kalau undefined (mis. sudah urut). */
  onSort?: () => void
  sortLabel?: string
}) {
  const group = useId()
  const [dragging, setDragging] = useState<string | null>(null)
  const canReorder = !props.disabled && props.values.length > 1

  // Animasi FLIP: waktu urutan berubah (diseret / diurutkan otomatis), chip
  // meluncur dari posisi lama ke posisi baru, bukan langsung lompat.
  const listRef = useRef<HTMLDivElement>(null)
  const chipRefs = useRef(new Map<string, HTMLElement>())
  const lastPositions = useRef(new Map<string, { x: number; y: number }>())
  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) {
      lastPositions.current = new Map()
      return
    }
    // Posisi relatif ke wadah, supaya scroll halaman tidak dianggap perpindahan.
    const origin = list.getBoundingClientRect()
    const next = new Map<string, { x: number; y: number }>()
    for (const [name, el] of chipRefs.current) {
      next.set(name, { x: el.offsetLeft, y: el.offsetTop })
    }
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!reduceMotion && origin.width > 0) {
      for (const [name, el] of chipRefs.current) {
        const prev = lastPositions.current.get(name)
        const now = next.get(name)
        if (!prev || !now) continue
        const dx = prev.x - now.x
        const dy = prev.y - now.y
        if (dx === 0 && dy === 0) continue
        el.animate(
          [{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }],
          { duration: 220, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
        )
      }
    }
    lastPositions.current = next
  }, [props.values])

  function moveTo(name: string, index: number) {
    const from = props.values.indexOf(name)
    if (from < 0 || index < 0 || index >= props.values.length || from === index) return
    const next = props.values.filter((item) => item !== name)
    next.splice(index, 0, name)
    props.onReorder(next)
  }

  function onPointerDown(e: React.PointerEvent<HTMLSpanElement>, value: string) {
    if (!canReorder || (e.target as HTMLElement).closest('button')) return
    e.currentTarget.setPointerCapture(e.pointerId)
    setDragging(value)
  }

  function onPointerMove(e: React.PointerEvent<HTMLSpanElement>) {
    if (dragging === null) return
    // Chip yang sedang di bawah jari/kursor menentukan posisi tujuan.
    const over = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest<HTMLElement>('[data-reorder-value]')
    if (!over || over.dataset.reorderGroup !== group) return
    const target = over.dataset.reorderValue
    if (target === undefined || target === dragging) return
    // Baru pindah setelah melewati tengah chip tujuan, supaya chip yang lebarnya
    // beda tidak bolak-balik bertukar tempat.
    const to = props.values.indexOf(target)
    const forward = to > props.values.indexOf(dragging)
    const box = over.getBoundingClientRect()
    const middle = box.left + box.width / 2
    if (forward ? e.clientX < middle : e.clientX > middle) return
    moveTo(dragging, to)
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLSpanElement>, value: string) {
    if (!canReorder) return
    const index = props.values.indexOf(value)
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault()
      moveTo(value, index - 1)
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault()
      moveTo(value, index + 1)
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-semibold">{props.label}</span>
      {props.values.length > 0 && (
        <div ref={listRef} className="relative flex flex-wrap gap-2">
          {props.values.map((value, index) => (
            <span
              key={value}
              ref={(el) => {
                if (el) chipRefs.current.set(value, el)
                else chipRefs.current.delete(value)
              }}
              data-reorder-group={group}
              data-reorder-value={value}
              tabIndex={canReorder ? 0 : undefined}
              aria-label={
                canReorder ? props.reorderLabel(value, index + 1, props.values.length) : undefined
              }
              onPointerDown={(e) => onPointerDown(e, value)}
              onPointerMove={onPointerMove}
              onPointerUp={() => setDragging(null)}
              onPointerCancel={() => setDragging(null)}
              onKeyDown={(e) => onKeyDown(e, value)}
              className={`pm-chip select-none ${canReorder ? 'cursor-grab touch-none' : ''} ${
                dragging === value ? 'cursor-grabbing' : ''
              }`}
              style={{
                // Chip "terangkat" waktu dipegang: sedikit membesar + bayangan.
                transition: 'scale 150ms ease, box-shadow 150ms ease, border-color 150ms ease',
                position: 'relative',
                ...(dragging === value
                  ? {
                      scale: '1.08',
                      zIndex: 1,
                      borderColor: 'var(--app-accent)',
                      boxShadow: '0 8px 20px rgb(0 0 0 / 0.16)',
                    }
                  : null),
              }}
            >
              {canReorder && (
                <GripVertical
                  size={14}
                  aria-hidden="true"
                  className="-ml-1"
                  style={{ color: 'var(--app-text-soft)' }}
                />
              )}
              {value}
              <button
                type="button"
                aria-label={props.removeLabel(value)}
                onClick={() => props.onRemove(value)}
                className="ml-1 text-sm leading-none"
                style={{ color: 'var(--app-text-soft)' }}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
      {canReorder && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <span className="text-xs" style={{ color: 'var(--app-text-soft)' }}>
            {props.reorderHint}
          </span>
          {props.onSort && props.sortLabel && (
            <button
              type="button"
              onClick={props.onSort}
              className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold"
              style={{ color: 'var(--app-accent)' }}
            >
              <ArrowDownUp size={14} aria-hidden="true" />
              {props.sortLabel}
            </button>
          )}
        </div>
      )}
      <div className="flex gap-2">
        <input
          value={props.draft}
          onChange={(e) => props.onDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              props.onAdd()
            }
          }}
          placeholder={props.placeholder}
          className="app-input"
        />
        <button
          type="button"
          onClick={props.onAdd}
          className="app-btn-outline shrink-0"
          style={{ minHeight: 44 }}
        >
          {props.addLabel}
        </button>
      </div>
    </div>
  )
}
