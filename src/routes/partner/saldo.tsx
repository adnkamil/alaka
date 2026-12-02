import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import { Plus, Wallet } from 'lucide-react'
import PartnerTopupModal from '../../components/PartnerTopupModal'
import { usePartnerI18n } from '../../components/PartnerI18n'
import type { PartnerDict } from '../../lib/i18n/partner'
import Toast from '../../components/ui/Toast'
import UnderlineTabs from '../../components/ui/UnderlineTabs'
import { formatWibDateTime } from '../../lib/event-slot'
import { formatInvoiceNumber } from '../../lib/invoice-rules'
import {
  confirmPartnerTopupPayment,
  fetchPartnerCreditOverview,
  startPartnerTopupPayment,
} from '../../lib/partner-credit-functions'
import { paySnap } from '../../lib/midtrans-snap'
import type {
  PartnerCreditEntry,
  PartnerTopupRow,
} from '../../lib/partner-credit-functions'
import { formatRupiah } from '../../lib/partner-product-rules'

export const Route = createFileRoute('/partner/saldo')({
  component: PartnerCreditPage,
})

const CREDIT_KEY = ['partner-credit']

type View = 'mutasi' | 'topup'

const TOPUP_STATUS_COLOR: Record<PartnerTopupRow['status'], string> = {
  pending: 'var(--app-warning)',
  approved: 'var(--app-success)',
  rejected: 'var(--app-danger)',
}

/**
 * Saldo kredit partner: dipakai membayar biaya admin ALAKA yang dipotong saat
 * tagihan lunas. Diisi lewat top up Midtrans (masuk otomatis setelah lunas).
 * Tidak bisa ditarik.
 */
function PartnerCreditPage() {
  const queryClient = useQueryClient()
  const [view, setView] = useState<View>('mutasi')
  const [topupOpen, setTopupOpen] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [paying, setPaying] = useState(false)
  const [payError, setPayError] = useState<string | null>(null)
  const { t, intlLocale, errorMessage } = usePartnerI18n()
  const cr = t.credit
  const { data, isLoading, error } = useQuery({
    queryKey: CREDIT_KEY,
    queryFn: () => fetchPartnerCreditOverview(),
  })

  /** Buka Snap (top up baru atau lanjutan), lalu cek hasilnya di server. */
  async function handlePay(amount: number) {
    setTopupOpen(false)
    setPaying(true)
    setPayError(null)
    try {
      const checkout = await startPartnerTopupPayment({ data: { amount } })
      const snapResult = await paySnap(checkout)
      const { outcome } = await confirmPartnerTopupPayment({ data: { id: checkout.id } })
      await queryClient.invalidateQueries({ queryKey: CREDIT_KEY })
      if (outcome === 'paid') setToast(cr.topupPaid)
      else if (outcome === 'failed') setPayError(cr.topupFailed)
      else if (snapResult !== 'closed') setToast(cr.topupNotFinished)
    } catch (err) {
      setPayError(errorMessage(err, cr.payFailed))
    } finally {
      setPaying(false)
    }
  }

  const pendingTopup = data?.pendingTopup ?? null
  const awaitingPayment = pendingTopup?.method === 'midtrans' ? pendingTopup : null

  const balance = data ? Number(data.balance) : null

  return (
    <main className="pm-wide flex flex-col gap-4 px-5 pb-8 pt-4 lg:max-w-[760px]! lg:gap-5">
      <header>
        <h1 className="pm-display text-[22px] leading-tight lg:text-[26px]">{cr.title}</h1>
        <p className="mt-1 text-[13px]" style={{ color: 'var(--app-text-soft)' }}>
          {cr.intro}
        </p>
      </header>

      {isLoading && <p className="text-sm">{t.common.loading}</p>}
      {error && (
        <p role="alert" className="text-sm" style={{ color: 'var(--app-danger)' }}>
          {cr.loadFailed}
        </p>
      )}

      {data && balance !== null && (
        <>
          <section className="app-card flex flex-col gap-3 p-4 lg:p-5">
            <div className="flex items-center gap-3">
              <span className="app-icon-tile h-11 w-11 shrink-0">
                <Wallet size={20} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs" style={{ color: 'var(--app-text-soft)' }}>
                  {cr.balance}
                </p>
                <p
                  className="pm-num text-[26px] font-bold"
                  style={{ color: balance < 0 ? 'var(--app-danger)' : 'var(--app-text)' }}
                >
                  {formatRupiah(balance)}
                </p>
              </div>
              <button
                type="button"
                className="app-btn-primary shrink-0"
                style={{ minHeight: 40, fontSize: 13 }}
                // Top up manual lama yang menunggu admin mengunci top up baru.
                disabled={paying || (pendingTopup !== null && !awaitingPayment)}
                onClick={() => setTopupOpen(true)}
              >
                <Plus size={16} />
                {paying ? cr.opening : cr.topup}
              </button>
            </div>
            {balance < 0 && (
              <p className="text-xs" style={{ color: 'var(--app-text-soft)' }}>
                {cr.negativeNote}
              </p>
            )}
            {payError && (
              <p role="alert" className="text-xs" style={{ color: 'var(--app-danger)' }}>
                {payError}
              </p>
            )}
            {awaitingPayment && (
              <div
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs"
                style={{ background: 'var(--app-warning-soft)', color: 'var(--app-warning)' }}
              >
                <span>
                  {cr.pendingPayment(
                    formatRupiah(awaitingPayment.amount),
                    awaitingPayment.paymentExpiresAt
                      ? formatWibDateTime(awaitingPayment.paymentExpiresAt, intlLocale)
                      : '—',
                  )}
                </span>
                <button
                  type="button"
                  className="font-semibold disabled:opacity-50"
                  style={{ color: 'var(--app-accent)' }}
                  disabled={paying}
                  onClick={() => handlePay(awaitingPayment.amount)}
                >
                  {cr.continuePayment}
                </button>
              </div>
            )}
            {pendingTopup && !awaitingPayment && (
              <p
                className="rounded-xl px-3 py-2 text-xs"
                style={{ background: 'var(--app-warning-soft)', color: 'var(--app-warning)' }}
              >
                {cr.pendingTopup(
                  formatRupiah(pendingTopup.amount),
                  formatWibDateTime(pendingTopup.createdAt, intlLocale),
                )}
              </p>
            )}
          </section>

          <UnderlineTabs
            ariaLabel={cr.historyLabel}
            items={[
              { key: 'mutasi' as const, label: cr.viewEntries },
              { key: 'topup' as const, label: cr.viewTopups },
            ]}
            value={view}
            onChange={setView}
          />

          {view === 'mutasi' ? (
            <EntryList entries={data.entries} />
          ) : (
            <TopupList topups={data.topups} />
          )}
        </>
      )}

      {topupOpen && (
        <PartnerTopupModal onClose={() => setTopupOpen(false)} onPay={handlePay} />
      )}
      {toast && <Toast message={toast} onClose={() => setToast(null)} />}
    </main>
  )
}

function entryLabel(e: PartnerCreditEntry, cr: PartnerDict['credit']): string {
  switch (e.type) {
    case 'topup':
      return cr.entryTopup
    case 'admin_fee':
      return cr.entryAdminFee
    case 'adjustment':
      return cr.entryAdjustment
  }
}

function EntryList({ entries }: { entries: Array<PartnerCreditEntry> }) {
  const { t, intlLocale } = usePartnerI18n()
  const cr = t.credit
  if (entries.length === 0) {
    return (
      <div className="app-card p-6 text-center text-sm" style={{ color: 'var(--app-text-soft)' }}>
        {cr.noEntries}
      </div>
    )
  }
  return (
    <ul className="app-card divide-y" style={{ borderColor: 'var(--app-border)' }}>
      {entries.map((e) => (
        <li
          key={e.id}
          className="flex items-start justify-between gap-3 px-4 py-3"
          style={{ borderColor: 'var(--app-border)' }}
        >
          <div className="min-w-0">
            <p className="text-sm font-semibold">
              {entryLabel(e, cr)}
              {e.invoice && (
                <>
                  {' · '}
                  <Link
                    to="/partner/tagihan/$invoiceId"
                    params={{ invoiceId: e.invoice.id }}
                    className="no-underline"
                    style={{ color: 'var(--app-accent)' }}
                  >
                    {formatInvoiceNumber(e.invoice.number)}
                  </Link>
                </>
              )}
            </p>
            {e.note && (
              <p className="text-xs" style={{ color: 'var(--app-text-soft)' }}>
                {e.note}
              </p>
            )}
            <p className="text-[11px]" style={{ color: 'var(--app-text-mute)' }}>
              {formatWibDateTime(e.createdAt, intlLocale)}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p
              className="pm-num text-sm font-bold"
              style={{ color: e.amount < 0 ? 'var(--app-danger)' : 'var(--app-success)' }}
            >
              {e.amount < 0 ? '−' : '+'}
              {formatRupiah(Math.abs(e.amount))}
            </p>
            <p className="pm-num text-[11px]" style={{ color: 'var(--app-text-mute)' }}>
              {cr.balanceAfter} {e.balanceAfter < 0 ? '−' : ''}
              {formatRupiah(Math.abs(e.balanceAfter))}
            </p>
          </div>
        </li>
      ))}
    </ul>
  )
}

function TopupList({ topups }: { topups: Array<PartnerTopupRow> }) {
  const { t, intlLocale } = usePartnerI18n()
  const cr = t.credit
  function statusOf(topup: PartnerTopupRow): { label: string; color: string } {
    if (topup.method === 'midtrans' && topup.status === 'pending') {
      return topup.expired
        ? { label: cr.statusExpired, color: 'var(--app-text-mute)' }
        : { label: cr.statusAwaitingPayment, color: TOPUP_STATUS_COLOR.pending }
    }
    const label =
      topup.status === 'pending'
        ? cr.statusPending
        : topup.status === 'approved'
          ? cr.statusApproved
          : topup.method === 'midtrans'
            ? cr.statusFailed
            : cr.statusRejected
    return { label, color: TOPUP_STATUS_COLOR[topup.status] }
  }
  if (topups.length === 0) {
    return (
      <div className="app-card p-6 text-center text-sm" style={{ color: 'var(--app-text-soft)' }}>
        {cr.noTopups}
      </div>
    )
  }
  return (
    <ul className="app-card divide-y" style={{ borderColor: 'var(--app-border)' }}>
      {topups.map((topup) => {
        const status = statusOf(topup)
        return (
          <li
            key={topup.id}
            className="flex items-start justify-between gap-3 px-4 py-3"
            style={{ borderColor: 'var(--app-border)' }}
          >
            <div className="min-w-0">
              <p className="pm-num text-sm font-semibold">{formatRupiah(topup.amount)}</p>
              <p className="text-[11px]" style={{ color: 'var(--app-text-mute)' }}>
                {formatWibDateTime(topup.createdAt, intlLocale)}
              </p>
              {topup.status === 'rejected' && topup.reviewNote && (
                <p className="text-xs" style={{ color: 'var(--app-text-soft)' }}>
                  {cr.reason(topup.reviewNote)}
                </p>
              )}
            </div>
            <span
              className="shrink-0 text-xs font-semibold"
              style={{ color: status.color }}
            >
              {status.label}
            </span>
          </li>
        )
      })}
    </ul>
  )
}
