import { useState } from 'react'
import {
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import {
  ArrowLeft,
  CalendarDays,
  ChartColumn,
  ChevronDown,
  ChevronRight,
  Image as ImageIcon,
  MapPin,
  Package,
  Pencil,
  Phone,
} from 'lucide-react'
import SubmitStatusBadge from '../../../components/SubmitStatusBadge'
import InvoiceDetailModal from '../../../components/InvoiceDetailModal'
import { createInvoice } from '../../../lib/invoice-functions'
import { hasBankAccount } from '../../../lib/invoice-rules'
import type { PartnerSubmitRow } from '../../../lib/partner-submit-list'
import { computeInvoiceDiscount } from '../../../lib/invoice-discount'
import { getPartnerDiscountTiers } from '../../../lib/partner-discount-functions'
import PartnerRevenueCard from '../../../components/PartnerRevenueCard'
import {
  NoJastiperState,
  NoProductsAlert,
} from '../../../components/PartnerEventEmptyStates'
import PartnerProductVariantStock, {
  hasVariantOptions,
  stockSummary,
} from '../../../components/PartnerProductVariantStock'
import { fetchPartnerEventProductStock } from '../../../lib/partner-event-product-functions'
import UnderlineTabs from '../../../components/ui/UnderlineTabs'
import Pagination from '../../../components/ui/Pagination'
import { formatWibDateTime } from '../../../lib/event-slot'
import type { PartnerStatusFilter } from '../../../lib/event-slot'
import { getPartnerSubmitList } from '../../../lib/partner-submit-list'
import { getPartnerSlotQueue } from '../../../lib/partner-slot-functions'
import PartnerEventStatusBadge from '../../../components/PartnerEventStatusBadge'
import ConfirmModal from '../../../components/ui/ConfirmModal'
import { usePartnerI18n, usePartnerT } from '../../../components/PartnerI18n'
import Toast from '../../../components/ui/Toast'
import { buildWhatsAppLink, formatPhoneNumber } from '../../../lib/format'
import { getErrorMessage } from '../../../lib/error-message'
import { setOwnPartnerEventEnded } from '../../../lib/partner-event-functions'
import { getPartnerEventRevenue } from '../../../lib/partner-jastiper-detail'
import { partnerEventStatus } from '../../../lib/partner-event-rules'
import {
  formatRupiah,
  partnerProductPhotoUrl,
} from '../../../lib/partner-product-rules'
import {
  partnerEventParticipantsQuery,
  partnerEventProductsQuery,
  currentPartnerQuery,
  partnerEventQuery,
} from '../../../lib/queries'
import { todayIsoDateInAppTimeZone } from '../../../lib/timezone'
import PartnerTableToolbar from '../../../components/ui/PartnerTableToolbar'
import AutoStockCheckActions from '../../../components/AutoStockCheckActions'
import { useAutoStockCheck } from '../../../lib/use-auto-stock-check'
import { useClientPager } from '../../../lib/use-client-pager'
import SortHeader, { ariaSortOf } from '../../../components/ui/SortHeader'
import { sortRows } from '../../../lib/table-sort'
import { useTableSort } from '../../../lib/use-table-sort'

export const Route = createFileRoute('/partner/event/$id')({
  loader: ({ context, params }) =>
    Promise.all([
      context.queryClient.ensureQueryData(partnerEventQuery(params.id)),
      context.queryClient.ensureQueryData(
        partnerEventParticipantsQuery(params.id),
      ),
      context.queryClient.ensureQueryData(partnerEventProductsQuery(params.id)),
    ]),
  // Tautan dari menu Tagihan: ?tab=jastiper&filter=siap membuka tab "Siap ditagih".
  validateSearch: (
    search: Record<string, unknown>,
  ): { tab?: Tab; filter?: SubmitFilter } => ({
    tab: TABS.find((t) => t === search.tab),
    filter: SUBMIT_FILTERS.find((f) => f === search.filter),
  }),
  component: PartnerEventDetailPage,
})

type SubmitSortKey =
  | 'brandName'
  | 'submittedAt'
  | 'queueRank'
  | 'submitNo'
  | 'pcsTotal'
  | 'submitPrice'
type ParticipantSortKey = 'brandName' | 'joinedAt' | 'waNumber' | 'orderCount'

const TABS = ['info', 'produk', 'jastiper'] as const
type Tab = (typeof TABS)[number]

const PARTICIPANT_COLUMNS = 'min-w-[860px] grid-cols-[minmax(0,1fr)_150px_170px_90px_130px]'
/** Dengan kolom Urutan, Submit ke, Pcs, Harga submit, dan Status (event memakai slot). */
const PARTICIPANT_COLUMNS_SLOT =
  'min-w-[1080px] grid-cols-[minmax(0,1fr)_150px_80px_90px_90px_130px_190px]'
/** Sama, dengan kolom checkbox di depan (tab Siap ditagih). */
const PARTICIPANT_COLUMNS_SLOT_SELECT =
  'min-w-[1130px] grid-cols-[28px_minmax(0,1fr)_150px_80px_90px_90px_130px_190px]'

/**
 * Pcs satu submit: sebelum dicek, yang diminta jastiper; sesudah dicek, yang
 * disetujui partner. Pcs ditolak dan dibatalkan tidak dihitung. Submit yang
 * dibuka lagi karena pengganti: disetujui + pengganti yang menunggu dicek.
 */
function submitPcs(row: PartnerSubmitRow): number {
  return row.checked ? row.pcs.approved : row.pcs.approved + row.pcs.pending
}

/** Inisial dari nama brand, mis. "Mici Shop" → "MS". */
function initialsOf(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return '?'
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return (words[0][0] + words[1][0]).toUpperCase()
}

type SubmitFilter = 'semua' | 'menunggu' | 'siap' | 'ditagih' | 'review'

const SUBMIT_FILTERS: Array<SubmitFilter> = [
  'semua',
  'menunggu',
  'siap',
  'ditagih',
  'review',
]

/** Filter submit → filter status halaman Rekap Orderan. */
const SUBMIT_FILTER_REKAP: Record<SubmitFilter, PartnerStatusFilter> = {
  semua: 'semua',
  menunggu: 'pengajuan',
  siap: 'selesai',
  ditagih: 'selesai',
  review: 'selesai',
}

/** Bisa dipilih untuk ditagih: siap, atau menunggu keputusan (ditagih apa adanya). */
function isBillable(row: PartnerSubmitRow) {
  return (
    row.invoiceState === 'siap_ditagih' ||
    row.invoiceState === 'menunggu_keputusan'
  )
}

/** Submit terpilih milik satu jastiper: satu kelompok = satu tagihan. */
type BrandGroup = {
  brandId: string
  brandName: string
  rows: Array<PartnerSubmitRow>
  pcs: number
  amount: number
  /** Ada submit yang masih menunggu keputusan jastiper. */
  awaiting: boolean
}

/** Kelompokkan submit per jastiper, urut sesuai kemunculan pertama. */
function groupByBrand(rows: Array<PartnerSubmitRow>): Array<BrandGroup> {
  const groups = new Map<string, BrandGroup>()
  for (const r of rows) {
    const g = groups.get(r.brandId) ?? {
      brandId: r.brandId,
      brandName: r.brandName,
      rows: [],
      pcs: 0,
      amount: 0,
      awaiting: false,
    }
    g.rows.push(r)
    g.pcs += r.pcs.approved
    g.amount += r.approvedAmount
    g.awaiting ||= r.invoiceState === 'menunggu_keputusan'
    groups.set(r.brandId, g)
  }
  return [...groups.values()]
}

/** Penanda submit yang dibuka lagi karena ada barang pengganti: didahulukan di antrean cek. */
function ReplacementTag({ row }: { row: PartnerSubmitRow }) {
  const t = usePartnerT()
  if (!row.reopened) return null
  return (
    <span
      className="app-badge"
      title={t.eventDetail.replacementTitle}
      style={{ background: 'var(--app-accent-soft)', color: 'var(--app-accent-strong)' }}
    >
      {t.eventDetail.replacementTag}
    </span>
  )
}

/** Submit milik filter ini? "Semua" memuat semuanya, termasuk yang tanpa tagihan. */
function matchesFilter(row: PartnerSubmitRow, filter: SubmitFilter) {
  switch (filter) {
    case 'semua':
      return true
    case 'menunggu':
      return row.invoiceState === 'menunggu_dicek'
    case 'siap':
      // Berkas yang menunggu keputusan jastiper ikut tampil di sini supaya
      // partner bisa memilih "tagih apa adanya".
      return (
        row.invoiceState === 'siap_ditagih' ||
        row.invoiceState === 'menunggu_keputusan'
      )
    case 'ditagih':
      return row.invoiceState === 'sudah_ditagih'
    case 'review':
      return row.invoice?.status === 'menunggu_review'
  }
}

/** Badge status; kalau sudah ditagih, bisa diklik untuk membuka rincian tagihan. */
function RowStatus({
  row,
  onOpenInvoice,
}: {
  row: PartnerSubmitRow
  onOpenInvoice: (invoiceId: string) => void
}) {
  const t = usePartnerT()
  const badge = (
    <SubmitStatusBadge
      checked={row.checked}
      state={row.invoiceState}
      invoiceNumber={row.invoice?.number}
      invoiceStatus={row.invoice?.status}
    />
  )
  const invoice = row.invoice
  if (!invoice) return badge
  return (
    <button
      type="button"
      title={t.eventDetail.viewInvoice}
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        onOpenInvoice(invoice.id)
      }}
    >
      {badge}
    </button>
  )
}

function SubmitFilterChips({
  counts,
  active,
  onChange,
  checking,
}: {
  counts: Record<SubmitFilter, number>
  active: SubmitFilter
  onChange: (next: SubmitFilter) => void
  /** Cek stok otomatis sedang berjalan: tab "Menunggu dicek" diberi spinner. */
  checking: boolean
}) {
  const t = usePartnerT()
  const d = t.eventDetail
  const labels: Record<SubmitFilter, string> = {
    semua: d.filterAll,
    menunggu: d.filterWaiting,
    siap: d.filterReady,
    ditagih: d.filterBilled,
    review: d.filterReview,
  }
  return (
    <UnderlineTabs
      ariaLabel={d.filterLabel}
      items={SUBMIT_FILTERS.map((key) => ({
        key,
        label: labels[key],
        count: counts[key],
        // Yang menunggu dicek butuh tindakan partner, jadi badge-nya ditonjolkan.
        highlight: key === 'menunggu',
        busy: key === 'menunggu' && checking ? t.review.runningLabel : undefined,
      }))}
      value={active}
      onChange={onChange}
    />
  )
}

/** "N jastiper belum submit", bisa dibuka untuk melihat namanya. */
function NotSubmittedNote({
  list,
}: {
  list: Array<{ brandId: string; brandName: string }>
}) {
  const [open, setOpen] = useState(false)
  const t = usePartnerT()
  if (list.length === 0) return null
  return (
    <div className="text-xs" style={{ color: 'var(--app-text-soft)' }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="font-semibold underline"
      >
        {t.eventDetail.notSubmitted(list.length)}
      </button>
      {open && (
        <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
          {list.map((b) => (
            <li key={b.brandId}>{b.brandName}</li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Baris label–nilai kartu Info event (desktop dan HP). `children` = baris tambahan. */
function EventInfoList({
  items,
  children,
}: {
  items: Array<{ label: string; value: string }>
  children?: React.ReactNode
}) {
  return (
    <dl className="flex flex-col text-[13px]">
      {items.map((item) => (
        <div
          key={item.label}
          className="flex items-start justify-between gap-3 border-t py-2.5"
          style={{ borderColor: 'var(--app-border)' }}
        >
          <dt style={{ color: 'var(--app-text-soft)' }}>{item.label}</dt>
          <dd className="pm-num text-right font-bold">{item.value}</dd>
        </div>
      ))}
      {children}
    </dl>
  )
}

function PartnerEventDetailPage() {
  const { id } = Route.useParams()
  const { data: event } = useSuspenseQuery(partnerEventQuery(id))
  const { data: participants } = useSuspenseQuery(
    partnerEventParticipantsQuery(id),
  )
  const { data: products } = useSuspenseQuery(partnerEventProductsQuery(id))
  const queryClient = useQueryClient()
  const { t, formatDate, formatDateRange, intlLocale } =
    usePartnerI18n()
  const d = t.eventDetail
  const { data: revenue } = useQuery({
    queryKey: ['partner-event-revenue', id, participants.length],
    queryFn: () => getPartnerEventRevenue({ data: { calendarEventId: id } }),
    // Hampir realtime: server serverless tidak mendukung koneksi persisten.
    refetchInterval: 15_000,
  })
  const search = Route.useSearch()
  const [tab, setTab] = useState<Tab>(search.tab ?? 'jastiper')
  // Varian dan stok per produk, dimuat saat tab Produk dibuka.
  const { data: productStock } = useQuery({
    queryKey: ['partner-event-product-stock', id],
    queryFn: () => fetchPartnerEventProductStock({ data: { id } }),
    enabled: tab === 'produk',
  })
  const variantsByProduct = new Map(
    (productStock ?? []).map((p) => [p.productId, p.variants]),
  )
  const [confirmEnd, setConfirmEnd] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [participantSearch, setParticipantSearch] = useState('')
  const [submitFilter, setSubmitFilter] = useState<SubmitFilter>(search.filter ?? 'semua')
  const { data: queue = [] } = useQuery({
    queryKey: ['partner-slot-queue', id],
    queryFn: () => getPartnerSlotQueue({ data: { calendarEventId: id } }),
    refetchInterval: 15_000,
  })
  // Status dan urutan hanya ada untuk event yang memakai slot.
  const slotEnabled = queue.some((q) => q.status !== null)
  const { data: submitList } = useQuery({
    queryKey: ['partner-submit-list', id],
    queryFn: () => getPartnerSubmitList({ data: { calendarEventId: id } }),
    refetchInterval: 15_000,
  })
  const submitRows = submitList?.rows ?? []
  const notSubmitted = submitList?.notSubmitted ?? []
  const submitCounts: Record<SubmitFilter, number> = {
    semua: submitRows.length,
    menunggu: submitRows.filter((r) => matchesFilter(r, 'menunggu')).length,
    siap: submitRows.filter((r) => matchesFilter(r, 'siap')).length,
    ditagih: submitRows.filter((r) => matchesFilter(r, 'ditagih')).length,
    review: submitRows.filter((r) => matchesFilter(r, 'review')).length,
  }
  // Ringkasan pcs untuk kartu pendapatan, dihitung dari baris yang sama dengan
  // tab "Siap ditagih" dan "Menunggu" supaya angkanya selalu cocok.
  const waitingPcs = submitRows
    .filter((r) => matchesFilter(r, 'menunggu'))
    .reduce((n, r) => n + r.pcs.pending, 0)
  const searchKey = participantSearch.trim().toLowerCase()
  const filteredSubmits = submitRows.filter(
    (r) =>
      r.brandName.toLowerCase().includes(searchKey) &&
      matchesFilter(r, submitFilter),
  )
  const submitSort = useTableSort<SubmitSortKey>()
  const submitPager = useClientPager(
    sortRows(filteredSubmits, submitSort.sort, {
      brandName: (r) => r.brandName,
      submittedAt: (r) => r.submittedAt,
      queueRank: (r) => r.queueRank,
      submitNo: (r) => r.submitNo,
      pcsTotal: (r) => submitPcs(r),
      // Tampilan "–" untuk berkas belum dicek, jadi dianggap kosong.
      submitPrice: (r) => r.submitPrice?.amount ?? null,
    }),
  )
  // Event tanpa slot tetap satu baris per jastiper.
  const filteredParticipants = participants.filter((p) =>
    (p.brandName || d.noName).toLowerCase().includes(searchKey),
  )
  const participantSort = useTableSort<ParticipantSortKey>()
  const participantPager = useClientPager(
    sortRows(filteredParticipants, participantSort.sort, {
      brandName: (p) => p.brandName || d.noName,
      joinedAt: (p) => p.joinedAt,
      waNumber: (p) => p.waNumber,
      orderCount: (p) => p.orderCount,
    }),
  )
  // Submit yang dicentang di tab Siap ditagih. Satu tagihan = satu jastiper,
  // jadi pilihan dari beberapa jastiper dikirim sebagai beberapa tagihan.
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [openInvoiceId, setOpenInvoiceId] = useState<string | null>(null)
  const [confirmSend, setConfirmSend] = useState(false)
  // Progres kirim (tagihan ke berapa dari berapa). Null = tidak sedang mengirim.
  const [sendProgress, setSendProgress] = useState<{
    done: number
    total: number
  } | null>(null)
  const { data: me } = useQuery(currentPartnerQuery)
  // Tanpa rekening, jastiper tidak tahu ke mana harus bayar: tagihan belum bisa dikirim.
  const bankMissing = me ? !hasBankAccount(me) : false
  const selectMode = slotEnabled && submitFilter === 'siap'
  const selectedRows = submitRows.filter(
    (r) => selected.has(r.submissionId) && isBillable(r),
  )
  const selectedGroups = groupByBrand(selectedRows)
  const multiBrand = selectedGroups.length > 1
  // Kirim ke banyak jastiper sekaligus melewati jastiper yang submitnya masih
  // menunggu keputusan. Satu jastiper saja: submit itu ditagih apa adanya,
  // dengan peringatan di modal.
  const skippedGroups = multiBrand ? selectedGroups.filter((g) => g.awaiting) : []
  const sendGroups = multiBrand
    ? selectedGroups.filter((g) => !g.awaiting)
    : selectedGroups
  const singleWaive = !multiBrand && (selectedGroups.at(0)?.awaiting ?? false)
  // Jenjang diskon event, untuk pratinjau di modal kirim. Server menghitung
  // ulang dengan jenjang terbaru saat tagihan dibuat.
  const { data: discountTiers = [] } = useQuery({
    queryKey: ['partner-discount-tiers', id],
    queryFn: () => getPartnerDiscountTiers({ data: { calendarEventId: id } }),
    enabled: selectMode,
  })
  // "Tanpa diskon" berlaku untuk tagihan yang dikirim dari modal ini.
  const [noDiscount, setNoDiscount] = useState(false)
  // Harga submit sudah dikunci, jadi subtotal tagihan = jumlah harga submit.
  // Diskon dihitung per tagihan (per jastiper), bukan dari total semua.
  const sendDiscounts = new Map(
    sendGroups.map((g) => [
      g.brandId,
      computeInvoiceDiscount(g.amount, discountTiers, { disabled: noDiscount }),
    ]),
  )
  const hasDiscountTiers = discountTiers.length > 0
  const sendTotals = {
    submits: sendGroups.reduce((n, g) => n + g.rows.length, 0),
    pcs: sendGroups.reduce((n, g) => n + g.pcs, 0),
    subtotal: sendGroups.reduce((n, g) => n + g.amount, 0),
    discount: [...sendDiscounts.values()].reduce((n, x) => n + x.discount, 0),
    amount: [...sendDiscounts.values()].reduce((n, x) => n + x.total, 0),
  }
  const toggleSelected = (submissionId: string) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(submissionId)) next.delete(submissionId)
      else next.add(submissionId)
      return next
    })
  // Submit dari jastiper yang sudah dipilih tapi belum ikut dicentang.
  const selectedBrandIds = new Set(selectedRows.map((r) => r.brandId))
  const moreOfSelectedBrands = submitRows.filter(
    (r) =>
      selectedBrandIds.has(r.brandId) &&
      isBillable(r) &&
      !selected.has(r.submissionId),
  )
  const selectAllOfSelectedBrands = () =>
    setSelected(
      (prev) =>
        new Set([...prev, ...moreOfSelectedBrands.map((r) => r.submissionId)]),
    )
  // Centang semua: semua submit yang bisa ditagih di daftar (ikut pencarian).
  const billableVisible = filteredSubmits.filter(isBillable)
  const allVisibleSelected =
    billableVisible.length > 0 &&
    billableVisible.every((r) => selected.has(r.submissionId))
  const someVisibleSelected = billableVisible.some((r) =>
    selected.has(r.submissionId),
  )
  const toggleAllVisible = () =>
    setSelected((prev) => {
      const next = new Set(prev)
      for (const r of billableVisible) {
        if (allVisibleSelected) next.delete(r.submissionId)
        else next.add(r.submissionId)
      }
      return next
    })
  const selectAllCheckbox = (className: string) => (
    <input
      type="checkbox"
      className={className}
      checked={allVisibleSelected}
      ref={(el) => {
        if (el) el.indeterminate = someVisibleSelected && !allVisibleSelected
      }}
      disabled={billableVisible.length === 0}
      onChange={toggleAllVisible}
      aria-label={d.selectAllVisible}
    />
  )
  // Tagihan dibuat satu per satu per jastiper: tiap permintaan kecil, dan
  // yang gagal tidak membatalkan yang sudah terkirim.
  async function handleSendInvoice() {
    const groups = sendGroups
    const sentIds = new Set<string>()
    const failures: Array<string> = []
    setSendProgress({ done: 0, total: groups.length })
    try {
      for (const [i, g] of groups.entries()) {
        try {
          await createInvoice({
            data: {
              calendarEventId: id,
              submissionIds: g.rows.map((r) => r.submissionId),
              waiveBlocking: singleWaive,
              noDiscount,
            },
          })
          for (const r of g.rows) sentIds.add(r.submissionId)
        } catch (err) {
          const message = getErrorMessage(err, d.invoiceSendFailed)
          failures.push(groups.length === 1 ? message : `${g.brandName} (${message})`)
        }
        setSendProgress({ done: i + 1, total: groups.length })
      }
      await refreshInvoiceData()
    } finally {
      // Yang gagal dan yang dilewati tetap dicentang supaya bisa dicoba lagi.
      setSelected((prev) => new Set([...prev].filter((sid) => !sentIds.has(sid))))
      const sent = groups.length - failures.length
      setNotice(
        failures.length === 0
          ? sent === 1
            ? d.invoiceSent
            : d.invoicesSent(sent)
          : groups.length === 1
            ? failures[0]
            : d.invoicesPartial(sent, failures.join('; ')),
      )
      setSendProgress(null)
      setConfirmSend(false)
      setNoDiscount(false)
    }
  }
  function refreshInvoiceData() {
    return Promise.all([
      queryClient.invalidateQueries({ queryKey: ['partner-submit-list', id] }),
      queryClient.invalidateQueries({ queryKey: ['partner-event-revenue', id] }),
      queryClient.invalidateQueries({ queryKey: ['partner-jastiper-detail', id] }),
      queryClient.invalidateQueries({ queryKey: ['partner-invoices'] }),
    ])
  }
  const rekapStatus: PartnerStatusFilter = slotEnabled
    ? SUBMIT_FILTER_REKAP[submitFilter]
    : 'semua'
  const [productSearch, setProductSearch] = useState('')
  // Kartu produk yang sedang dibuka (menampilkan daftar varian).
  const [openProducts, setOpenProducts] = useState<Set<string>>(new Set())
  const filteredProducts = products.filter((product) =>
    product.name.toLowerCase().includes(productSearch.trim().toLowerCase()),
  )
  const productPager = useClientPager(filteredProducts)

  const status = partnerEventStatus(event, todayIsoDateInAppTimeZone())
  const showNoProducts = products.length === 0 && !event.isEnded
  const totalOrders = participants.reduce((sum, p) => sum + p.orderCount, 0)
  // Baris info yang sama di desktop (sidebar) dan HP (tab Info).
  const activityInfo = [
    { label: d.infoJastiper, value: d.infoJoined(participants.length) },
    {
      label: d.infoOrders,
      value: slotEnabled
        ? d.infoPcsIn(revenue?.approvedPcs ?? 0)
        : d.infoOrdersIn(totalOrders),
    },
  ]

  async function handleSetEnded(ended: boolean) {
    setBusy(true)
    try {
      await setOwnPartnerEventEnded({ data: { id, ended } })
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['partner-events'] }),
        queryClient.invalidateQueries({ queryKey: ['partner-event', id] }),
        queryClient.invalidateQueries({ queryKey: ['calendar-events'] }),
      ])
      setConfirmEnd(false)
    } catch (err) {
      setNotice(getErrorMessage(err, d.statusChangeFailed))
      setConfirmEnd(false)
    } finally {
      setBusy(false)
    }
  }

  // Tombol tagih selalu tampil di tab Siap ditagih. Desktop: di toolbar tabel
  // (kanan kolom cari). HP: bar melayang di bawah layar. Jumlah dan total
  // ditampilkan di modal konfirmasi.
  // Cek stok otomatis dipasang di level halaman supaya tetap jalan saat pindah tab.
  const autoCheck = useAutoStockCheck(id)
  const stockActions = slotEnabled && submitFilter === 'menunggu' && (
    <AutoStockCheckActions check={autoCheck} />
  )
  const allSkipped = selectedRows.length > 0 && sendGroups.length === 0
  const invoiceActions = selectMode && (
    <div className="flex w-full shrink-0 gap-2 sm:w-auto">
      <button
        type="button"
        disabled={moreOfSelectedBrands.length === 0}
        onClick={selectAllOfSelectedBrands}
        className="app-btn-outline flex-1 whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
        style={{ minHeight: 40, fontSize: 13 }}
      >
        {d.selectAllOfJastiper}
      </button>
      {bankMissing ? (
        <Link
          to="/partner/profil"
          title={d.bankMissingTitle}
          className="app-btn-primary flex-1 whitespace-nowrap no-underline sm:flex-none"
          style={{ minHeight: 40, fontSize: 13 }}
        >
          {d.fillBankFirst}
        </Link>
      ) : (
        <button
          type="button"
          disabled={sendGroups.length === 0}
          title={allSkipped ? d.allAwaitingTitle : undefined}
          onClick={() => setConfirmSend(true)}
          className="app-btn-primary flex-1 whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
          style={{ minHeight: 40, fontSize: 13, minWidth: 96 }}
        >
          {d.bill}
        </button>
      )}
    </div>
  )
  const invoiceBar = selectMode && (
    <div className="pointer-events-none sticky bottom-4 z-20 mt-2 flex justify-center">
      <div
        role="region"
        aria-label={d.sendInvoice}
        className="pointer-events-auto flex w-full flex-col gap-2 rounded-2xl border p-2 shadow-lg"
        style={{ background: 'var(--app-card)', borderColor: 'var(--app-border)' }}
      >
        {invoiceActions}
      </div>
    </div>
  )

  return (
    <>
      <main className="flex flex-col gap-4 px-5 pt-4 lg:hidden">
        <header className="flex items-center gap-3">
          <Link
            to="/partner/event"
            aria-label={t.common.back}
            className="-ml-1 flex size-8 items-center justify-center"
            style={{ color: 'var(--app-text)' }}
          >
            <ArrowLeft size={22} />
          </Link>
          <h1 className="pm-display flex-1 text-[22px] leading-tight">
            {d.title}
          </h1>
          <PartnerEventStatusBadge status={status} />
        </header>

        <div className="flex flex-wrap gap-2">
          <Link
            to="/partner/event/rekap/$id"
            params={{ id }}
            search={{ status: rekapStatus }}
            className="app-btn-outline no-underline"
            style={{ minHeight: 40, fontSize: 13 }}
          >
            {d.orderRecap}
          </Link>
          <Link
            to="/partner/event/analisa/$id"
            params={{ id }}
            className="app-btn-outline inline-flex items-center gap-1.5 no-underline"
            style={{ minHeight: 40, fontSize: 13 }}
          >
            <ChartColumn size={15} />
            {d.eventAnalysis}
          </Link>
        </div>

        <div
          className="flex h-[112px] w-full items-center justify-center overflow-hidden rounded-2xl"
          style={{
            background: event.bannerSrc ? undefined : 'var(--pm-tint)',
            color: 'var(--pm-gold)',
          }}
        >
          {event.bannerSrc ? (
            <img
              src={event.bannerSrc}
              alt={event.name}
              className="h-full w-full object-cover"
            />
          ) : (
            <ImageIcon size={26} />
          )}
        </div>

        <div className="flex flex-col gap-2">
          <h2 className="pm-display text-base leading-snug">{event.name}</h2>
          <div
            className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs"
            style={{ color: 'var(--app-text-soft)' }}
          >
            <span
              className="rounded-full px-2.5 py-1 text-[11px] font-bold"
              style={{ background: 'var(--app-accent-soft)', color: 'var(--app-accent-strong)' }}
            >
              {event.isOnline ? d.online : d.offline}
            </span>
            <span className="flex items-center gap-1">
              <CalendarDays size={14} />
              {formatDateRange(event.eventDate, event.endDate)}
            </span>
            <span className="flex min-w-0 items-center gap-1">
              <MapPin size={14} />
              <span className="truncate">{event.location}</span>
            </span>
          </div>
        </div>

        {showNoProducts && <NoProductsAlert eventId={id} />}

        <UnderlineTabs
          ariaLabel={d.contentTabs}
          items={[
            { key: 'info', label: d.tabInfo },
            { key: 'produk', label: d.tabProducts, count: products.length },
            {
              key: 'jastiper',
              label: d.tabJastiper,
              count: participants.length,
              busy: autoCheck.busy ? t.review.runningLabel : undefined,
            },
          ]}
          value={tab}
          onChange={setTab}
        />

        {tab === 'info' && (
          <section className="flex flex-col gap-3">
            <PartnerRevenueCard
              slotEnabled={revenue?.slotEnabled ?? false}
              totalAmount={revenue?.totalAmount ?? 0}
              invoiced={revenue?.invoiced}
              waitingPcs={waitingPcs}
              waitingSubmitCount={submitCounts.menunggu}
            />
            <div className="app-card flex flex-col gap-3 p-5">
              <p
                className="text-[11px] font-bold uppercase tracking-wide"
                style={{ color: 'var(--pm-gold)' }}
              >
                {d.eventInfo}
              </p>
              <EventInfoList items={activityInfo} />
            </div>
            <div className="flex gap-2.5">
              <Link
                to="/partner/event/ubah/$id"
                params={{ id }}
                className="app-btn-outline flex-1 gap-1.5 no-underline"
              >
                <Pencil size={14} />
                {d.editEvent}
              </Link>
              {event.isEnded ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSetEnded(false)}
                  className="app-btn-outline flex-1 disabled:opacity-50"
                >
                  {d.reopen}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmEnd(true)}
                  className="app-btn-outline flex-1 disabled:opacity-50"
                  style={{ color: 'var(--app-danger)' }}
                >
                  {d.endEvent}
                </button>
              )}
            </div>
          </section>
        )}

        {tab === 'produk' && (
          <section className="flex flex-col gap-2.5">
            <Link
              to="/partner/event/produk/$id"
              params={{ id }}
              className="app-btn-outline gap-1.5 no-underline"
            >
              <Package size={14} />
              {d.manageProducts}
            </Link>
            <PartnerTableToolbar
              search={productSearch}
              onSearchChange={(value) => {
                setProductSearch(value)
                productPager.resetPage()
              }}
              placeholder={d.searchProduct}
            />
            {products.length === 0 ? (
              <p className="text-sm" style={{ color: 'var(--app-text-soft)' }}>
                {d.noProducts}
              </p>
            ) : (
              productPager.paged.map((product) => {
                const photoUrl = partnerProductPhotoUrl(
                  product.id,
                  product.photoUpdatedAt,
                )
                const variants = variantsByProduct.get(product.id) ?? []
                const stock = stockSummary(variants)
                const expandable = hasVariantOptions(variants)
                const open = expandable && openProducts.has(product.id)
                const toggle = () =>
                  setOpenProducts((prev) => {
                    const next = new Set(prev)
                    if (next.has(product.id)) next.delete(product.id)
                    else next.add(product.id)
                    return next
                  })
                return (
                  <div
                    key={product.id}
                    className="app-card flex flex-col p-3"
                  >
                    <button
                      type="button"
                      onClick={expandable ? toggle : undefined}
                      disabled={!expandable}
                      aria-expanded={expandable ? open : undefined}
                      className="flex w-full items-center gap-3 text-left disabled:cursor-default"
                    >
                      <div
                        className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-xl"
                        style={{
                          background: 'var(--pm-tint)',
                          color: 'var(--app-text-mute)',
                        }}
                      >
                        {photoUrl ? (
                          <img
                            src={photoUrl}
                            alt=""
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <Package size={20} />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold">
                          {product.name}
                        </p>
                        <p
                          className="pm-num text-sm"
                          style={{ color: 'var(--app-accent)' }}
                        >
                          {formatRupiah(product.price)}
                        </p>
                        {expandable && (
                          <p className="text-[11px]" style={{ color: 'var(--app-text-soft)' }}>
                            {d.variantCount(variants.length)}
                          </p>
                        )}
                      </div>
                      {productStock && (
                        <div className="shrink-0 text-right">
                          <p className="pm-num text-sm font-bold">
                            {variants.length === 0 ? '–' : stock.total}
                          </p>
                          <p className="text-[11px]" style={{ color: 'var(--app-text-soft)' }}>
                            {variants.length === 0 ? d.inactive : d.stock}
                          </p>
                          {stock.habis > 0 && (
                            <p className="text-[11px] font-semibold" style={{ color: 'var(--app-danger)' }}>
                              {d.soldOutCount(stock.habis)}
                            </p>
                          )}
                        </div>
                      )}
                      {expandable && (
                        <ChevronDown
                          size={18}
                          aria-hidden="true"
                          className={`shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
                          style={{ color: 'var(--app-text-soft)' }}
                        />
                      )}
                    </button>
                    {/* Isi tetap dirender supaya buka-tutupnya beranimasi mulus (tinggi 0fr <-> 1fr). */}
                    {expandable && (
                      <div
                        aria-hidden={!open}
                        inert={!open}
                        className="grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none"
                        style={{
                          gridTemplateRows: open ? '1fr' : '0fr',
                          opacity: open ? 1 : 0,
                        }}
                      >
                        <div className="min-h-0 overflow-hidden">
                          <div className="pt-2.5">
                            <PartnerProductVariantStock variants={variants} />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })
            )}
            <Pagination {...productPager.pager} className="justify-center" />
          </section>
        )}

        {tab === 'jastiper' && (
          <section className="flex flex-col gap-2.5">
            {participants.length === 0 ? (
              <NoJastiperState eventId={id} hasProducts={products.length > 0} />
            ) : (
              <>
                {slotEnabled && (
                  <SubmitFilterChips
                    counts={submitCounts}
                    active={submitFilter}
                    checking={autoCheck.busy}
                    onChange={(next) => {
                      setSubmitFilter(next)
                      setSelected(new Set())
                      submitPager.resetPage()
                    }}
                  />
                )}
                <PartnerTableToolbar
                  search={participantSearch}
                  onSearchChange={(value) => {
                    setParticipantSearch(value)
                    participantPager.resetPage()
                    submitPager.resetPage()
                  }}
                  placeholder={d.searchJastiper}
                  actions={stockActions}
                />
                {selectMode && billableVisible.length > 0 && (
                  <label className="flex items-center gap-3 px-3 text-sm font-semibold">
                    {selectAllCheckbox('size-5 shrink-0')}
                    {d.selectAllVisible}
                  </label>
                )}
                {(slotEnabled ? submitPager : participantPager).paged.length === 0 && (
                  <p className="py-4 text-center text-sm" style={{ color: 'var(--app-text-soft)' }}>
                    {slotEnabled && submitRows.length === 0 && searchKey === ''
                      ? d.noneSubmitted
                      : d.noJastiperMatch}
                  </p>
                )}
                {slotEnabled
                  ? submitPager.paged.map((row) => (
                      <div
                        key={row.submissionId}
                        className="app-card flex items-center gap-3 p-3"
                      >
                        {selectMode && (
                          <input
                            type="checkbox"
                            className="size-5 shrink-0"
                            checked={selected.has(row.submissionId)}
                            onChange={() => toggleSelected(row.submissionId)}
                            aria-label={d.selectSubmission(row.submitNo, row.brandName)}
                          />
                        )}
                        <Link
                          to="/partner/event/jastiper/$id/$brandId"
                          params={{ id, brandId: row.brandId }}
                          search={{ submit: row.submitNo }}
                          className="flex min-w-0 flex-1 items-center gap-3 no-underline"
                          style={{ color: 'inherit' }}
                        >
                          <span
                            className="pm-display flex size-10 shrink-0 items-center justify-center rounded-full text-sm"
                            style={{ background: 'var(--app-accent-soft)', color: 'var(--app-accent-strong)' }}
                          >
                            {initialsOf(row.brandName)}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold">{row.brandName}</p>
                            <p className="truncate text-xs" style={{ color: 'var(--app-text-soft)' }}>
                              {d.submittedAt(formatWibDateTime(row.submittedAt, intlLocale))}
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-2">
                              <ReplacementTag row={row} />
                              <RowStatus row={row} onOpenInvoice={setOpenInvoiceId} />
                              {row.checked && row.pcs.rejected > 0 && (
                                <span
                                  className="app-badge"
                                  title={d.rejectedTitle}
                                  style={{ background: 'var(--app-danger-soft)', color: 'var(--app-danger)' }}
                                >
                                  {d.pcsRejected(row.pcs.rejected)}
                                </span>
                              )}
                            </div>
                            <p className="mt-1 text-xs" style={{ color: 'var(--app-text-soft)' }}>
                              {d.queueLine(row.queueRank, row.submitNo, row.pcs.total)}
                            </p>
                          </div>
                        </Link>
                      </div>
                    ))
                  : participantPager.paged.map((row) => {
                      const name = row.brandName || d.noName
                      return (
                        <div key={row.brandId} className="app-card flex items-center gap-3 p-3">
                          <Link
                            to="/partner/event/jastiper/$id/$brandId"
                            params={{ id, brandId: row.brandId }}
                            search={{ submit: undefined }}
                            className="flex min-w-0 flex-1 items-center gap-3 no-underline"
                            style={{ color: 'inherit' }}
                          >
                            <span
                              className="pm-display flex size-10 shrink-0 items-center justify-center rounded-full text-sm"
                              style={{ background: 'var(--app-accent-soft)', color: 'var(--app-accent-strong)' }}
                            >
                              {initialsOf(row.brandName ?? '')}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold">{name}</p>
                              <p className="truncate text-xs" style={{ color: 'var(--app-text-soft)' }}>
                                {d.joinedOn(formatDate(row.joinedAt))}
                                {row.waNumber ? ` · ${formatPhoneNumber(row.waNumber)}` : ''}
                              </p>
                            </div>
                          </Link>
                          {row.waNumber ? (
                            <a
                              href={`tel:${row.waNumber}`}
                              aria-label={d.call(name)}
                              className="flex size-9 shrink-0 items-center justify-center rounded-full no-underline"
                              style={{ background: 'var(--app-success-soft)', color: 'var(--app-success)' }}
                            >
                              <Phone size={16} />
                            </a>
                          ) : null}
                        </div>
                      )
                    })}
                <Pagination
                  {...(slotEnabled ? submitPager.pager : participantPager.pager)}
                  className="justify-center"
                />
                {slotEnabled && <NotSubmittedNote list={notSubmitted} />}
                {invoiceBar}
              </>
            )}
          </section>
        )}
      </main>

      <main className="pm-wide hidden flex-col gap-5 lg:flex">
        <header className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="pm-display truncate text-[26px] leading-tight">
              {event.name}
            </h1>
            <p className="mt-1 text-[13px]" style={{ color: 'var(--app-text-soft)' }}>
              <Link to="/partner/event" className="no-underline" style={{ color: 'inherit' }}>
                {t.event.title}
              </Link>{' '}
              / {event.name}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <PartnerEventStatusBadge status={status} />
            <button
              type="button"
              disabled={busy}
              onClick={() => (event.isEnded ? void handleSetEnded(false) : setConfirmEnd(true))}
              className="app-btn-outline disabled:opacity-50"
              style={{
                minHeight: 44,
                fontSize: 14,
                color: event.isEnded ? undefined : 'var(--app-danger)',
              }}
            >
              {event.isEnded ? d.reopen : d.endEvent}
            </button>
            <Link
              to="/partner/event/ubah/$id"
              params={{ id }}
              className="app-btn-outline no-underline"
              style={{ minHeight: 44, fontSize: 14 }}
            >
              {d.editEvent}
            </Link>
          </div>
        </header>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
          <aside className="flex flex-col gap-5 lg:order-last lg:sticky lg:top-6">
            <div className="grid grid-cols-2 gap-3">
              <Link
                to="/partner/event/rekap/$id"
                params={{ id }}
                search={{ status: rekapStatus }}
                className="app-btn-outline w-full no-underline"
                style={{ minHeight: 44, fontSize: 14, padding: '0 12px' }}
              >
                {d.orderRecap}
              </Link>
              <Link
                to="/partner/event/analisa/$id"
                params={{ id }}
                className="app-btn-outline inline-flex w-full items-center justify-center gap-1.5 no-underline"
                style={{ minHeight: 44, fontSize: 14, padding: '0 12px' }}
              >
                <ChartColumn size={16} />
                {d.eventAnalysis}
              </Link>
            </div>

            <PartnerRevenueCard
              slotEnabled={revenue?.slotEnabled ?? false}
              totalAmount={revenue?.totalAmount ?? 0}
              invoiced={revenue?.invoiced}
              waitingPcs={waitingPcs}
              waitingSubmitCount={submitCounts.menunggu}
            />

            <section className="app-card flex flex-col gap-4 p-5">
              <p className="text-[11px] font-bold uppercase tracking-wide" style={{ color: 'var(--pm-gold)' }}>{d.eventInfo}</p>
              {event.bannerSrc && (
                <img
                  src={event.bannerSrc}
                  alt={event.name}
                  className="h-[112px] w-full rounded-2xl object-cover"
                />
              )}
              <EventInfoList
                items={[
                  { label: d.infoType, value: event.isOnline ? d.online : d.offline },
                  { label: d.infoDate, value: formatDateRange(event.eventDate, event.endDate) },
                  { label: d.infoLocation, value: event.location },
                  ...activityInfo,
                ]}
              >
                <div className="flex items-center justify-between gap-3 border-t py-2.5" style={{ borderColor: 'var(--app-border)' }}>
                  <dt style={{ color: 'var(--app-text-soft)' }}>{d.infoProducts}</dt>
                  <dd>
                    <Link
                      to="/partner/event/produk/$id"
                      params={{ id }}
                      aria-label={`${d.manageProducts}: ${d.infoProductCount(products.length)}`}
                      className="pm-num inline-flex items-center gap-0.5 font-bold no-underline"
                      style={{ color: 'var(--app-accent)' }}
                    >
                      {d.infoProductCount(products.length)}
                      <ChevronRight size={16} />
                    </Link>
                  </dd>
                </div>
              </EventInfoList>
            </section>
          </aside>

          <div className="flex min-w-0 flex-col gap-4">
            {showNoProducts && <NoProductsAlert eventId={id} />}
            {participants.length === 0 ? (
              <NoJastiperState eventId={id} hasProducts={products.length > 0} />
            ) : (
              <>
                {slotEnabled && (
                  <SubmitFilterChips
                    counts={submitCounts}
                    active={submitFilter}
                    checking={autoCheck.busy}
                    onChange={(next) => {
                      setSubmitFilter(next)
                      setSelected(new Set())
                      submitPager.resetPage()
                    }}
                  />
                )}
                <PartnerTableToolbar
                  search={participantSearch}
                  onSearchChange={(value) => {
                    setParticipantSearch(value)
                    participantPager.resetPage()
                    submitPager.resetPage()
                  }}
                  placeholder={d.searchJastiper}
                  actions={invoiceActions || stockActions}
                />
                <div className="app-card overflow-x-auto">
                  <div
                    className={`grid ${slotEnabled ? (selectMode ? PARTICIPANT_COLUMNS_SLOT_SELECT : PARTICIPANT_COLUMNS_SLOT) : PARTICIPANT_COLUMNS} items-center gap-4 px-5 py-3.5 text-[11px] font-bold uppercase tracking-wide`}
                    style={{ background: 'var(--pm-tint)', color: 'var(--pm-gold)' }}
                  >
                    {selectMode && selectAllCheckbox('size-4')}
                    {slotEnabled ? (
                      <>
                        {(
                          [
                            [d.colJastiper, 'brandName'],
                            [d.colSubmittedAt, 'submittedAt'],
                            [d.colQueue, 'queueRank'],
                            [d.colSubmitNo, 'submitNo'],
                            [d.colPcs, 'pcsTotal'],
                            [d.colSubmitPrice, 'submitPrice'],
                          ] as const
                        ).map(([label, key]) => (
                          <div key={key} role="columnheader" aria-sort={ariaSortOf(submitSort.sort, key)}>
                            <SortHeader
                              label={label}
                              sortKey={key}
                              sort={submitSort.sort}
                              onSort={(k) => {
                                submitSort.toggle(k)
                                submitPager.resetPage()
                              }}
                            />
                          </div>
                        ))}
                        <span>{d.colStatus}</span>
                      </>
                    ) : (
                      <>
                        {(
                          [
                            [d.colJastiper, 'brandName'],
                            [d.colJoinedAt, 'joinedAt'],
                            [d.colWhatsapp, 'waNumber'],
                            [d.colOrders, 'orderCount'],
                          ] as const
                        ).map(([label, key]) => (
                          <div key={key} role="columnheader" aria-sort={ariaSortOf(participantSort.sort, key)}>
                            <SortHeader
                              label={label}
                              sortKey={key}
                              sort={participantSort.sort}
                              onSort={(k) => {
                                participantSort.toggle(k)
                                participantPager.resetPage()
                              }}
                            />
                          </div>
                        ))}
                        <span>{d.colAction}</span>
                      </>
                    )}
                  </div>
                  {(slotEnabled ? submitPager : participantPager).paged.length === 0 && (
                    <p className="border-t px-5 py-6 text-center text-sm" style={{ borderColor: 'var(--app-border)', color: 'var(--app-text-soft)' }}>
                      {slotEnabled && submitRows.length === 0 && searchKey === ''
                        ? d.noneSubmitted
                        : d.noJastiperMatch}
                    </p>
                  )}
                  {slotEnabled
                    ? submitPager.paged.map((row) => (
                        <div
                          key={row.submissionId}
                          className={`grid ${selectMode ? PARTICIPANT_COLUMNS_SLOT_SELECT : PARTICIPANT_COLUMNS_SLOT} items-center gap-4 border-t px-5 py-3`}
                          style={{ borderColor: 'var(--app-border)' }}
                        >
                          {selectMode && (
                            <input
                              type="checkbox"
                              className="size-4"
                              checked={selected.has(row.submissionId)}
                              onChange={() => toggleSelected(row.submissionId)}
                              aria-label={d.selectSubmission(row.submitNo, row.brandName)}
                            />
                          )}
                          <Link
                            to="/partner/event/jastiper/$id/$brandId"
                            params={{ id, brandId: row.brandId }}
                            search={{ submit: row.submitNo }}
                            className="flex min-w-0 items-center gap-3.5 no-underline"
                            style={{ color: 'inherit' }}
                          >
                            <span
                              className="pm-display flex size-11 shrink-0 items-center justify-center rounded-full text-sm"
                              style={{ background: 'var(--app-accent-soft)', color: 'var(--app-accent-strong)' }}
                            >
                              {initialsOf(row.brandName)}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-bold">{row.brandName}</p>
                              <ReplacementTag row={row} />
                            </div>
                          </Link>
                          <span className="text-[13px]" style={{ color: 'var(--app-text-soft)' }}>
                            {formatWibDateTime(row.submittedAt, intlLocale)}
                          </span>
                          <span className="pm-num text-sm font-bold">#{row.queueRank}</span>
                          <span className="pm-num text-sm font-bold">#{row.submitNo}</span>
                          <span className="pm-num text-sm font-bold">{submitPcs(row)}</span>
                          <span className="pm-num text-sm font-bold">
                            {row.submitPrice && row.submitPrice.amount > 0 ? formatRupiah(row.submitPrice.amount) : '–'}
                          </span>
                          <div>
                            <RowStatus row={row} onOpenInvoice={setOpenInvoiceId} />
                          </div>
                        </div>
                      ))
                    : participantPager.paged.map((row) => {
                        const name = row.brandName || d.noName
                        return (
                          <div
                            key={row.brandId}
                            className={`grid ${PARTICIPANT_COLUMNS} items-center gap-4 border-t px-5 py-3`}
                            style={{ borderColor: 'var(--app-border)' }}
                          >
                            <Link
                              to="/partner/event/jastiper/$id/$brandId"
                              params={{ id, brandId: row.brandId }}
                              search={{ submit: undefined }}
                              className="flex min-w-0 items-center gap-3.5 no-underline"
                              style={{ color: 'inherit' }}
                            >
                              <span
                                className="pm-display flex size-11 shrink-0 items-center justify-center rounded-full text-sm"
                                style={{ background: 'var(--app-accent-soft)', color: 'var(--app-accent-strong)' }}
                              >
                                {initialsOf(row.brandName ?? '')}
                              </span>
                              <p className="truncate text-sm font-bold">{name}</p>
                            </Link>
                            <span className="text-[13px]" style={{ color: 'var(--app-text-soft)' }}>
                              {formatDate(row.joinedAt)}
                            </span>
                            <span className="pm-num text-[13px] font-medium">
                              {row.waNumber ? formatPhoneNumber(row.waNumber) : '-'}
                            </span>
                            <span className="text-sm font-bold">{row.orderCount}</span>
                            <div>
                              {row.waNumber ? (
                                <a
                                  href={buildWhatsAppLink(row.waNumber, '')}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="app-btn-outline gap-2 no-underline"
                                  style={{ minHeight: 38, fontSize: 13 }}
                                >
                                  <Phone size={15} />
                                  {d.contact}
                                </a>
                              ) : null}
                            </div>
                          </div>
                        )
                      })}
                </div>
                <Pagination
                  {...(slotEnabled ? submitPager.pager : participantPager.pager)}
                  className="justify-end"
                />
                {slotEnabled && <NotSubmittedNote list={notSubmitted} />}
              </>
            )}
          </div>
        </div>
      </main>

      <ConfirmModal
        open={confirmEnd}
        title={d.endConfirmTitle}
        content={d.endConfirmBody}
        okText={d.endEvent}
        cancelText={t.common.cancel}
        loading={busy}
        onOk={() => handleSetEnded(true)}
        onCancel={() => setConfirmEnd(false)}
      />
      <ConfirmModal
        open={confirmSend}
        danger={false}
        title={
          multiBrand
            ? d.sendConfirmTitleMany(sendGroups.length)
            : d.sendConfirmTitle(selectedGroups.at(0)?.brandName ?? null)
        }
        content={
          <>
            {multiBrand ? (
              <ul className="mt-1 flex flex-col text-sm" style={{ color: 'var(--app-text)' }}>
                {sendGroups.map((g) => (
                  <li key={g.brandId} className="flex items-baseline justify-between gap-3 py-1">
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{g.brandName}</span>
                      <span className="pm-num text-xs" style={{ color: 'var(--app-text-soft)' }}>
                        {d.confirmRowSummary(g.rows.length, g.pcs)}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end">
                      <span className="pm-num font-semibold">
                        {formatRupiah(sendDiscounts.get(g.brandId)?.total ?? g.amount)}
                      </span>
                      {(sendDiscounts.get(g.brandId)?.discount ?? 0) > 0 && (
                        <span className="pm-num text-xs" style={{ color: 'var(--app-success)' }}>
                          {t.invoice.discountLabel(sendDiscounts.get(g.brandId)?.tier ?? null)}{' '}
                          −{formatRupiah(sendDiscounts.get(g.brandId)?.discount ?? 0)}
                        </span>
                      )}
                    </span>
                  </li>
                ))}
                <li
                  className="mt-1 flex items-baseline justify-between gap-3 border-t pt-2"
                  style={{ borderColor: 'var(--app-border)' }}
                >
                  <span>
                    <span className="block font-semibold">{d.confirmTotal}</span>
                    <span className="pm-num text-xs" style={{ color: 'var(--app-text-soft)' }}>
                      {d.confirmRowSummary(sendTotals.submits, sendTotals.pcs)}
                    </span>
                  </span>
                  <span className="pm-num shrink-0 font-bold">{formatRupiah(sendTotals.amount)}</span>
                </li>
              </ul>
            ) : (
              <dl className="mt-1 flex flex-col gap-1.5 text-sm" style={{ color: 'var(--app-text)' }}>
                {[
                  [d.confirmSubmits, String(sendTotals.submits)],
                  [d.confirmPcs, String(sendTotals.pcs)],
                  ...(sendTotals.discount > 0
                    ? [[d.confirmSubtotal, formatRupiah(sendTotals.subtotal)]]
                    : []),
                ].map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-3">
                    <dt style={{ color: 'var(--app-text-soft)' }}>{label}</dt>
                    <dd className="pm-num font-semibold">{value}</dd>
                  </div>
                ))}
                {sendTotals.discount > 0 && (
                  <div className="flex justify-between gap-3" style={{ color: 'var(--app-success)' }}>
                    <dt>
                      {t.invoice.discountLabel(
                        sendDiscounts.get(sendGroups.at(0)?.brandId ?? '')?.tier ?? null,
                      )}
                    </dt>
                    <dd className="pm-num font-semibold">−{formatRupiah(sendTotals.discount)}</dd>
                  </div>
                )}
                <div
                  className="flex justify-between gap-3 border-t pt-1.5"
                  style={{ borderColor: 'var(--app-border)' }}
                >
                  <dt className="font-semibold">{d.confirmTotal}</dt>
                  <dd className="pm-num font-bold">{formatRupiah(sendTotals.amount)}</dd>
                </div>
              </dl>
            )}
            {skippedGroups.length > 0 && (
              <p
                className="mt-3 rounded-lg p-2"
                style={{ background: 'var(--app-warning-soft)', color: 'var(--app-warning)' }}
              >
                {d.sendSkipped(skippedGroups.map((g) => g.brandName).join(', '))}
              </p>
            )}
            {hasDiscountTiers && (
              <label className="mt-3 flex items-center gap-2 text-sm" style={{ color: 'var(--app-text)' }}>
                <input
                  type="checkbox"
                  checked={noDiscount}
                  onChange={(e) => setNoDiscount(e.target.checked)}
                  className="h-4 w-4"
                />
                {d.confirmNoDiscount(multiBrand)}
              </label>
            )}
            <p className="mt-3">{d.sendConfirmNote}</p>
            {singleWaive && (
              <p
                className="mt-2 rounded-lg p-2"
                style={{ background: 'var(--app-warning-soft)', color: 'var(--app-warning)' }}
              >
                {d.sendConfirmWaive(
                  selectedRows
                    .filter((r) => r.invoiceState === 'menunggu_keputusan')
                    .map((r) => r.submitNo)
                    .join(', '),
                )}
              </p>
            )}
          </>
        }
        okText={multiBrand ? d.sendMany(sendGroups.length) : d.sendInvoice}
        cancelText={t.common.cancel}
        loadingText={
          sendProgress && sendProgress.total > 1
            ? d.sendingProgress(
                Math.min(sendProgress.done + 1, sendProgress.total),
                sendProgress.total,
              )
            : d.sending
        }
        loading={sendProgress !== null}
        onOk={handleSendInvoice}
        onCancel={() => {
          setConfirmSend(false)
          setNoDiscount(false)
        }}
      />
      {openInvoiceId && (
        <InvoiceDetailModal
          invoiceId={openInvoiceId}
          mode="partner"
          onClose={() => setOpenInvoiceId(null)}
          onChanged={() => void refreshInvoiceData()}
        />
      )}
      {notice && <Toast message={notice} onClose={() => setNotice(null)} />}
    </>
  )
}
