import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ChevronDown, MessageCircle, Search, XCircle } from 'lucide-react'
import Pagination from './ui/Pagination'
import PartnerRowChip from './PartnerRowChip'
import SubmitStatusBadge from './SubmitStatusBadge'
import ConfirmModal from './ui/ConfirmModal'
import { usePartnerI18n, usePartnerT } from './PartnerI18n'
import { formatWibDateTime } from '../lib/event-slot'
import { getPartnerSubmitList } from '../lib/partner-submit-list'
import { buildWhatsAppLink, formatPhoneNumber } from '../lib/format'
import { getPartnerJastiperDetail } from '../lib/partner-jastiper-detail'
import { formatRupiah } from '../lib/partner-product-rules'
import { useClientPager } from '../lib/use-client-pager'
import SortHeader, { ariaSortOf } from './ui/SortHeader'
import { sortRows } from '../lib/table-sort'
import { useTableSort } from '../lib/use-table-sort'
import { mergeReviewedRows } from '../lib/partner-review-merge'
import { priceSubmission, rowPriceParts } from '../lib/submission-pricing'
import type { RowPricePart } from '../lib/submission-pricing'
import { displayItemName } from '../lib/partner-item-label'
import {
  allocateApproved,
  overStockRowIds,
  buildDisplayEntries,
  splitApproved,
} from '../lib/partner-stock-review'
import {
  cancelSubmittedRowBatch,
  getPartnerSubmissions,
  reviewSubmissionBatch,
} from '../lib/submit-functions'
import type {
  PartnerSubmitList,
  PartnerSubmitRow,
} from '../lib/partner-submit-list'
import type {
  ReplacementPair,
  ReviewBrand,
  ReviewRow,
  ReviewSubmission,
} from '../lib/submit-review-queries'

const NO_PRICES: PartnerSubmitList['itemPrices'] = {
  paketByItem: {},
  unitPriceByItem: {},
}

/**
 * Cek pesanan satu jastiper di event partner: ringkasan gabungan di atas, lalu
 * satu blok per submit. Isi "Dapat" untuk barang pengajuan, lalu tekan Selesai
 * dicek per submit. Pemesan dan harga jual tidak ditampilkan.
 */
export default function PartnerJastiperCheck({
  calendarEventId,
  brandId,
  submit,
}: {
  calendarEventId: string
  brandId: string
  /** Nomor submit yang dibuka di tab saat halaman dibuka. Kosong = tab Semua. */
  submit?: number
}) {
  const queryClient = useQueryClient()
  const t = usePartnerT()
  const c = t.check
  const subs = useQuery({
    // brandId ikut ke server supaya hanya data jastiper ini yang dibaca.
    queryKey: ['partner-submissions', calendarEventId, brandId],
    queryFn: () =>
      getPartnerSubmissions({ data: { calendarEventId, brandId } }),
  })
  const detail = useQuery({
    queryKey: ['partner-jastiper-detail', calendarEventId, brandId],
    queryFn: () =>
      getPartnerJastiperDetail({ data: { calendarEventId, brandId } }),
  })

  const submitList = useQuery({
    queryKey: ['partner-submit-list', calendarEventId, brandId],
    queryFn: () => getPartnerSubmitList({ data: { calendarEventId, brandId } }),
  })

  const brand: ReviewBrand | undefined = (subs.data ?? []).find(
    (b) => b.brandId === brandId,
  )
  const submissions = useMemo(
    () =>
      [...(brand?.submissions ?? [])].sort((a, b) => a.submitNo - b.submitNo),
    [brand],
  )
  const [search, setSearch] = useState('')
  const searchKey = search.trim().toLowerCase()

  const [approved, setApproved] = useState<Partial<Record<string, number>>>({})
  const [error, setError] = useState<string | null>(null)
  const pendingSubs = submissions.filter(hasPending)

  // Isian awal "Dapat" dibatasi stok varian; baris varian yang sama berbagi stok.
  const defaultDapat = useMemo(() => {
    const result: Partial<Record<string, number>> = {}
    for (const sub of submissions) {
      Object.assign(
        result,
        allocateApproved(allRows(sub).filter((r) => r.status === 'pengajuan')),
      )
    }
    return result
  }, [submissions])
  const dapatOf = (r: ReviewRow) =>
    approved[r.id] ?? defaultDapat[r.id] ?? r.qty
  // Baris yang jumlah "Dapat"-nya (dijumlah per varian) melebihi stok.
  const { overRows, overSubs } = useMemo(() => {
    const rowIds = new Set<string>()
    const subIds = new Set<string>()
    for (const sub of submissions) {
      const pending = allRows(sub).filter((r) => r.status === 'pengajuan')
      const values = Object.fromEntries(
        pending.map((r) => [
          r.id,
          approved[r.id] ?? defaultDapat[r.id] ?? r.qty,
        ]),
      )
      for (const id of overStockRowIds(pending, values)) {
        rowIds.add(id)
        subIds.add(sub.submissionId)
      }
    }
    return { overRows: rowIds, overSubs: subIds }
  }, [submissions, approved, defaultDapat])
  const rowsBySubmission = new Map(
    (submitList.data?.rows ?? []).map((r) => [r.submissionId, r]),
  )
  const summary = summarize(submitList.data?.rows ?? [])
  // Total tagihan dihitung per jastiper di server: submit yang sudah ditagih
  // memakai angka tagihannya, sisanya dipaketkan bersama.
  const totalAmount =
    submitList.data?.brandTotals[brandId] ?? summary.approvedAmount

  // Tab submit: satu submit sekaligus. Awalnya mengikuti parameter `submit`;
  // tanpa itu, submit pertama yang masih menunggu dicek, atau submit terbaru.
  const [tab, setTab] = useState<number | null>(submit ?? null)
  useEffect(() => {
    setTab(submit ?? null)
  }, [submit])
  const activeTab =
    tab !== null && submissions.some((x) => x.submitNo === tab)
      ? tab
      : (pendingSubs.at(0)?.submitNo ?? submissions.at(-1)?.submitNo ?? null)
  const shownSubmissions = submissions.filter((x) => x.submitNo === activeTab)

  // Geser deretan tab supaya tab aktif terlihat. Pakai scrollTo pada kontainer
  // (bukan scrollIntoView) agar halaman tidak ikut melompat secara vertikal.
  const tabListRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const list = tabListRef.current
    const active = list?.querySelector<HTMLElement>('[aria-selected="true"]')
    if (!list || !active) return
    list.scrollTo({
      left: active.offsetLeft - (list.clientWidth - active.offsetWidth) / 2,
      behavior: 'smooth',
    })
  }, [activeTab, submissions.length])

  const invalidateAfterChange = () => {
    queryClient.invalidateQueries({
      queryKey: ['partner-submissions', calendarEventId],
    })
    queryClient.invalidateQueries({
      queryKey: ['partner-jastiper-detail', calendarEventId, brandId],
    })
    queryClient.invalidateQueries({
      queryKey: ['partner-submit-list', calendarEventId],
    })
    queryClient.invalidateQueries({
      queryKey: ['partner-event-revenue', calendarEventId],
    })
    queryClient.invalidateQueries({
      queryKey: ['partner-event-picklist', calendarEventId],
    })
  }

  // Error batalkan ditampilkan di blok submit tempat tombolnya ditekan.
  const [cancelError, setCancelError] = useState<{
    submissionId: string
    message: string
  } | null>(null)
  const [cancelAsk, setCancelAsk] = useState<{
    submissionId: string
    product: string
    pcs: number
    targets: Array<CancelTarget>
  } | null>(null)
  const cancelMutation = useMutation({
    mutationFn: (input: {
      submissionId: string
      targets: Array<CancelTarget>
    }) =>
      cancelSubmittedRowBatch({
        data: { rows: input.targets, calendarEventId },
      }),
    onSuccess: () => {
      setCancelError(null)
      setCancelAsk(null)
      invalidateAfterChange()
    },
    onError: (err, input) => {
      setCancelAsk(null)
      setCancelError({
        submissionId: input.submissionId,
        message: err instanceof Error ? err.message : c.cancelFailed,
      })
    },
  })

  const mutation = useMutation({
    mutationFn: (sub: ReviewSubmission) => {
      const dapat = dapatOf
      return reviewSubmissionBatch({
        data: {
          submissionId: sub.submissionId,
          itemDecisions: sub.satuan
            .filter((r) => r.status === 'pengajuan')
            .map((r) => ({ id: r.id, approvedQty: dapat(r) })),
          componentDecisions: sub.paket.flatMap((b) =>
            b.rows
              .filter((r) => r.status === 'pengajuan')
              .map((r) => ({ id: r.id, approvedQty: dapat(r) })),
          ),
        },
      })
    },
    onSuccess: () => {
      setError(null)
      setApproved({})
      invalidateAfterChange()
    },
    onError: (err) =>
      setError(err instanceof Error ? err.message : c.saveFailed),
  })

  const d = detail.data
  const hasRejected = summary.pcs.rejected > 0
  const waLink = d?.waNumber
    ? buildWhatsAppLink(d.waNumber, c.waGreeting(d.brandName))
    : null

  if (subs.isLoading || detail.isLoading || submitList.isLoading)
    return <p className="text-sm">{t.common.loading}</p>

  const contactCard = d && (
    <section className="app-card p-4 text-[13px]">
      <p
        className="text-[11px] font-semibold uppercase tracking-wide"
        style={{ color: 'var(--pm-gold)' }}
      >
        {c.contact}
      </p>
      <p className="mt-2">
        {d.brandName}
        {d.waNumber && (
          <span style={{ color: 'var(--app-text-soft)' }}>
            {' '}
            · {formatPhoneNumber(d.waNumber)}
          </span>
        )}
      </p>
      {waLink && (
        <a
          href={waLink}
          target="_blank"
          rel="noreferrer"
          className="mt-3 flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-[13px] font-semibold no-underline hover:brightness-95"
          // Warna teks inline: aturan warna link global menimpa class `text-white`.
          style={{ background: '#1A7F43', color: '#FFFFFF' }}
        >
          <MessageCircle size={16} aria-hidden="true" />
          {c.contactWa}
        </a>
      )}
    </section>
  )

  // Belum ada pengiriman dari jastiper: tampilkan kondisi kosong.
  if (submissions.length === 0) {
    return (
      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <section className="app-card flex min-h-[260px] flex-col items-center justify-center p-8 text-center">
          <div
            className="flex size-14 items-center justify-center rounded-full text-[18px]"
            style={{ background: 'var(--pm-tint)' }}
          >
            …
          </div>
          <h2 className="mt-4 text-base font-semibold">{c.emptyTitle}</h2>
          <p
            className="mt-2 max-w-md text-[13px]"
            style={{ color: 'var(--app-text-soft)' }}
          >
            {c.emptyBody}
          </p>
        </section>
        <div className="flex flex-col gap-3">
          <section className="app-card p-4">
            <PartnerRowChip label={c.draft} tone="neutral" />
            <h3 className="mt-2 text-base font-semibold">
              {c.waitingJastiper}
            </h3>
            <p
              className="mt-1 text-[13px]"
              style={{ color: 'var(--app-text-soft)' }}
            >
              {c.waitingJastiperBody}
            </p>
          </section>
          {contactCard}
        </div>
      </div>
    )
  }

  // Pencarian ada di baris judul submit (lihat SubmitBlock), supaya baris itu
  // tidak menyisakan ruang kosong dan tidak perlu baris terpisah.
  const searchField = (
    <div className="relative w-full sm:ml-auto sm:w-[260px] sm:shrink-0">
      <Search
        size={17}
        className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2"
        style={{ color: 'var(--app-text-soft)' }}
      />
      <input
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder={c.searchProduct}
        aria-label={c.searchProduct}
        className="app-input pl-10"
        style={{ height: 42, borderRadius: 12 }}
      />
    </div>
  )

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
      <div className="flex min-w-0 flex-col gap-3">
        {submissions.length > 1 && (
          <div
            ref={tabListRef}
            className="relative -mx-1 flex min-w-0 gap-2 overflow-x-auto px-1 py-1 [scrollbar-width:thin]"
            role="tablist"
            aria-label={c.pickSubmission}
          >
            {submissions.map((x) => (
              <button
                key={x.submitNo}
                type="button"
                role="tab"
                aria-selected={activeTab === x.submitNo}
                onClick={() => setTab(x.submitNo)}
                className={`pm-chip shrink-0 ${activeTab === x.submitNo ? 'pm-chip--active' : ''}`}
              >
                {c.submissionTab(x.submitNo)}
              </button>
            ))}
          </div>
        )}
        {shownSubmissions.map((sub) => (
          <SubmitBlock
            key={sub.submissionId}
            sub={sub}
            searchField={searchField}
            info={rowsBySubmission.get(sub.submissionId)}
            itemPrices={submitList.data?.itemPrices ?? NO_PRICES}
            searchKey={searchKey}
            dapatOf={dapatOf}
            overRows={overRows}
            onChangeDapat={(row, max, value) =>
              setApproved((prev) => ({
                ...prev,
                [row.id]: Math.min(max, Math.max(0, Math.floor(value) || 0)),
              }))
            }
            onSetDapat={(values) =>
              setApproved((prev) => ({ ...prev, ...values }))
            }
            cancelling={cancelMutation.isPending}
            cancelError={
              cancelError?.submissionId === sub.submissionId
                ? cancelError.message
                : null
            }
            onCancel={(product, pcs, targets) =>
              setCancelAsk({
                submissionId: sub.submissionId,
                product,
                pcs,
                targets,
              })
            }
          />
        ))}
      </div>

      <div className="flex flex-col gap-3 lg:sticky lg:top-4 lg:self-start">
        <section className="app-card p-4">
          <PartnerRowChip
            label={pendingSubs.length > 0 ? c.submitted : c.approved}
            tone={pendingSubs.length > 0 ? 'info' : 'success'}
          />
          {pendingSubs.length > 0 ? (
            <>
              <h3 className="mt-2 text-base font-semibold">{c.checkThis}</h3>
              <p
                className="mt-1 text-[13px]"
                style={{ color: 'var(--app-text-soft)' }}
              >
                {c.checkHint}
              </p>
              {error && (
                <p className="mt-2 text-xs text-[var(--app-danger)]">{error}</p>
              )}
              <div className="mt-3 flex flex-col gap-2">
                {pendingSubs.map((sub) => (
                  <button
                    key={sub.submissionId}
                    type="button"
                    onClick={() => mutation.mutate(sub)}
                    disabled={
                      mutation.isPending || overSubs.has(sub.submissionId)
                    }
                    className="w-full rounded-lg px-4 py-2 text-sm font-semibold text-[var(--app-on-solid)] disabled:opacity-50"
                    style={{ background: 'var(--app-accent)' }}
                  >
                    {c.doneChecking(sub.submitNo)}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <h3 className="mt-2 text-base font-semibold">{c.finalResult}</h3>
              <p
                className="mt-1 text-[13px]"
                style={{ color: 'var(--app-text-soft)' }}
              >
                {c.finalBody}
              </p>
              <p
                className="mt-2 text-xs"
                style={{
                  color: hasRejected
                    ? 'var(--app-danger)'
                    : 'var(--app-success)',
                }}
              >
                {hasRejected ? c.someRejected : c.allEnough}
              </p>
            </>
          )}
        </section>

        <SummaryCard summary={summary} totalAmount={totalAmount} />

        {contactCard}
      </div>

      <ConfirmModal
        open={cancelAsk !== null}
        title={c.cancelTitle}
        content={
          cancelAsk && (
            <>
              {c.cancelConfirmBefore(cancelAsk.pcs)}
              <strong style={{ color: 'var(--app-text)' }}>
                {cancelAsk.product}
              </strong>
              {c.cancelConfirmAfter}
            </>
          )
        }
        okText={c.cancelItem}
        cancelText={c.cancelKeep}
        loading={cancelMutation.isPending}
        loadingText={c.cancelling}
        onOk={() => {
          if (cancelAsk) {
            cancelMutation.mutate({
              submissionId: cancelAsk.submissionId,
              targets: cancelAsk.targets,
            })
          }
        }}
        onCancel={() => setCancelAsk(null)}
      />
    </div>
  )
}

type Summary = {
  submitCount: number
  pcs: PartnerSubmitRow['pcs']
  approvedAmount: number
  pendingAmount: number
}

function summarize(rows: Array<PartnerSubmitRow>): Summary {
  const pcs = { total: 0, approved: 0, rejected: 0, cancelled: 0, pending: 0 }
  let approvedAmount = 0
  let pendingAmount = 0
  for (const r of rows) {
    pcs.total += r.pcs.total
    pcs.approved += r.pcs.approved
    pcs.rejected += r.pcs.rejected
    pcs.cancelled += r.pcs.cancelled
    pcs.pending += r.pcs.pending
    approvedAmount += r.approvedAmount
    pendingAmount += r.pendingAmount
  }
  return { submitCount: rows.length, pcs, approvedAmount, pendingAmount }
}

/** Ringkasan gabungan seluruh submit jastiper ini. */
function SummaryCard({
  summary,
  totalAmount,
}: {
  summary: Summary
  /** Total tagihan per jastiper, paket dihitung dari semua pcs-nya. */
  totalAmount: number
}) {
  const { pcs } = summary
  const c = usePartnerT().check
  const segments = [
    {
      key: 'approved',
      label: c.segReceived,
      value: pcs.approved,
      color: 'var(--app-success)',
    },
    {
      key: 'rejected',
      label: c.segRejected,
      value: pcs.rejected,
      color: 'var(--app-danger)',
    },
    {
      key: 'cancelled',
      label: c.segCancelled,
      value: pcs.cancelled,
      color: 'var(--app-text-mute)',
    },
    {
      key: 'pending',
      label: c.segWaiting,
      value: pcs.pending,
      color: 'var(--app-warning)',
    },
  ]
  const totalPcs = segments.reduce((sum, s) => sum + s.value, 0)
  const anyPending = pcs.pending > 0
  // Rincian pcs per status tertutup dari awal supaya kartunya ringkas.
  const [open, setOpen] = useState(false)

  return (
    <section className="app-card p-4 text-[13px]">
      <div className="flex items-center justify-between gap-3">
        <p
          className="text-[11px] font-semibold uppercase tracking-wide"
          style={{ color: 'var(--pm-gold)' }}
        >
          {c.summary}
        </p>
        <span className="text-xs" style={{ color: 'var(--app-text-soft)' }}>
          {c.summaryCount(summary.submitCount)}
          <span className="pm-num">{totalPcs}</span> pcs
        </span>
      </div>

      <div className="mt-3 flex flex-col gap-3">
        <div className="min-w-0">
          <p style={{ color: 'var(--app-text-soft)' }}>{c.totalInvoice}</p>
          <p className="pm-num text-[22px] font-bold leading-tight">
            {formatRupiah(totalAmount)}
          </p>
        </div>
        {anyPending && (
          <div
            className="flex items-center justify-between gap-2 rounded-lg px-3 py-2"
            style={{ background: 'var(--app-warning-soft)' }}
          >
            <p className="text-xs" style={{ color: 'var(--app-text-soft)' }}>
              {c.notChecked}
              <span className="pm-num">{pcs.pending}</span> pcs
            </p>
            <p className="pm-num text-[13px] font-semibold">
              +{formatRupiah(summary.pendingAmount)}
            </p>
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="mt-3 flex w-full items-center justify-between gap-2 border-t pt-3 text-left text-xs font-semibold"
        style={{ borderColor: 'var(--app-border)', color: 'var(--app-text-soft)' }}
      >
        {open ? c.hideDetail : c.showDetail}
        <ChevronDown
          size={16}
          aria-hidden="true"
          className={`shrink-0 transition-transform duration-300 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {/* Selalu dirender supaya buka-tutupnya beranimasi (tinggi 0fr <-> 1fr). */}
      <div
        aria-hidden={!open}
        className="grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none"
        style={{ gridTemplateRows: open ? '1fr' : '0fr', opacity: open ? 1 : 0 }}
      >
        <div className="min-h-0 overflow-hidden">
          <dl className="flex flex-col gap-1.5 pt-2">
            {segments.map((s) => (
              <div
                key={s.key}
                className="flex items-center justify-between gap-2 text-xs"
              >
                <dt
                  className="flex items-center gap-1.5"
                  style={{ color: 'var(--app-text-soft)' }}
                >
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{ background: s.color }}
                  />
                  {s.label}
                </dt>
                <dd className="pm-num font-semibold">{s.value} pcs</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  )
}

/** Satu submit: judul (nomor, waktu, status, hasil) dan tabel barangnya. */
function SubmitBlock({
  sub,
  searchField,
  info,
  itemPrices,
  searchKey,
  dapatOf,
  overRows,
  onChangeDapat,
  onSetDapat,
  cancelling,
  cancelError,
  onCancel,
}: {
  sub: ReviewSubmission
  /** Input pencarian produk, tampil di kanan baris judul. */
  searchField: React.ReactNode
  info: PartnerSubmitRow | undefined
  itemPrices: PartnerSubmitList['itemPrices']
  searchKey: string
  dapatOf: (r: ReviewRow) => number
  overRows: Set<string>
  onChangeDapat: (row: ReviewRow, max: number, value: number) => void
  /** Isi banyak baris sekaligus (baris gabungan satu varian). */
  onSetDapat: (values: Record<string, number>) => void
  cancelling: boolean
  cancelError: string | null
  onCancel: (product: string, pcs: number, targets: Array<CancelTarget>) => void
}) {
  const { t, intlLocale } = usePartnerI18n()
  const c = t.check
  const mergedChip = {
    disetujui: { label: c.mergedApproved, tone: 'success' },
    sebagian: { label: c.mergedPartial, tone: 'warn' },
    ditolak: { label: c.mergedRejected, tone: 'danger' },
    dibatalkan: { label: c.mergedCancelled, tone: 'neutral' },
  } as const
  const columnLabels: Record<MergedSortKey, string> = {
    productName: c.colProduct,
    variation: c.colVariation,
    size: c.colSize,
    total: c.colTotal,
    priceType: c.colPriceType,
    stock: c.colStock,
    requested: c.colRequested,
    approved: c.colReceived,
    status: c.colStatus,
  }
  const rows = allRows(sub).filter((r) =>
    r.productName.toLowerCase().includes(searchKey),
  )
  // Setelah dicek, satuan dan komponen paket yang sama digabung jadi satu baris.
  // Harga: snapshot tagihan kalau sudah ditagih, perkiraan kalau belum. Tagihan
  // lama tanpa snapshot per barang tidak menampilkan harga per baris.
  const merged = hasPending(sub)
    ? null
    : info?.priceSource
      ? mergeReviewedRows(
          rows,
          itemPrices.paketByItem,
          itemPrices.unitPriceByItem,
        )
      : mergeReviewedRows(rows)
  // Sebelum dicek: pcs disetujui + isian "Dapat" dipaketkan dengan harga dan
  // aturan yang dibekukan saat submit, dihitung ulang tiap isian berubah.
  // Hasilnya sama dengan yang dilihat jastiper kalau semua barang didapat.
  const livePricing = merged
    ? null
    : priceSubmission(
        allRows(sub).map((r) => ({
          id: r.id,
          label: r.label,
          qty:
            r.status === 'pengajuan'
              ? dapatOf(r)
              : r.status === 'disetujui'
                ? r.qty
                : 0,
          price: r.pricing,
          addedAt: new Date(r.addedAt),
        })),
        sub.pricingRules,
      )
  /** Tipe harga: satu baris per bagian (paket per aturan, lalu satuan). */
  const priceTypeCell = (parts: Array<RowPricePart>) => (
    <td className="whitespace-nowrap px-4 py-3">
      {parts.length === 0
        ? '-'
        : parts.map((p, i) => (
            <span
              key={i}
              className="block"
              title={p.kind === 'paket' ? p.ruleName : undefined}
            >
              {parts.length > 1 && (
                <span className="pm-num">{p.qty} pcs · </span>
              )}
              {p.kind === 'paket'
                ? c.bundlePrice(formatRupiah(p.bundlePrice), p.bundlePcs)
                : c.unitPrice(formatRupiah(p.unitPrice))}
            </span>
          ))}
    </td>
  )
  const priceCells = (rowsHere: Array<ReviewRow>, pcs: number) => {
    const { parts, total } = livePricing
      ? rowPriceParts(
          rowsHere.map((r) => r.id),
          pcs,
          livePricing.prices,
          rowsHere[0]?.pricing?.price ?? null,
        )
      : { parts: [], total: null }
    return (
      <>
        <td className="pm-num px-4 py-3 text-right font-semibold">
          {total === null || pcs <= 0 ? '-' : formatRupiah(total)}
        </td>
        {priceTypeCell(pcs <= 0 ? [] : parts)}
      </>
    )
  }
  // Nilai submit di judul: hitungan langsung selama masih dicek, selain itu
  // harga submit dari server (sama dengan yang dilihat jastiper).
  const headerAmount = !info
    ? null
    : livePricing && !info.invoice
      ? livePricing.amount
      : (info.submitPrice?.amount ?? null)
  // Sebelum dicek, baris pengajuan dengan varian yang sama digabung jadi satu
  // baris (satu isian "Dapat", dibagi ke baris aslinya urut FIFO). Barang
  // pengganti tidak digabung supaya pasangannya dengan barang ditolak tetap jelas.
  const entries = merged
    ? []
    : buildDisplayEntries(rows, (r) =>
        r.status === 'pengajuan' && !r.replaces && r.partnerVariantId
          ? r.partnerVariantId
          : null,
      )
  const rowPager = useClientPager(entries)
  const mergedSort = useTableSort<MergedSortKey>()
  const mergedPager = useClientPager(
    sortRows(merged ?? [], mergedSort.sort, {
      productName: (m) => m.productName,
      variation: (m) => m.variation,
      size: (m) => m.size,
      total: (m) => m.total,
      priceType: (m) => m.priceParts.at(0)?.kind ?? null,
      stock: (m) => m.stock,
      requested: (m) => m.requested,
      approved: (m) => m.approved,
      status: (m) => mergedChip[m.status].label,
    }),
  )
  const pager = merged ? mergedPager : rowPager
  // Barang ditolak -> nama penggantinya, untuk keterangan di baris yang ditolak.
  const replacedBy = new Map(
    (sub.replacementPairs ?? [])
      .filter((p) => p.replacements.length > 0)
      .map((p) => [
        p.rejected.id,
        p.replacements.map((r) => displayItemName(r.label)).join(', '),
      ]),
  )
  const pagedRows = rowPager.paged
  const pagedMerged = mergedPager.paged
  // Barang yang sudah disetujui bisa dibatalkan selama submit belum ditagih.
  const canCancel = !info?.invoice
  const showAction =
    canCancel && allRows(sub).some((r) => r.status === 'disetujui')
  const cancelButton = (
    product: string,
    pcs: number,
    targets: Array<CancelTarget>,
  ) =>
    canCancel && targets.length > 0 ? (
      <button
        type="button"
        className="app-icon-action"
        data-tone="danger"
        aria-label={`${c.cancelItem}: ${product}`}
        title={c.cancelItem}
        disabled={cancelling}
        onClick={() => onCancel(product, pcs, targets)}
      >
        <XCircle size={16} aria-hidden />
      </button>
    ) : null
  return (
    <section className="flex flex-col gap-2">
      <div className="flex flex-col gap-3 px-1 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
          <h2 className="text-base font-bold">{c.submissionNo(sub.submitNo)}</h2>
          {sub.reopened && (
            <span className="text-xs" style={{ color: 'var(--app-text-soft)' }}>
              {c.hasReplacement}
            </span>
          )}
          <span className="text-xs" style={{ color: 'var(--app-text-soft)' }}>
            {formatWibDateTime(sub.submittedAt, intlLocale)}
          </span>
          {info?.invoice ? (
            <Link
              to="/partner/tagihan/$invoiceId"
              params={{ invoiceId: info.invoice.id }}
              className="no-underline"
              title={c.openInvoice}
            >
              <SubmitStatusBadge
                checked={sub.checked}
                state={info.invoiceState}
                invoiceNumber={info.invoice.number}
                invoiceStatus={info.invoice.status}
              />
            </Link>
          ) : (
            <SubmitStatusBadge
              checked={sub.checked}
              state={info?.invoiceState}
              invoiceNumber={info?.invoice?.number}
            />
          )}
          {info && (
            <span className="text-xs" style={{ color: 'var(--app-text-soft)' }}>
              {sub.checked
                ? c.pcsReceived(info.pcs.approved)
                : c.pcsWaiting(info.pcs.pending)}
              {info.pcs.rejected > 0 && c.pcsRejected(info.pcs.rejected)}
              {info.pcs.cancelled > 0 && c.pcsCancelled(info.pcs.cancelled)}
            </span>
          )}
          {headerAmount !== null && headerAmount > 0 && (
            <span className="pm-num text-xs font-semibold">
              {formatRupiah(headerAmount)}
            </span>
          )}
        </div>
        {searchField}
      </div>
      {cancelError && (
        <p className="px-1 text-xs" style={{ color: 'var(--app-danger)' }}>
          {cancelError}
        </p>
      )}
      <ReplacementPairs pairs={sub.replacementPairs ?? []} />
      <div className="app-card overflow-x-auto p-0">
        <table className="w-full text-[13px]">
          <thead style={{ background: 'var(--pm-tint)' }}>
            <tr>
              {MERGED_COLUMNS.map((key) => (
                <th
                  key={key}
                  aria-sort={
                    merged ? ariaSortOf(mergedSort.sort, key) : undefined
                  }
                  className={`whitespace-nowrap px-4 py-3 text-[11px] font-semibold uppercase tracking-wide ${RIGHT_ALIGNED.has(key) ? 'text-right' : 'text-left'}`}
                  style={{ color: 'var(--pm-gold)' }}
                >
                  {/* Sebelum dicek, baris digabung/berpasangan dan bisa diisi, jadi urutannya dikunci. */}
                  <SortHeader
                    label={columnLabels[key]}
                    sortKey={merged ? key : undefined}
                    sort={mergedSort.sort}
                    onSort={(k) => {
                      mergedSort.toggle(k)
                      mergedPager.resetPage()
                    }}
                    align={RIGHT_ALIGNED.has(key) ? 'right' : 'left'}
                    title={key === 'stock' ? c.stockTitle : undefined}
                  />
                </th>
              ))}
              {showAction && (
                <th
                  className="whitespace-nowrap px-4 py-3 text-right text-[11px] font-semibold uppercase tracking-wide"
                  style={{ color: 'var(--pm-gold)' }}
                >
                  {c.colAction}
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {pagedMerged.map((m) => {
              const chip = mergedChip[m.status]
              return (
                <tr
                  key={m.key}
                  className="border-t"
                  style={{ borderColor: 'var(--app-border)' }}
                >
                  <td className="px-4 py-3 font-bold">{m.productName}</td>
                  <td className="whitespace-nowrap px-4 py-3">
                    {m.variation ?? '-'}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    {m.size ?? '-'}
                  </td>
                  <td className="pm-num px-4 py-3 text-right font-semibold">
                    {m.total === null ? '-' : formatRupiah(m.total)}
                  </td>
                  {priceTypeCell(m.priceParts)}
                  <td className="pm-num px-4 py-3 text-right">
                    {m.stock ?? '-'}
                  </td>
                  <td className="pm-num px-4 py-3 text-right">{m.requested}</td>
                  <td className="pm-num px-4 py-3 text-right">{m.approved}</td>
                  <td className="px-4 py-3">
                    <PartnerRowChip
                      label={chip.label}
                      tone={chip.tone}
                      variant="dot"
                    />
                  </td>
                  {showAction && (
                    <td className="px-4 py-3 text-right">
                      {cancelButton(
                        m.productName,
                        allRows(sub)
                          .filter((r) =>
                            m.cancelTargets.some((target) => target.id === r.id),
                          )
                          .reduce((n, r) => n + r.qty, 0),
                        m.cancelTargets,
                      )}
                    </td>
                  )}
                </tr>
              )
            })}
            {pagedRows.map((entry) => {
              if (entry.kind === 'group') {
                const first = entry.rows[0]
                const total = entry.rows.reduce((n, r) => n + r.qty, 0)
                const dapatTotal = entry.rows.reduce(
                  (n, r) => n + dapatOf(r),
                  0,
                )
                // Stok varian yang sama sudah dipakai baris lain di submit ini.
                const usedElsewhere = rows
                  .filter(
                    (r) =>
                      r.status === 'pengajuan' &&
                      r.partnerVariantId === first.partnerVariantId &&
                      !entry.rows.includes(r),
                  )
                  .reduce((n, r) => n + dapatOf(r), 0)
                const maxDapat =
                  first.stock === null
                    ? total
                    : Math.min(total, Math.max(0, first.stock - usedElsewhere))
                const over = entry.rows.some((r) => overRows.has(r.id))
                const short = total - dapatTotal
                const chip = over
                  ? { label: c.overStock, tone: 'danger' as const }
                  : short <= 0
                    ? { label: c.enough, tone: 'success' as const }
                    : { label: c.short(short), tone: 'danger' as const }
                const stockShort = first.stock !== null && first.stock < total
                return (
                  <tr
                    key={entry.key}
                    className="border-t"
                    style={{ borderColor: 'var(--app-border)' }}
                  >
                    <td className="px-4 py-3 font-bold">{first.productName}</td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {first.variation ?? '-'}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {first.size ?? '-'}
                    </td>
                    {priceCells(entry.rows, dapatTotal)}
                    <td
                      className="pm-num px-4 py-3 text-right"
                      style={
                        stockShort
                          ? { color: 'var(--app-danger)', fontWeight: 700 }
                          : undefined
                      }
                      title={stockShort ? c.stockShortTitle : undefined}
                    >
                      {first.stock ?? '-'}
                    </td>
                    <td className="pm-num px-4 py-3 text-right">{total}</td>
                    <td className="px-4 py-3 text-right">
                      <input
                        type="number"
                        min={0}
                        max={maxDapat}
                        value={dapatTotal}
                        onChange={(e) => {
                          const value = Math.min(
                            maxDapat,
                            Math.max(
                              0,
                              Math.floor(Number(e.target.value)) || 0,
                            ),
                          )
                          onSetDapat(splitApproved(entry.rows, value))
                        }}
                        className="w-16 rounded border px-2 py-1 text-right"
                        aria-label={c.receivedFor(first.productName)}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <PartnerRowChip
                        label={chip.label}
                        tone={chip.tone}
                        variant={chip.tone === 'danger' ? 'pill' : 'dot'}
                      />
                    </td>
                    {showAction && <td className="px-4 py-3" />}
                  </tr>
                )
              }
              const row = entry.row
              const isPendingRow = row.status === 'pengajuan'
              const dapat = dapatOf(row)
              const short = isPendingRow ? row.qty - dapat : 0
              const maxDapat =
                row.stock === null ? row.qty : Math.min(row.qty, row.stock)
              const chip =
                row.status === 'pengajuan'
                  ? overRows.has(row.id)
                    ? { label: c.overStock, tone: 'danger' as const }
                    : short <= 0
                      ? { label: c.enough, tone: 'success' as const }
                      : { label: c.short(short), tone: 'danger' as const }
                  : row.status === 'disetujui'
                    ? { label: c.rowApproved, tone: 'success' as const }
                    : row.status === 'disanggah'
                      ? { label: c.rowRejected, tone: 'danger' as const }
                      : row.status === 'dibatalkan'
                        ? { label: c.rowCancelled, tone: 'neutral' as const }
                        : { label: c.rowNotSubmitted, tone: 'neutral' as const }
              return (
                <tr
                  key={row.id}
                  className="border-t"
                  style={{
                    borderColor: 'var(--app-border)',
                    color:
                      row.status === 'disanggah' || row.status === 'dibatalkan'
                        ? 'var(--app-text-soft)'
                        : undefined,
                  }}
                >
                  <td
                    className="px-4 py-3 font-bold"
                    style={
                      row.replaces
                        ? { boxShadow: 'inset 3px 0 0 var(--app-accent)' }
                        : undefined
                    }
                  >
                    {row.productName}
                    {row.replaces && (
                      <span
                        className="mt-0.5 block text-[11px] font-medium"
                        style={{ color: 'var(--app-accent-strong)' }}
                      >
                        {c.replacementFor(displayItemName(row.replaces))}
                      </span>
                    )}
                    {replacedBy.get(row.id) && (
                      <span
                        className="mt-0.5 block text-[11px] font-normal"
                        style={{ color: 'var(--app-text-soft)' }}
                      >
                        {c.replacedWith(replacedBy.get(row.id) ?? '')}
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    {row.variation ?? '-'}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    {row.size ?? '-'}
                  </td>
                  {priceCells(
                    [row],
                    isPendingRow
                      ? dapat
                      : row.status === 'disetujui'
                        ? row.qty
                        : 0,
                  )}
                  <td
                    className="pm-num px-4 py-3 text-right"
                    style={
                      isPendingRow && row.stock !== null && row.stock < row.qty
                        ? { color: 'var(--app-danger)', fontWeight: 700 }
                        : undefined
                    }
                    title={
                      isPendingRow && row.stock !== null && row.stock < row.qty
                        ? c.stockShortTitle
                        : undefined
                    }
                  >
                    {row.stock ?? '-'}
                  </td>
                  <td className="pm-num px-4 py-3 text-right">{row.qty}</td>
                  <td className="px-4 py-3 text-right">
                    {isPendingRow ? (
                      <input
                        type="number"
                        min={0}
                        max={maxDapat}
                        value={dapat}
                        onChange={(e) =>
                          onChangeDapat(row, maxDapat, Number(e.target.value))
                        }
                        className="w-16 rounded border px-2 py-1 text-right"
                        aria-label={c.receivedFor(row.productName)}
                      />
                    ) : (
                      <span className="pm-num">
                        {row.status === 'disetujui' ? row.qty : 0}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <PartnerRowChip
                      label={chip.label}
                      tone={chip.tone}
                      variant={
                        isPendingRow && chip.tone === 'danger' ? 'pill' : 'dot'
                      }
                    />
                  </td>
                  {showAction && (
                    <td className="px-4 py-3 text-right">
                      {row.status === 'disetujui' &&
                        cancelButton(row.productName, row.qty, [
                          { kind: row.kind, id: row.id },
                        ])}
                    </td>
                  )}
                </tr>
              )
            })}
            {pager.paged.length === 0 && (
              <tr>
                <td
                  colSpan={MERGED_COLUMNS.length + (showAction ? 1 : 0)}
                  className="px-4 py-6 text-center text-[13px]"
                  style={{ color: 'var(--app-text-soft)' }}
                >
                  {c.noMatch}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <Pagination {...pager.pager} className="justify-end" />
    </section>
  )
}

function usePairStatusChip() {
  const c = usePartnerT().check
  return {
    pengajuan: { label: c.pairWaiting, tone: 'warn' },
    disetujui: { label: c.pairApproved, tone: 'success' },
    disanggah: { label: c.pairRejectedAgain, tone: 'danger' },
    dibatalkan: { label: c.pairCancelled, tone: 'neutral' },
  } as const
}

/**
 * Barang ditolak dan penggantinya. Kalau pengganti ditolak lagi dan diganti
 * lagi, rantainya ditampilkan di bawah barang yang pertama ditolak, tiap
 * pengganti menjorok satu tingkat.
 */
function ReplacementPairs({ pairs }: { pairs: Array<ReplacementPair> }) {
  // Terbuka dari awal kalau ada pengganti yang menunggu dicek, karena itu yang
  // perlu partner lihat. Selain itu tertutup supaya tabel barang tidak terdorong.
  const waiting = pairs.reduce(
    (n, p) => n + p.replacements.filter((r) => r.status === 'pengajuan').length,
    0,
  )
  const [open, setOpen] = useState(waiting > 0)
  const c = usePartnerT().check
  if (pairs.length === 0) return null
  const byRejected = new Map(pairs.map((p) => [p.rejected.id, p]))
  // Pasangan yang barang ditolaknya sendiri adalah pengganti ikut rantai induknya.
  const replacementIds = new Set(
    pairs.flatMap((p) => p.replacements.map((r) => r.id)),
  )
  const roots = pairs.filter((p) => !replacementIds.has(p.rejected.id))
  return (
    <div className="app-card p-4">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 text-left"
      >
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span
            className="text-[11px] font-bold uppercase tracking-wide"
            style={{ color: 'var(--pm-gold)' }}
          >
            {c.pairsTitle}
          </span>
          <span
            className="pm-num text-xs"
            style={{ color: 'var(--app-text-soft)' }}
          >
            {c.pairsCount(roots.length)}
          </span>
          {waiting > 0 && (
            <PartnerRowChip label={c.pairsWaiting(waiting)} tone="warn" />
          )}
        </span>
        <ChevronDown
          size={18}
          aria-hidden="true"
          className={`shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
          style={{ color: 'var(--app-text-soft)' }}
        />
      </button>
      {/* Isi tetap dirender supaya buka-tutupnya bisa beranimasi mulus (tinggi 0fr <-> 1fr). */}
      <div
        aria-hidden={!open}
        className="grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none"
        style={{
          gridTemplateRows: open ? '1fr' : '0fr',
          opacity: open ? 1 : 0,
        }}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="flex flex-col gap-3 pt-3">
            {roots.map((root) => (
              <div
                key={root.rejected.id}
                className="flex flex-col gap-1.5 border-t pt-3 text-[13px] first:border-t-0 first:pt-0"
                style={{ borderColor: 'var(--app-border)' }}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="text-[11px] font-semibold uppercase tracking-wide"
                    style={{ color: 'var(--app-danger)' }}
                  >
                    {c.rejected}
                  </span>
                  <span
                    className="font-semibold line-through decoration-1"
                    style={{ color: 'var(--app-text-soft)' }}
                  >
                    {displayItemName(root.rejected.label)}
                  </span>
                  <span
                    className="pm-num"
                    style={{ color: 'var(--app-text-soft)' }}
                  >
                    {root.rejected.qty} pcs
                  </span>
                </div>
                <ReplacementChain
                  pair={root}
                  byRejected={byRejected}
                  depth={1}
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

/** Pengganti dari satu barang ditolak, lalu rantai lanjutan kalau ditolak lagi. */
function ReplacementChain({
  pair,
  byRejected,
  depth,
}: {
  pair: ReplacementPair
  byRejected: Map<string, ReplacementPair>
  depth: number
}) {
  const indent = { marginLeft: depth * 16 }
  const c = usePartnerT().check
  const pairStatusChip = usePairStatusChip()
  return (
    <>
      {pair.replacements.map((r) => {
        const chip = r.status ? pairStatusChip[r.status] : null
        const next = byRejected.get(r.id)
        return (
          <div key={r.id} className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-2" style={indent}>
              <span
                aria-hidden="true"
                style={{ color: 'var(--app-text-mute)' }}
              >
                ↳
              </span>
              <span
                className="text-[11px] font-semibold uppercase tracking-wide"
                style={{ color: 'var(--app-text-soft)' }}
              >
                {c.replacement}
              </span>
              <span
                className={`font-semibold ${r.status === 'disanggah' ? 'line-through decoration-1' : ''}`}
              >
                {displayItemName(r.label)}
              </span>
              <span
                className="pm-num"
                style={{ color: 'var(--app-text-soft)' }}
              >
                {r.qty} pcs
              </span>
              {chip && (
                <PartnerRowChip
                  label={chip.label}
                  tone={chip.tone}
                  variant="dot"
                />
              )}
            </div>
            {next && (
              <ReplacementChain
                pair={next}
                byRejected={byRejected}
                depth={depth + 1}
              />
            )}
          </div>
        )
      })}
      {pair.state === 'tidak_diganti' && (
        <p
          className="text-xs"
          style={{ ...indent, color: 'var(--app-text-soft)' }}
        >
          {c.notReplaced}
        </p>
      )}
      {pair.state === 'perlu_keputusan' && pair.openQty > 0 && (
        <p
          className="text-xs"
          style={{ ...indent, color: 'var(--app-text-soft)' }}
        >
          {c.undecided(pair.openQty)}
        </p>
      )}
    </>
  )
}

type MergedSortKey =
  | 'productName'
  | 'variation'
  | 'size'
  | 'total'
  | 'priceType'
  | 'stock'
  | 'requested'
  | 'approved'
  | 'status'

const MERGED_COLUMNS: ReadonlyArray<MergedSortKey> = [
  'productName',
  'variation',
  'size',
  'total',
  'priceType',
  'stock',
  'requested',
  'approved',
  'status',
]

/** Kolom angka, rata kanan. */
const RIGHT_ALIGNED: ReadonlySet<MergedSortKey> = new Set([
  'total',
  'stock',
  'requested',
  'approved',
])

type CancelTarget = { kind: 'satuan' | 'komponen'; id: string }

function hasPending(sub: ReviewSubmission) {
  return allRows(sub).some((r) => r.status === 'pengajuan')
}

function allRows(sub: ReviewSubmission): Array<ReviewRow> {
  return [...sub.satuan, ...sub.paket.flatMap((b) => b.rows)]
}
