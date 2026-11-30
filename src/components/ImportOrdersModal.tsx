import { useRef, useState } from 'react'
import {
  AlertTriangle,
  Download,
  FileSpreadsheet,
  Info,
  Upload,
  X,
} from 'lucide-react'
import { useBackToClose } from '../lib/back-to-close'
import { planCustomerSync } from '../lib/customer-matching'
import { formatPhoneNumber } from '../lib/format'
import {
  IMPORT_TEMPLATE_FILE_NAME,
  MAX_IMPORT_ORDERS,
  MAX_IMPORT_ROWS,
  buildImportPreview,
  buildImportTemplateRows,
  readRowsFromFile,
} from '../lib/order-import'
import type { ImportOrderInput, ImportPreview } from '../lib/order-import'

interface FeeTier {
  minPrice: string
  maxPrice: string
  feeAmount: string
}

interface ExistingOrder {
  id: string
  customerName: string
  paymentStatus: 'unpaid' | 'dp' | 'paid' | 'shipped'
  createdAt: Date | string
}

interface ImportOrdersModalProps {
  eventName: string
  /** Aturan fee event ini — kosong = event belum punya aturan fee jastip. */
  feeTiers: Array<FeeTier>
  /** Nama aturan fee event ini (buat keterangan dari mana fee-nya diambil). */
  feeRuleName: string | null
  /** Pesanan yang sudah ada di event ini, buat info "bakal digabung". */
  existingOrders?: Array<ExistingOrder>
  /** Daftar Customer saat ini, buat ringkasan "customer baru" di pratinjau. */
  customers?: Array<{ name: string; phone: string | null }>
  onClose: () => void
  onSubmit: (
    orders: Array<ImportOrderInput>,
    options: { saveCustomers: boolean },
  ) => Promise<void>
}

function formatIDR(value: string | number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Number(value))
}

/**
 * Lebar kolom tabel contoh di layar awal. Tiap kolom punya lebar minimum supaya
 * isinya tidak terpotong ("Nama" tidak boleh turun jadi huruf per baris). Di
 * layar sempit tabelnya digeser horizontal, bukan dipaksa muat.
 */
const EXAMPLE_TABLE_COLS =
  'grid-cols-[3rem_minmax(5rem,1fr)_7rem_minmax(4.5rem,1.2fr)_4.5rem_3rem_3.5rem]'
const EXAMPLE_TABLE_MIN_WIDTH = 'min-w-[34rem]'

/**
 * Import pesanan dari file Excel/CSV: pilih file → preview apa yang bakal masuk
 * → import. Dipakai dari menu tiga titik di halaman Detail Event.
 *
 * Fee jastip TIDAK diambil dari file, tapi dihitung dari aturan fee event ini
 * (aturan yang sama dipakai form Tambah Pesanan); kalau event belum punya
 * aturan fee atau harganya di luar semua tier, fee-nya 0.
 */
export default function ImportOrdersModal({
  eventName,
  feeTiers,
  feeRuleName,
  existingOrders = [],
  customers = [],
  onClose,
  onSubmit,
}: ImportOrdersModalProps) {
  const [preview, setPreview] = useState<ImportPreview | null>(null)
  const [fileName, setFileName] = useState<string | null>(null)
  const [isReading, setIsReading] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isPreparingTemplate, setIsPreparingTemplate] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saveCustomers, setSaveCustomers] = useState(true)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useBackToClose(true, onClose)

  const parsedTiers = feeTiers.map((tier) => ({
    minPrice: Number(tier.minPrice),
    maxPrice: Number(tier.maxPrice),
    feeAmount: Number(tier.feeAmount),
  }))

  async function handleFile(file: File | undefined) {
    if (!file) return
    setError(null)
    setIsReading(true)
    try {
      const rows = await readRowsFromFile(file)
      const next = buildImportPreview(rows, parsedTiers, { existingOrders })
      setPreview(next)
      setFileName(file.name)
      // `fatalError` sudah tampil sebagai banner di badan modal, jadi tidak
      // perlu diulang di bawah — `error` buat kegagalan lain (file tak terbaca).
    } catch (err) {
      setPreview(null)
      setFileName(file.name)
      setError(err instanceof Error ? err.message : 'File-nya gagal dibaca')
    } finally {
      setIsReading(false)
      // Direset supaya memilih file yang sama lagi tetap memicu onChange.
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!preview || preview.fatalError || preview.errors.length > 0) return

    setError(null)
    setIsSubmitting(true)
    try {
      await onSubmit(
        preview.orders.map(({ customerName, customerPhone, items }) => ({
          customerName,
          customerPhone,
          items,
        })),
        { saveCustomers },
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal import data')
    } finally {
      setIsSubmitting(false)
    }
  }

  /**
   * Unduh contoh file import (.xlsx, 4 baris untuk 2 pelanggan) supaya user
   * tinggal mengisi datanya.
   *
   * SheetJS (`xlsx`) di-`import()` **dinamis di dalam handler** — bukan di level
   * modul — supaya tidak ikut bundle awal dan tidak pernah jalan saat SSR,
   * sama seperti `read-excel-file/browser` waktu membaca file.
   */
  async function handleDownloadTemplate() {
    setError(null)
    setIsPreparingTemplate(true)
    try {
      const XLSX = await import('xlsx')
      const worksheet = XLSX.utils.aoa_to_sheet(buildImportTemplateRows())
      const workbook = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Pesanan')
      // SheetJS yang menyiapkan file & memicu unduhannya di browser.
      XLSX.writeFile(workbook, IMPORT_TEMPLATE_FILE_NAME)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat template')
    } finally {
      setIsPreparingTemplate(false)
    }
  }

  const downloadTemplateButton = (
    <button
      type="button"
      onClick={() => void handleDownloadTemplate()}
      disabled={isSubmitting || isPreparingTemplate}
      className="app-btn-outline w-full disabled:opacity-50"
    >
      <Download size={16} />
      {isPreparingTemplate ? 'Menyiapkan...' : 'Download template'}
    </button>
  )

  const importable =
    Boolean(preview) &&
    !preview?.fatalError &&
    (preview?.errors.length ?? 0) === 0
  const mergeCount =
    preview?.orders.filter((order) => order.mergeIntoExisting).length ?? 0
  // Perkiraan untuk pratinjau; server menghitung ulang dari data terbaru.
  const customerPlan = planCustomerSync(preview?.orders ?? [], customers)
  const grandTotal =
    preview?.orders.reduce((sum, order) => sum + order.total, 0) ?? 0
  const itemCount =
    preview?.orders.reduce((sum, order) => sum + order.items.length, 0) ?? 0

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60">
      <div
        className="app-shell mx-auto flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl"
        style={{ borderTop: '1px solid var(--app-border)' }}
      >
        <form className="flex min-h-0 flex-1 flex-col" onSubmit={handleSubmit}>
          <div className="min-h-0 flex-1 overflow-y-auto p-5">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-lg font-bold">
                <FileSpreadsheet size={20} />
                Import data
              </h2>
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                style={{ color: 'var(--app-text-soft)' }}
                aria-label="Tutup"
              >
                <X size={22} />
              </button>
            </div>

            <span
              className="app-badge mb-4 inline-flex"
              style={{
                background: 'var(--app-accent-soft)',
                color: 'var(--app-accent)',
              }}
            >
              {eventName}
            </span>

            {/* File yang dipilih cuma dipakai buat baca baris-barisnya di
                browser; isinya tidak diupload ke server. */}
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.csv,text/csv"
              className="hidden"
              onChange={(e) => void handleFile(e.target.files?.[0])}
            />

            {isReading && (
              <p className="text-sm" style={{ color: 'var(--app-text-soft)' }}>
                Membaca file...
              </p>
            )}

            {!isReading && !preview && (
              <div className="flex flex-col gap-4">
                <p className="text-sm leading-relaxed">
                  Upload file Excel (.xlsx) atau CSV berisi data pesanan. Kolom
                  yang dibaca:
                </p>
                <div
                  className="app-card overflow-x-auto p-0 text-xs"
                  style={{ background: 'var(--app-card-hover)' }}
                >
                  <div
                    className={`grid ${EXAMPLE_TABLE_COLS} ${EXAMPLE_TABLE_MIN_WIDTH} gap-2 border-b px-3 py-2 font-semibold`}
                    style={{ borderColor: 'var(--app-border)' }}
                  >
                    <span className="whitespace-nowrap">No urut</span>
                    <span className="whitespace-nowrap">Nama</span>
                    <span className="whitespace-nowrap">No WA</span>
                    <span className="whitespace-nowrap">item</span>
                    <span className="whitespace-nowrap">harga</span>
                    <span className="whitespace-nowrap">qty</span>
                    <span className="whitespace-nowrap">fee</span>
                  </div>
                  <div
                    className={`grid ${EXAMPLE_TABLE_COLS} ${EXAMPLE_TABLE_MIN_WIDTH} gap-2 px-3 py-2`}
                    style={{ color: 'var(--app-text-soft)' }}
                  >
                    <span>1</span>
                    <span className="whitespace-nowrap">Nia</span>
                    <span className="whitespace-nowrap">08123456789</span>
                    <span className="whitespace-nowrap">Kaos</span>
                    <span className="whitespace-nowrap">15.000</span>
                    <span>1</span>
                    <span className="whitespace-nowrap"></span>
                  </div>
                </div>
                <p className="text-xs leading-relaxed">
                  Kolom qty dan fee opsional: qty kosong dianggap 1, fee kosong
                  dihitung otomatis dari aturan fee event. Urutan kolom bebas,
                  yang penting nama header-nya ada. Satu
                  pelanggan boleh muncul di beberapa baris — barangnya otomatis
                  dikumpulkan jadi satu tagihan.
                </p>
                {downloadTemplateButton}
              </div>
            )}

            {!isReading && preview?.fatalError && (
              <div
                className="rounded-xl border p-4"
                style={{
                  borderColor: 'var(--app-danger-soft)',
                  background: 'var(--app-danger-soft)',
                }}
              >
                <p
                  className="flex items-center gap-2 text-sm font-semibold"
                  style={{ color: 'var(--app-danger)' }}
                >
                  <AlertTriangle size={16} />
                  File-nya belum bisa dipakai
                </p>
                <p
                  className="mt-1 text-xs leading-relaxed"
                  style={{ color: 'var(--app-danger)' }}
                >
                  {preview.fatalError}
                </p>
                <div className="mt-3">{downloadTemplateButton}</div>
              </div>
            )}

            {!isReading && preview && !preview.fatalError && (
              <div className="flex flex-col gap-3">
                <div className="app-card p-4">
                  <p className="text-sm font-semibold">
                    {preview.orders.length} pelanggan · {itemCount} barang
                  </p>
                  <p
                    className="mt-0.5 text-xs"
                    style={{ color: 'var(--app-text-soft)' }}
                  >
                    Total tagihan {formatIDR(grandTotal)} · {preview.dataRows}{' '}
                    baris dibaca
                    {fileName ? ` · ${fileName}` : ''}
                  </p>
                </div>

                <p
                  className="flex items-start gap-2 rounded-xl border px-3 py-2 text-xs leading-relaxed"
                  style={{
                    borderColor: 'var(--app-accent-soft)',
                    background: 'var(--app-accent-soft)',
                  }}
                >
                  <Info size={14} className="mt-0.5 flex-shrink-0" />
                  <span>
                    {feeRuleName
                      ? `Fee jastip diisi otomatis dari aturan fee "${feeRuleName}" milik event ini.`
                      : 'Event ini belum punya aturan fee jastip, jadi fee-nya diisi 0. Bisa diubah nanti dari pesanannya.'}
                  </span>
                </p>

                {mergeCount > 0 && (
                  <p
                    className="flex items-start gap-2 rounded-xl border px-3 py-2 text-xs leading-relaxed"
                    style={{
                      borderColor: 'var(--app-warning-soft)',
                      background: 'var(--app-warning-soft)',
                      color: 'var(--app-warning)',
                    }}
                  >
                    <Info size={14} className="mt-0.5 flex-shrink-0" />
                    <span>
                      {mergeCount} pelanggan sudah punya pesanan yang belum
                      lunas di event ini — barangnya digabung ke pesanan itu,
                      bukan bikin tagihan baru.
                    </span>
                  </p>
                )}

                {(customerPlan.toCreate.length > 0 ||
                  customerPlan.nameMismatches.length > 0) && (
                  <div className="app-card flex flex-col gap-2 p-4 text-xs leading-relaxed">
                    {customerPlan.toCreate.length > 0 && (
                      <label className="flex cursor-pointer items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={saveCustomers}
                          onChange={(e) => setSaveCustomers(e.target.checked)}
                          disabled={isSubmitting}
                          className="mt-0.5 size-4 shrink-0"
                          style={{ accentColor: 'var(--app-accent)' }}
                        />
                        <span>
                          <span className="block text-sm font-medium">
                            Simpan nomor baru ke daftar Customer
                          </span>
                          <span style={{ color: 'var(--app-text-soft)' }}>
                            {customerPlan.toCreate.length} nomor belum
                            terdaftar dan akan ditambahkan sebagai customer.
                            Baris tanpa nomor dilewati.
                          </span>
                        </span>
                      </label>
                    )}
                    {customerPlan.nameMismatches.length > 0 && (
                      <div style={{ color: 'var(--app-text-soft)' }}>
                        <p>
                          {customerPlan.nameMismatches.length} nomor sudah
                          terdaftar dengan nama berbeda. Nama di daftar
                          Customer tidak diubah:
                        </p>
                        <ul className="mt-1 list-disc pl-4">
                          {customerPlan.nameMismatches
                            .slice(0, 5)
                            .map((mismatch) => (
                              <li key={mismatch.importName}>
                                {mismatch.importName} → tetap{' '}
                                <b>{mismatch.customerName}</b>
                              </li>
                            ))}
                        </ul>
                        {customerPlan.nameMismatches.length > 5 && (
                          <p>
                            …dan {customerPlan.nameMismatches.length - 5}{' '}
                            lainnya.
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {preview.errors.length > 0 && (
                  <div
                    className="rounded-xl border p-4"
                    style={{
                      borderColor: 'var(--app-danger-soft)',
                      background: 'var(--app-danger-soft)',
                    }}
                  >
                    <p
                      className="flex items-center gap-2 text-sm font-semibold"
                      style={{ color: 'var(--app-danger)' }}
                    >
                      <AlertTriangle size={16} />
                      {preview.errors.length} baris belum benar
                    </p>
                    <p
                      className="mt-1 text-xs leading-relaxed"
                      style={{ color: 'var(--app-danger)' }}
                    >
                      Perbaiki dulu baris-baris ini di file-nya, lalu pilih
                      ulang file-nya. Belum ada data yang masuk ke event.
                    </p>
                    <ul className="mt-2 flex flex-col gap-1">
                      {preview.errors.slice(0, 15).map((rowError) => (
                        <li
                          key={`${rowError.rowNumber}-${rowError.message}`}
                          className="text-xs"
                          style={{ color: 'var(--app-danger)' }}
                        >
                          Baris {rowError.rowNumber}: {rowError.message}
                        </li>
                      ))}
                    </ul>
                    {preview.errors.length > 15 && (
                      <p
                        className="mt-1 text-xs"
                        style={{ color: 'var(--app-danger)' }}
                      >
                        …dan {preview.errors.length - 15} baris lainnya.
                      </p>
                    )}
                    <div className="mt-3">{downloadTemplateButton}</div>
                  </div>
                )}

                {preview.emptyRows > 0 && (
                  <p
                    className="text-xs"
                    style={{ color: 'var(--app-text-mute)' }}
                  >
                    {preview.emptyRows} baris kosong dilewati.
                  </p>
                )}

                {preview.orders.map((order) => (
                  <div key={order.customerName} className="app-card p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-semibold">
                          {order.customerName}
                        </p>
                        <p
                          className="mt-0.5 text-xs"
                          style={{ color: 'var(--app-text-soft)' }}
                        >
                          {order.customerPhone
                            ? formatPhoneNumber(order.customerPhone)
                            : 'Tanpa no. WA'}
                          {` · ${order.items.length} barang`}
                        </p>
                      </div>
                      <span className="whitespace-nowrap text-sm font-semibold">
                        {formatIDR(order.total)}
                      </span>
                    </div>

                    {order.mergeIntoExisting && (
                      <p
                        className="mt-1 text-xs"
                        style={{ color: 'var(--app-warning)' }}
                      >
                        Digabung ke pesanan yang belum lunas.
                      </p>
                    )}

                    <div className="mt-2 flex flex-col gap-2">
                      {order.items.map((item) => (
                        <div
                          key={`${item.name}-${item.originalPrice}`}
                          className="flex items-start justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate">
                              {item.qty > 1 && <b>{item.qty}x </b>}
                              {item.name}
                            </p>
                            <p style={{ color: 'var(--app-text-mute)' }}>
                              {formatIDR(item.originalPrice)} × {item.qty}
                              {item.fee > 0
                                ? ` · fee ${formatIDR(item.fee)}/barang`
                                : ' · tanpa fee'}
                            </p>
                          </div>
                          <span className="whitespace-nowrap font-medium">
                            {formatIDR(
                              (item.originalPrice + item.fee) * item.qty,
                            )}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}

                <p className="text-xs leading-relaxed">
                  Fee berlaku per barang dan ikut dikalikan jumlah. Semua
                  pesanan hasil import masuk sebagai <b>Belum Lunas</b> — status
                  pembayarannya ditandai nanti seperti pesanan biasa.
                </p>
              </div>
            )}
          </div>

          <div
            className="flex-shrink-0 border-t p-5"
            style={{
              borderColor: 'var(--app-border)',
              background: 'var(--app-card)',
            }}
          >
            {error && (
              <p
                className="mb-3 text-sm"
                style={{ color: 'var(--app-danger)' }}
              >
                {error}
              </p>
            )}

            {importable && (
              <button
                type="submit"
                disabled={isSubmitting}
                className="app-btn-primary mb-2 w-full"
              >
                {isSubmitting
                  ? 'Mengimport...'
                  : `Import ${preview?.orders.length ?? 0} pesanan`}
              </button>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="app-btn-outline flex-1 disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isReading || isSubmitting}
                className="app-btn-outline flex-1 disabled:opacity-50"
              >
                <Upload size={16} />
                {preview ? 'Ganti file' : 'Pilih file'}
              </button>
            </div>

            <p
              className="mt-3 text-[11px] leading-relaxed"
              style={{ color: 'var(--app-text-mute)' }}
            >
              Maksimal {MAX_IMPORT_ORDERS} pelanggan & {MAX_IMPORT_ROWS} baris
              sekali import.
            </p>
          </div>
        </form>
      </div>
    </div>
  )
}
