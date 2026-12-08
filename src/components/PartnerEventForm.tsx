import { useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import {
  Package,
  CalendarDays,
  ChevronRight,
  FileText,
  MapPin,
  ShoppingBag,
  Banknote,
  Upload,
} from 'lucide-react'
import {
  blobToDataUrl,
  fileToCalendarBannerBlob,
} from '../lib/calendar-banner-image'
import {
  CALENDAR_EVENT_LIMITS,
  isEndDateValid,
} from '../lib/calendar-event-input'
import { parseCatalogUrl } from '../lib/partner-catalog-rules'
import {
  parseSlotWindowInput,
  parseWibLocal,
  slotWindowWarnings,
} from '../lib/event-slot'
import { partnerProductPhotoUrl } from '../lib/partner-product-rules'
import { validateDiscountTiers } from '../lib/invoice-discount'
import type { DiscountTier } from '../lib/invoice-discount'
import DiscountTiersEditor, {
  draftsToTiers,
  tiersToDrafts,
} from './DiscountTiersEditor'
import type { TierDraft } from './DiscountTiersEditor'
import { PartnerProductPickerSheet } from './PartnerProductPicker'
import { usePartnerI18n } from './PartnerI18n'
import type { CalendarEventFormValue } from './CalendarEventForm'
import type { PartnerProductRow } from '../lib/partner-product-queries'

const FORM_ID = 'partner-event-form'

/**
 * Nilai form event partner: isian event + link katalog (kosong = tanpa
 * katalog) + jenjang diskon tagihan (kosong = tanpa diskon).
 */
export type PartnerEventFormValue = CalendarEventFormValue & {
  catalogUrl: string
  discountTiers: Array<DiscountTier>
}

type Initial = Omit<PartnerEventFormValue, 'banner' | 'exhibitors'>

/** Isian slot dari form Buat event: jam dinding WIB, kosong = tanpa slot. */
export type PartnerEventSlotValue = {
  opensAt: string
  closesAt: string
  minPurchase: number | null
}

interface PartnerEventFormProps {
  initialValue: Initial
  /** URL banner yang sudah tersimpan (null = belum ada). */
  currentBannerSrc?: string | null
  submitLabel: string
  /** Judul & penunjuk halaman untuk header desktop (>= lg). */
  title: string
  breadcrumb: string
  /** Tujuan tombol Batal desktop: detail event (kalau ada id) atau daftar. */
  cancelEventId?: string
  /**
   * Katalog partner untuk memilih produk event. Kalau tidak diisi (mis.
   * Ubah event), bagian pilihan produk tidak tampil.
   */
  products?: ReadonlyArray<PartnerProductRow>
  /** Tampilkan isian slot pemesanan + minimal pembelian. */
  withSlot?: boolean
  /** Slot tersimpan (form Ubah event). Tidak diisi = kosong (tanpa slot). */
  initialSlot?: PartnerEventSlotValue
  /** Slot sudah dibuka, jadi minimal pembelian tidak bisa diubah lagi. */
  minPurchaseLocked?: boolean
  onSubmit: (
    value: PartnerEventFormValue,
    productIds: Array<string>,
    /** Diisi hanya kalau `withSlot`. */
    slot?: PartnerEventSlotValue,
  ) => Promise<void>
}

function Field({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span
        className="text-xs font-semibold"
        style={{ color: 'var(--app-text-soft)' }}
      >
        {label}
      </span>
      {children}
    </label>
  )
}

/**
 * Form buat/ubah event untuk Partner Portal, mengikuti desain Figma (06).
 * Nilai yang dikirim sama dengan `CalendarEventForm`, jadi handler
 * `createPartnerEvent` tidak berubah. Partner tidak mengisi brand pameran
 * (diisi server).
 *
 * Mobile: satu kolom, tombol simpan menempel di bawah. Desktop (>= lg):
 * header Batal/Simpan, kartu informasi di kiri, banner & produk di kanan
 * (Figma "D6 Buat Event"). Satu DOM saja; urutan mobile diatur dengan `order`
 * dan `contents`.
 */
export default function PartnerEventForm({
  initialValue,
  currentBannerSrc = null,
  submitLabel,
  title,
  breadcrumb,
  cancelEventId,
  products,
  withSlot = false,
  initialSlot,
  minPurchaseLocked = false,
  onSubmit,
}: PartnerEventFormProps) {
  const fileInput = useRef<HTMLInputElement>(null)
  const [name, setName] = useState(initialValue.name)
  const [location, setLocation] = useState(initialValue.location)
  const [eventDate, setEventDate] = useState(initialValue.eventDate)
  const [endDate, setEndDate] = useState(initialValue.endDate)
  const [isOnline, setIsOnline] = useState(initialValue.isOnline)
  const [description, setDescription] = useState(initialValue.description)
  const [catalogUrl, setCatalogUrl] = useState(initialValue.catalogUrl)
  const [discountRows, setDiscountRows] = useState<Array<TierDraft>>(() =>
    tiersToDrafts(initialValue.discountTiers),
  )
  // Baris jenjang yang salah saat simpan (urutan isian).
  const [discountErrorIndex, setDiscountErrorIndex] = useState<number | null>(
    null,
  )
  const [slotOpensAt, setSlotOpensAt] = useState(initialSlot?.opensAt ?? '')
  const [slotClosesAt, setSlotClosesAt] = useState(initialSlot?.closesAt ?? '')
  // Hanya digit; kosong = tanpa minimal.
  const [minPurchase, setMinPurchase] = useState(
    initialSlot?.minPurchase ? String(initialSlot.minPurchase) : '',
  )
  const [bannerDataUrl, setBannerDataUrl] = useState<string | null>(null)
  // Banner tersimpan dihapus (dikirim sebagai `remove` saat simpan).
  const [removeBanner, setRemoveBanner] = useState(false)
  const [productIds, setProductIds] = useState<Array<string>>([])
  const [pickerOpen, setPickerOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { t, translateError, errorMessage } = usePartnerI18n()

  async function handlePickBanner(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError(null)
    setBusy(true)
    try {
      const blob = await fileToCalendarBannerBlob(file)
      setBannerDataUrl(await blobToDataUrl(blob))
      setRemoveBanner(false)
    } catch (err) {
      setError(errorMessage(err, t.event.bannerProcessFailed))
    } finally {
      setBusy(false)
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (!isEndDateValid(eventDate, endDate)) {
      setError(t.event.endDateError)
      return
    }
    const catalog = parseCatalogUrl(catalogUrl)
    if (!catalog.ok) {
      setError(translateError(catalog.error))
      return
    }
    const discountTiers = draftsToTiers(discountRows)
    const discountProblem = validateDiscountTiers(discountTiers)
    if (discountProblem) {
      setDiscountErrorIndex(discountProblem.index)
      setError(translateError(discountProblem.message))
      return
    }
    if (withSlot) {
      try {
        parseSlotWindowInput({ opensAt: slotOpensAt, closesAt: slotClosesAt })
      } catch (err) {
        setError(errorMessage(err, t.event.saveFailed))
        return
      }
    }
    setBusy(true)
    try {
      await onSubmit(
        {
          name: name.trim(),
          location: location.trim(),
          eventDate,
          endDate,
          isOnline,
          description: description.trim(),
          catalogUrl: catalogUrl.trim(),
          discountTiers,
          exhibitors: [],
          banner: bannerDataUrl
            ? { type: 'upload', dataUrl: bannerDataUrl }
            : removeBanner
              ? { type: 'remove' }
              : undefined,
        },
        productIds,
        withSlot
          ? {
              opensAt: slotOpensAt,
              closesAt: slotClosesAt,
              minPurchase: noSlot ? null : Number(minPurchase) || null,
            }
          : undefined,
      )
    } catch (err) {
      setError(errorMessage(err, t.event.saveFailed))
    } finally {
      setBusy(false)
    }
  }

  const iconStyle = { color: 'var(--app-text-soft)' }
  const s = t.eventDetail.slot
  const d = t.eventDetail.discount
  const noSlot = slotOpensAt === '' && slotClosesAt === ''
  const slotWarnings = withSlot
    ? slotWindowWarnings({
        closesAt: slotClosesAt === '' ? null : parseWibLocal(slotClosesAt),
        eventEndDate: endDate ?? eventDate,
        closesAfterEventMessage: s.closesAfterEvent,
      })
    : []
  const previewSrc = bannerDataUrl ?? (removeBanner ? null : currentBannerSrc)

  function handleRemoveBanner() {
    setBannerDataUrl(null)
    // Banner yang baru dipilih cukup dibatalkan; yang tersimpan ditandai hapus.
    if (currentBannerSrc) setRemoveBanner(true)
  }

  const submitText = busy ? t.common.saving : submitLabel
  const selectedProducts = (products ?? []).filter((p) =>
    productIds.includes(p.id),
  )
  const cancelClass = 'app-btn-outline no-underline'
  const buttonStyle = { minHeight: 44, fontSize: 14 }

  return (
    <>
      <form
        id={FORM_ID}
        className={`flex flex-col gap-3.5 pb-[120px] lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start lg:gap-x-5 lg:gap-y-5 lg:pb-0 ${
          // Di desktop picker produk tampil di tempat form (bukan overlay).
          pickerOpen ? 'lg:hidden' : 'lg:grid'
        }`}
        onSubmit={handleSubmit}
      >
        <header className="hidden items-start justify-between gap-4 lg:col-span-2 lg:row-start-1 lg:flex">
          <div>
            <h1 className="pm-display text-[26px] leading-tight">{title}</h1>
            <p
              className="mt-1 text-[13px]"
              style={{ color: 'var(--app-text-soft)' }}
            >
              <Link
                to="/partner/event"
                className="no-underline"
                style={{ color: 'inherit' }}
              >
                {t.event.title}
              </Link>{' '}
              / {breadcrumb}
            </p>
          </div>
          <div className="flex gap-3">
            {cancelEventId ? (
              <Link
                to="/partner/event/$id"
                params={{ id: cancelEventId }}
                className={cancelClass}
                style={buttonStyle}
              >
                {t.common.cancel}
              </Link>
            ) : (
              <Link
                to="/partner/event"
                className={cancelClass}
                style={buttonStyle}
              >
                {t.common.cancel}
              </Link>
            )}
            <button
              type="submit"
              disabled={busy}
              className="app-btn-primary"
              style={buttonStyle}
            >
              {submitText}
            </button>
          </div>
        </header>

        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handlePickBanner}
        />

        {/* Kartu informasi: di mobile hanya pembungkus transparan. */}
        <div className="contents pm-lg-card lg:col-start-1 lg:row-start-2 lg:flex lg:flex-col lg:gap-4 lg:p-6">
          <h2 className="pm-display order-1 hidden text-base lg:block">
            {t.event.info}
          </h2>

          {/* Offline / Online */}
          <div
            className="order-1 flex rounded-xl p-1 lg:w-[276px]"
            style={{ background: 'var(--pm-muted)' }}
            role="radiogroup"
            aria-label={t.event.typeLabel}
          >
            {[
              { value: false, label: t.event.offline },
              { value: true, label: t.event.online },
            ].map((opt) => (
              <button
                key={String(opt.value)}
                type="button"
                role="radio"
                aria-checked={isOnline === opt.value}
                onClick={() => setIsOnline(opt.value)}
                className="flex-1 rounded-[10px] py-2 text-sm font-semibold transition-colors"
                style={{
                  background:
                    isOnline === opt.value ? '#ffffff' : 'transparent',
                  color:
                    isOnline === opt.value
                      ? 'var(--app-accent)'
                      : 'var(--app-text-soft)',
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="order-1 flex flex-col gap-3.5 lg:gap-4">
            <Field label={t.event.name}>
              <input
                required
                autoFocus
                maxLength={CALENDAR_EVENT_LIMITS.name}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="app-input"
                placeholder={t.event.namePlaceholder}
              />
            </Field>

            <div className="grid grid-cols-2 gap-2.5 lg:gap-4">
              <Field label={t.event.startDate}>
                <div className="relative">
                  <CalendarDays
                    size={18}
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2"
                    style={iconStyle}
                  />
                  <input
                    type="date"
                    required
                    value={eventDate}
                    onChange={(e) => {
                      const value = e.target.value
                      setEventDate(value)
                      // Tanggal selesai yang jadi lebih awal dari mulai dikosongkan.
                      if (endDate && endDate < value) setEndDate(null)
                    }}
                    className="app-input pl-10"
                  />
                </div>
              </Field>
              <Field label={t.event.endDate}>
                <div className="relative">
                  <CalendarDays
                    size={18}
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2"
                    style={iconStyle}
                  />
                  <input
                    type="date"
                    min={eventDate}
                    value={endDate ?? ''}
                    onChange={(e) => setEndDate(e.target.value || null)}
                    className="app-input pl-10"
                  />
                </div>
              </Field>
            </div>

            <Field label={isOnline ? t.event.platform : t.event.location}>
              <div className="relative">
                <MapPin
                  size={18}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2"
                  style={iconStyle}
                />
                <input
                  required
                  maxLength={CALENDAR_EVENT_LIMITS.location}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="app-input pl-10"
                  placeholder={
                    isOnline
                      ? t.event.platformPlaceholder
                      : t.event.locationPlaceholder
                  }
                />
              </div>
            </Field>
          </div>

          <div className="order-3">
            <Field label={t.event.description}>
              <textarea
                rows={4}
                maxLength={CALENDAR_EVENT_LIMITS.description}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="app-input resize-none !h-[92px] lg:!h-[132px]"
                style={{ padding: '13px 14px' }}
                placeholder={t.event.descriptionPlaceholder}
              />
            </Field>
          </div>

          <div className="order-3">
            <Field label={t.event.catalogLink}>
              <div className="relative">
                <FileText
                  size={18}
                  className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2"
                  style={iconStyle}
                />
                <input
                  type="url"
                  inputMode="url"
                  value={catalogUrl}
                  onChange={(e) => setCatalogUrl(e.target.value)}
                  className="app-input pl-10"
                  placeholder="https://drive.google.com/file/d/..."
                />
              </div>
            </Field>
            <p
              className="mt-1.5 text-[11px]"
              style={{ color: 'var(--app-text-soft)' }}
            >
              {t.event.catalogHint}
            </p>
          </div>

          {withSlot && (
            <div className="order-3 flex flex-col gap-3.5 lg:gap-4">
              <div>
                <h2 className="pm-display text-base">{s.title}</h2>
                <p
                  className="mt-1 text-[11px]"
                  style={{ color: 'var(--app-text-soft)' }}
                >
                  {s.intro} {s.createHint}
                </p>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:gap-4">
                <Field label={s.opens}>
                  <input
                    type="datetime-local"
                    value={slotOpensAt}
                    onChange={(e) => setSlotOpensAt(e.target.value)}
                    className="app-input"
                  />
                </Field>
                <Field label={s.closes}>
                  <input
                    type="datetime-local"
                    min={slotOpensAt || undefined}
                    value={slotClosesAt}
                    onChange={(e) => setSlotClosesAt(e.target.value)}
                    className="app-input"
                  />
                </Field>
              </div>
              <div>
                <Field label={s.minPurchase}>
                  <div className="relative">
                    <Banknote
                      size={18}
                      className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2"
                      style={iconStyle}
                    />
                    <input
                      type="text"
                      inputMode="numeric"
                      value={
                        minPurchase === ''
                          ? ''
                          : Number(minPurchase).toLocaleString('id-ID')
                      }
                      onChange={(e) =>
                        setMinPurchase(
                          e.target.value
                            .replace(/\D/g, '')
                            .replace(/^0+/, '')
                            .slice(0, 12),
                        )
                      }
                      placeholder={s.minPurchaseNone}
                      disabled={noSlot || minPurchaseLocked}
                      className="app-input pl-10 disabled:opacity-60"
                    />
                  </div>
                </Field>
                <p
                  className="mt-1.5 text-[11px]"
                  style={{ color: 'var(--app-text-soft)' }}
                >
                  {minPurchaseLocked ? s.minPurchaseLocked : s.minPurchaseHint}
                </p>
              </div>
              {slotWarnings.map((w) => (
                <p
                  key={w}
                  className="text-xs"
                  style={{ color: 'var(--app-warning)' }}
                >
                  {w}
                </p>
              ))}
            </div>
          )}

          <div className="order-3 flex flex-col gap-3.5 lg:gap-4">
            <div>
              <h2 className="pm-display text-base">{d.title}</h2>
              <p
                className="mt-1 text-[11px]"
                style={{ color: 'var(--app-text-soft)' }}
              >
                {d.intro} {d.formHint}
              </p>
            </div>
            <DiscountTiersEditor
              rows={discountRows}
              onChange={(next) => {
                setDiscountErrorIndex(null)
                setDiscountRows(next)
              }}
              errorIndex={discountErrorIndex}
            />
          </div>
        </div>

        <div className="contents lg:col-start-2 lg:row-start-2 lg:flex lg:flex-col lg:gap-5">
          <div className="order-2 flex flex-col gap-3.5 pm-lg-card lg:gap-3 lg:p-5">
            <h2 className="pm-display hidden text-base lg:block">
              {t.event.banner}
            </h2>
            <button
              type="button"
              disabled={busy}
              onClick={() => fileInput.current?.click()}
              className="flex w-full items-center gap-3 rounded-2xl border p-3.5 text-left disabled:opacity-60 lg:min-h-[158px] lg:flex-col lg:justify-center lg:overflow-hidden lg:p-0 lg:text-center"
              style={{
                borderColor: 'var(--app-border)',
                background: 'var(--pm-input)',
              }}
            >
              {previewSrc ? (
                <img
                  src={previewSrc}
                  alt={t.event.bannerPreview}
                  className="h-12 w-20 shrink-0 rounded-xl object-cover lg:h-[158px] lg:w-full lg:rounded-none"
                />
              ) : (
                <Upload
                  size={22}
                  className="shrink-0"
                  style={{ color: 'var(--app-accent)' }}
                />
              )}
              <span className="flex flex-col gap-0.5 lg:items-center lg:pb-3">
                <span
                  className="text-[13px] font-bold"
                  style={{ color: 'var(--app-accent)' }}
                >
                  {busy
                    ? t.common.processing
                    : previewSrc
                      ? t.event.bannerChange
                      : t.event.bannerUpload}
                </span>
                <span
                  className="text-[11px]"
                  style={{ color: 'var(--app-text-soft)' }}
                >
                  {t.event.bannerSpec}
                </span>
              </span>
            </button>
            {previewSrc && (
              <button
                type="button"
                disabled={busy}
                onClick={handleRemoveBanner}
                className="-mt-2 self-start text-xs font-semibold disabled:opacity-50 lg:mt-0"
                style={{ color: 'var(--app-danger)' }}
              >
                {t.event.bannerRemove}
              </button>
            )}
          </div>

          {products && (
            <>
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="order-4 flex w-full items-center gap-3 rounded-2xl border bg-white p-3.5 text-left lg:hidden"
                style={{ borderColor: 'var(--app-border)' }}
              >
                <ShoppingBag
                  size={22}
                  className="shrink-0"
                  style={{ color: 'var(--app-accent)' }}
                />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-sm font-bold">
                    {t.event.productsInThisEvent}
                  </span>
                  <span
                    className="text-[11px]"
                    style={{ color: 'var(--app-text-soft)' }}
                  >
                    {productIds.length === 0
                      ? t.event.productsOptional
                      : t.event.productsSelected(productIds.length)}
                  </span>
                </span>
                <ChevronRight
                  size={18}
                  className="shrink-0"
                  style={iconStyle}
                />
              </button>

              <div className="pm-lg-card order-3 hidden flex-col gap-3 p-5 lg:flex">
                <div className="flex items-center justify-between">
                  <h2 className="pm-display text-base">
                    {t.event.productsInEvent}
                  </h2>
                  <span
                    className="app-badge"
                    style={{
                      background: 'var(--app-success-soft)',
                      color: 'var(--app-success)',
                    }}
                  >
                    {t.event.productCount(productIds.length)}
                  </span>
                </div>
                {selectedProducts.length === 0 ? (
                  <p
                    className="text-[13px]"
                    style={{ color: 'var(--app-text-soft)' }}
                  >
                    {t.event.productsOptionalDot}
                  </p>
                ) : (
                  <ul className="flex max-h-[320px] flex-col gap-2.5 overflow-y-auto">
                    {selectedProducts.map((p) => {
                      const photoUrl = partnerProductPhotoUrl(
                        p.id,
                        p.photoUpdatedAt,
                      )
                      return (
                        <li key={p.id} className="flex items-center gap-3">
                          <div
                            className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg"
                            style={{
                              background: 'var(--pm-tint)',
                              color: 'var(--pm-gold)',
                            }}
                          >
                            {photoUrl ? (
                              <img
                                src={photoUrl}
                                alt=""
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <Package size={15} />
                            )}
                          </div>
                          <span className="truncate text-sm font-medium">
                            {p.name}
                          </span>
                        </li>
                      )
                    })}
                  </ul>
                )}
                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  className="self-start text-xs font-semibold"
                  style={{ color: 'var(--app-accent)' }}
                >
                  {t.event.manageProducts}
                </button>
              </div>
            </>
          )}
        </div>

        {error && (
          <p
            className="order-5 text-sm lg:col-span-2 lg:row-start-3"
            style={{ color: 'var(--app-danger)' }}
          >
            {error}
          </p>
        )}
      </form>

      {pickerOpen && products && (
        <PartnerProductPickerSheet
          title={t.event.pickerTitle}
          breadcrumb={breadcrumb}
          products={products}
          initialIds={productIds}
          onClose={() => setPickerOpen(false)}
          onSave={(ids) => {
            setProductIds(ids)
            setPickerOpen(false)
          }}
        />
      )}

      <div className="pm-footer lg:hidden">
        <button
          type="submit"
          form={FORM_ID}
          disabled={busy}
          className="app-btn-primary w-full"
        >
          {submitText}
        </button>
      </div>
    </>
  )
}
