import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { Check, Copy, RefreshCw, Search, X } from 'lucide-react'
import PaymentProofViewer from '../../components/PaymentProofViewer'
import ConfirmModal from '../../components/ui/ConfirmModal'
import FilterSelect from '../../components/ui/FilterSelect'
import UnderlineTabs from '../../components/ui/UnderlineTabs'
import { approveSubscription, rejectSubscription } from '../../lib/admin-functions'
import {
  approvePartnerTopup,
  rejectPartnerTopup,
} from '../../lib/admin-partner-credit-functions'
import {
  fetchAdminTransactions,
  recheckMidtransTransaction,
} from '../../lib/admin-transaction-functions'
import type { AdminTransactionRow } from '../../lib/admin-transaction-functions'
import {
  canRecheck,
  currentWibMonth,
  formatMonthLabel,
  recentWibMonths,
  shortOrderId,
} from '../../lib/admin-transaction-rules'
import type { TransactionKind, TransactionStatus } from '../../lib/admin-transaction-rules'
import { getErrorMessage } from '../../lib/error-message'
import { formatWibDateTime } from '../../lib/event-slot'
import { formatRupiah } from '../../lib/partner-product-rules'
import { paymentProofUrl } from '../../lib/payment-proof'

const STATUS_OPTIONS: Array<TransactionStatus> = [
  'paid',
  'awaiting_payment',
  'expired',
  'failed',
  'awaiting_review',
]

export const Route = createFileRoute('/admin/transaksi')({
  // `status` di URL supaya dashboard bisa menautkan langsung ke filter tertentu.
  validateSearch: (search: Record<string, unknown>): { status?: TransactionStatus } => ({
    status: STATUS_OPTIONS.find((s) => s === search.status),
  }),
  component: AdminTransactionsPage,
})

const TRANSACTIONS_KEY = 'admin-transactions'
/** Pilihan bulan di filter: 12 bulan terakhir. */
const MONTH_OPTION_COUNT = 12

type KindTab = 'all' | TransactionKind
const KIND_TABS: Array<{ key: KindTab; label: string }> = [
  { key: 'all', label: 'Semua' },
  { key: 'pro', label: 'Upgrade PRO' },
  { key: 'topup', label: 'Top up partner' },
]

const KIND_LABEL: Record<TransactionKind, string> = {
  pro: 'Upgrade PRO',
  topup: 'Top up partner',
}

const STATUS_STYLE: Record<TransactionStatus, { bg: string; fg: string; label: string }> = {
  paid: { bg: 'var(--app-success-soft)', fg: 'var(--app-success)', label: 'Lunas' },
  awaiting_payment: {
    bg: 'var(--app-warning-soft)',
    fg: 'var(--app-warning)',
    label: 'Menunggu bayar',
  },
  awaiting_review: {
    bg: 'var(--app-accent-soft)',
    fg: 'var(--app-accent)',
    label: 'Verifikasi manual',
  },
  expired: { bg: 'var(--app-border)', fg: 'var(--app-text-mute)', label: 'Kedaluwarsa' },
  failed: { bg: 'var(--app-danger-soft)', fg: 'var(--app-danger)', label: 'Gagal' },
}

/** Semua pembayaran ke ALAKA (PRO + top up partner) per bulan, untuk dipantau. */
function AdminTransactionsPage() {
  const [month, setMonth] = useState(currentWibMonth)
  const [kind, setKind] = useState<KindTab>('all')
  const status = Route.useSearch().status ?? 'all'
  const navigate = Route.useNavigate()
  const setStatus = (value: TransactionStatus | 'all') =>
    void navigate({ search: { status: value === 'all' ? undefined : value }, replace: true })
  const [search, setSearch] = useState('')

  const { data: rows = [], isLoading, error } = useQuery({
    queryKey: [TRANSACTIONS_KEY, month],
    queryFn: () => fetchAdminTransactions({ data: { month } }),
  })

  const ofKind = rows.filter((r) => kind === 'all' || r.kind === kind)
  const countOf = (s: TransactionStatus | 'all') =>
    s === 'all' ? ofKind.length : ofKind.filter((r) => r.status === s).length
  const q = search.trim().toLowerCase()
  const visible = ofKind.filter(
    (r) =>
      (status === 'all' || r.status === status) &&
      (!q ||
        r.payerName.toLowerCase().includes(q) ||
        (r.payerEmail?.toLowerCase().includes(q) ?? false) ||
        (r.orderId?.toLowerCase().includes(q) ?? false)),
  )

  return (
    <main className="pm-wide flex flex-col gap-4 px-4 pb-6 pt-6">
      <header>
        <h1 className="pm-display text-[22px] leading-tight lg:text-[26px]">Transaksi</h1>
        <p className="mt-1 text-xs" style={{ color: 'var(--app-text-soft)' }}>
          Pembayaran upgrade PRO dan top up saldo partner. Status diperbarui otomatis oleh
          Midtrans; tidak perlu dikonfirmasi.
        </p>
      </header>

      <UnderlineTabs ariaLabel="Jenis transaksi" items={KIND_TABS} value={kind} onChange={setKind} />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-[336px]">
          <Search
            size={17}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2"
            style={{ color: 'var(--app-text-soft)' }}
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, email, atau order ID"
            aria-label="Cari nama, email, atau order ID"
            className="app-input pl-10"
            style={{ height: 42, borderRadius: 12 }}
          />
        </div>
        <FilterSelect
          label="Bulan"
          value={month}
          options={recentWibMonths(MONTH_OPTION_COUNT).map((m) => ({
            value: m,
            label: formatMonthLabel(m),
          }))}
          onChange={setMonth}
        />
        <FilterSelect<TransactionStatus | 'all'>
          label="Status"
          value={status}
          options={(['all', ...STATUS_OPTIONS] as const).map((s) => {
            const count = countOf(s)
            return {
              value: s,
              label: `${s === 'all' ? 'Semua' : STATUS_STYLE[s].label} (${count})`,
              // Status tanpa transaksi tidak bisa dipilih, kecuali yang sedang aktif.
              disabled: count === 0 && s !== status && s !== 'all',
            }
          })}
          onChange={setStatus}
        />
      </div>

      {error && (
        <p role="alert" className="text-sm" style={{ color: 'var(--app-danger)' }}>
          {getErrorMessage(error, 'Gagal memuat transaksi')}
        </p>
      )}
      {isLoading && (
        <p className="py-6 text-center text-sm" style={{ color: 'var(--app-text-soft)' }}>
          Memuat…
        </p>
      )}
      {!isLoading && !error && visible.length === 0 && (
        <p className="app-card px-4 py-6 text-center text-sm" style={{ color: 'var(--app-text-soft)' }}>
          {rows.length === 0 ? 'Belum ada transaksi di bulan ini.' : 'Tidak ada transaksi yang cocok.'}
        </p>
      )}
      {visible.length > 0 && <TransactionList rows={visible} month={month} />}
    </main>
  )
}

/** Keterangan status untuk tooltip badge: waktu & cara bayar, atau alasan gagal. */
function statusTooltip(row: AdminTransactionRow): string | undefined {
  switch (row.status) {
    case 'paid':
      return (
        [row.paidAt && `Lunas ${formatWibDateTime(row.paidAt)}`, row.paymentLabel]
          .filter(Boolean)
          .join(' · ') || undefined
      )
    case 'failed':
    case 'expired':
      return row.note ?? undefined
    case 'awaiting_review':
    case 'awaiting_payment':
      return undefined
  }
}

function StatusBadge({ row }: { row: AdminTransactionRow }) {
  const s = STATUS_STYLE[row.status]
  return (
    <span
      className="app-badge whitespace-nowrap"
      style={{ background: s.bg, color: s.fg }}
      title={statusTooltip(row)}
    >
      {s.label}
    </span>
  )
}

type RecheckMessage = { text: string; isError: boolean }

function TransactionList({ rows, month }: { rows: Array<AdminTransactionRow>; month: string }) {
  const queryClient = useQueryClient()
  const [busyId, setBusyId] = useState<string | null>(null)
  const [messages, setMessages] = useState<Record<string, RecheckMessage>>({})

  async function recheck(row: AdminTransactionRow) {
    if (!row.orderId) return
    setBusyId(row.id)
    try {
      const result = await recheckMidtransTransaction({ data: { orderId: row.orderId } })
      const text =
        result.outcome === 'paid'
          ? 'Midtrans: lunas. Status sudah diperbarui.'
          : result.outcome === 'pending'
            ? 'Midtrans: belum dibayar.'
            : result.outcome === 'failed'
              ? 'Midtrans: gagal / kedaluwarsa.'
              : 'Status Midtrans tidak bisa diproses otomatis. Cek di dashboard Midtrans.'
      setMessages((m) => ({ ...m, [row.id]: { text, isError: false } }))
      await queryClient.invalidateQueries({ queryKey: [TRANSACTIONS_KEY, month] })
    } catch (err) {
      setMessages((m) => ({
        ...m,
        [row.id]: { text: getErrorMessage(err, 'Gagal mengecek ke Midtrans'), isError: true },
      }))
    } finally {
      setBusyId(null)
    }
  }

  const actions = (row: AdminTransactionRow) => (
    <RowActions
      row={row}
      busy={busyId === row.id}
      message={messages[row.id]}
      onRecheck={() => recheck(row)}
    />
  )

  return (
    <>
      <div className="flex flex-col gap-3 lg:hidden">
        {rows.map((row) => (
          <article key={row.id} className="app-card flex flex-col gap-3 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-[15px] font-bold">{row.payerName}</p>
                <p className="text-xs" style={{ color: 'var(--app-text-soft)' }}>
                  {KIND_LABEL[row.kind]} · {formatWibDateTime(row.createdAt)}
                </p>
              </div>
              <span className="pm-num shrink-0 whitespace-nowrap text-base font-bold">
                {formatRupiah(row.amount)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <StatusBadge row={row} />
              {row.orderId && <OrderIdButton orderId={row.orderId} />}
            </div>
            {statusTooltip(row) && (
              <p className="text-[11px]" style={{ color: 'var(--app-text-soft)' }}>
                {statusTooltip(row)}
              </p>
            )}
            {actions(row)}
          </article>
        ))}
      </div>

      <div className="app-card hidden overflow-x-auto p-0 lg:block">
        <table className="w-full min-w-[1100px] table-fixed text-[13px]">
          <colgroup>
            <col className="w-[140px]" />
            <col />
            <col />
            <col className="w-[130px]" />
            <col className="w-[120px]" />
            <col className="w-[140px]" />
            <col className="w-[150px]" />
            <col className="w-[180px]" />
          </colgroup>
          <thead style={{ background: 'var(--pm-tint)' }}>
            <tr>
              {(
                [
                  ['Tanggal', 'left'],
                  ['Pembayar', 'left'],
                  ['Email', 'left'],
                  ['Jenis', 'left'],
                  ['Nominal', 'right'],
                  ['Status', 'left'],
                  ['Order ID', 'left'],
                  ['Aksi', 'right'],
                ] as const
              ).map(([label, align]) => (
                <th
                  key={label}
                  className={`px-4 py-3 text-[11px] font-bold uppercase tracking-wide ${align === 'right' ? 'text-right' : 'text-left'}`}
                  style={{ color: 'var(--pm-gold)' }}
                >
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-t align-middle" style={{ borderColor: 'var(--app-border)' }}>
                <td className="whitespace-nowrap px-4 py-3" style={{ color: 'var(--app-text-soft)' }}>
                  {formatWibDateTime(row.createdAt)}
                </td>
                <td className="px-4 py-3">
                  <p className="truncate font-semibold" title={row.payerName}>
                    {row.payerName}
                  </p>
                </td>
                <td className="px-4 py-3" style={{ color: 'var(--app-text-soft)' }}>
                  <p className="truncate" title={row.payerEmail ?? undefined}>
                    {row.payerEmail ?? '—'}
                  </p>
                </td>
                <td className="whitespace-nowrap px-4 py-3">{KIND_LABEL[row.kind]}</td>
                <td className="pm-num whitespace-nowrap px-4 py-3 text-right font-bold">
                  {formatRupiah(row.amount)}
                </td>
                <td className="px-4 py-3">
                  <StatusBadge row={row} />
                </td>
                <td className="px-4 py-3">
                  {row.orderId ? (
                    <OrderIdButton orderId={row.orderId} />
                  ) : (
                    <span style={{ color: 'var(--app-text-mute)' }}>—</span>
                  )}
                </td>
                <td className="px-4 py-3">{actions(row)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

/** Kolom aksi: cek ulang ke Midtrans, atau verifikasi untuk pengajuan manual lama. */
function RowActions({
  row,
  busy,
  message,
  onRecheck,
}: {
  row: AdminTransactionRow
  busy: boolean
  message?: RecheckMessage
  onRecheck: () => void
}) {
  if (row.status === 'awaiting_review') return <ManualReview row={row} />
  if (!canRecheck(row.orderId, row.status)) {
    return (
      <span className="hidden text-right lg:block" style={{ color: 'var(--app-text-mute)' }}>
        —
      </span>
    )
  }
  return (
    <div className="flex flex-col gap-1.5 lg:items-end">
      <button
        type="button"
        className="app-icon-action self-end"
        aria-label={busy ? 'Mengecek…' : 'Cek ke Midtrans'}
        title={busy ? 'Mengecek…' : 'Cek ke Midtrans'}
        disabled={busy}
        onClick={onRecheck}
      >
        <RefreshCw size={16} className={busy ? 'animate-spin' : undefined} aria-hidden />
      </button>
      {message && (
        <p
          role={message.isError ? 'alert' : 'status'}
          className="text-[11px] lg:text-right"
          style={{ color: message.isError ? 'var(--app-danger)' : 'var(--app-text-soft)' }}
        >
          {message.text}
        </p>
      )}
    </div>
  )
}

/**
 * Verifikasi pengajuan manual lama (dari sebelum Midtrans): lihat bukti
 * transfer, lalu setujui atau tolak. Hilang sendiri begitu datanya habis.
 */
function ManualReview({ row }: { row: AdminTransactionRow }) {
  const queryClient = useQueryClient()
  const [rejecting, setRejecting] = useState(false)
  const [confirmingApprove, setConfirmingApprove] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    setError(null)
    try {
      await action()
      setConfirmingApprove(false)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [TRANSACTIONS_KEY] }),
        queryClient.invalidateQueries({ queryKey: ['admin-metrics'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-partner-credits'] }),
      ])
    } catch (err) {
      setConfirmingApprove(false)
      setError(getErrorMessage(err, 'Gagal memproses pengajuan'))
    } finally {
      setBusy(false)
    }
  }

  const approve = () =>
    run(() =>
      row.kind === 'pro'
        ? approveSubscription({ data: { id: row.id } })
        : approvePartnerTopup({ data: { id: row.id } }),
    )
  const reject = () => {
    const payload = { data: { id: row.id, note: note.trim() || undefined } }
    return run(() =>
      row.kind === 'pro' ? rejectSubscription(payload) : rejectPartnerTopup(payload),
    )
  }

  const proof = row.hasProof && (
    <PaymentProofViewer
      src={row.kind === 'pro' ? paymentProofUrl(row.id) : `/api/partner-topup-proof/${row.id}`}
      label="Lihat bukti transfer"
      iconOnly
    />
  )

  return (
    <div className="flex flex-col gap-2 lg:items-end">
      {row.manualDetail && (
        <p className="text-[11px] lg:text-right" style={{ color: 'var(--app-text-soft)' }}>
          {row.manualDetail}
        </p>
      )}
      {rejecting ? (
        <div className="flex w-full flex-col gap-2">
          {proof && <div className="flex justify-end">{proof}</div>}
          <input
            className="app-input"
            aria-label="Alasan penolakan"
            value={note}
            maxLength={500}
            autoFocus
            onChange={(e) => setNote(e.target.value)}
            placeholder="Alasan (opsional)"
          />
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              className="app-btn-outline whitespace-nowrap"
              style={{ minHeight: 36, fontSize: 12 }}
              disabled={busy}
              onClick={() => setRejecting(false)}
            >
              Batal
            </button>
            <button
              type="button"
              className="app-btn-outline whitespace-nowrap"
              style={{ minHeight: 36, fontSize: 12, color: 'var(--app-danger)' }}
              disabled={busy}
              onClick={reject}
            >
              {busy ? 'Memproses…' : 'Tolak'}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex justify-end gap-2">
          {proof}
          <button
            type="button"
            className="app-icon-action"
            data-tone="danger"
            aria-label="Tolak"
            title="Tolak"
            disabled={busy}
            onClick={() => {
              setRejecting(true)
              setNote('')
            }}
          >
            <X size={16} aria-hidden />
          </button>
          <button
            type="button"
            className="app-icon-action"
            data-tone="success"
            aria-label="Setujui"
            title="Setujui"
            disabled={busy}
            onClick={() => setConfirmingApprove(true)}
          >
            <Check size={16} aria-hidden />
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="text-[11px] lg:text-right" style={{ color: 'var(--app-danger)' }}>
          {error}
        </p>
      )}
      <ConfirmModal
        open={confirmingApprove}
        danger={false}
        title={row.kind === 'pro' ? 'Aktifkan PRO?' : 'Tambah saldo partner?'}
        content={`${row.payerName} · ${formatRupiah(row.amount)}. Pastikan bukti transfer sudah sesuai.`}
        okText="Setujui"
        loading={busy}
        loadingText="Memproses…"
        onOk={approve}
        onCancel={() => setConfirmingApprove(false)}
      />
    </div>
  )
}

function OrderIdButton({ orderId }: { orderId: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      title={`${orderId} · klik untuk salin`}
      aria-label={`Salin order ID ${orderId}`}
      className="flex max-w-full items-center gap-1.5 text-left font-mono text-[11px]"
      style={{ color: 'var(--app-text-soft)' }}
      onClick={async () => {
        await navigator.clipboard.writeText(orderId)
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
      }}
    >
      <span className="truncate">{shortOrderId(orderId)}</span>
      {copied ? (
        <Check size={12} className="shrink-0" style={{ color: 'var(--app-success)' }} />
      ) : (
        <Copy size={12} className="shrink-0" />
      )}
    </button>
  )
}
