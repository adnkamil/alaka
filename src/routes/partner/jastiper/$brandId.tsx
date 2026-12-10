import { useQuery } from '@tanstack/react-query'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { ArrowLeft } from 'lucide-react'
import PartnerInvoiceList from '../../../components/PartnerInvoiceList'
import { usePartnerI18n } from '../../../components/PartnerI18n'
import UserAvatar from '../../../components/UserAvatar'
import UnderlineTabs from '../../../components/ui/UnderlineTabs'
import {
  OutstandingCell,
  StatCard,
  WhatsAppButton,
} from '../../../components/PartnerJastiperList'
import { listPartnerInvoices } from '../../../lib/invoice-functions'
import { listPartnerJastipers } from '../../../lib/partner-jastiper-list'
import {
  partnerJastipersQueryKey,
  summarizeJastiper,
} from '../../../lib/partner-jastiper-summary'
import { formatRupiah } from '../../../lib/partner-product-rules'

export const Route = createFileRoute('/partner/jastiper/$brandId')({
  // Tab yang dibuka; kosong = Riwayat event.
  validateSearch: (search: Record<string, unknown>): { tab?: 'tagihan' } => ({
    tab: search.tab === 'tagihan' ? 'tagihan' : undefined,
  }),
  component: PartnerJastiperProfilePage,
})

/**
 * Satu jastiper lintas event partner: ringkasan, riwayat event (menuju halaman
 * cek per event), dan semua tagihannya. Angka hanya dari tagihan; event yang
 * belum punya tagihan tetap tampil dengan angka kosong.
 */
function PartnerJastiperProfilePage() {
  const { brandId } = Route.useParams()
  const { tab } = Route.useSearch()
  const activeTab = tab ?? 'riwayat'
  const { t, formatDate } = usePartnerI18n()
  const j = t.jastiper
  const navigate = useNavigate()
  const soft = { color: 'var(--app-text-soft)' }

  const { data, isLoading, isError } = useQuery({
    queryKey: [...partnerJastipersQueryKey, brandId],
    queryFn: () => listPartnerJastipers({ data: { brandId } }),
    refetchInterval: 30_000,
  })
  const row = data?.at(0)
  // Kunci sama dengan `PartnerInvoiceList`, jadi datanya ditarik sekali.
  const { data: invoices = [] } = useQuery({
    queryKey: ['partner-invoices', null, brandId],
    queryFn: () => listPartnerInvoices({ data: { brandId } }),
    refetchInterval: 30_000,
  })

  const backLink = (
    <Link
      to="/partner/jastiper"
      aria-label={t.common.back}
      className="-ml-1 flex size-8 shrink-0 items-center justify-center lg:hidden"
      style={{ color: 'var(--app-text)' }}
    >
      <ArrowLeft size={22} />
    </Link>
  )

  if (isLoading || isError || !row)
    return (
      <main className="pm-wide flex flex-col gap-4 px-5 pb-8 pt-4">
        {backLink}
        <p className="app-card px-4 py-6 text-center text-sm" style={soft}>
          {isLoading ? j.loading : isError ? j.loadFailed : j.notFound}
        </p>
      </main>
    )

  const name = row.brandName || j.noName
  const s = summarizeJastiper(row)

  return (
    <main className="pm-wide flex flex-col gap-4 px-5 pb-8 pt-4 lg:gap-5">
      <header className="flex items-center gap-3">
        {backLink}
        <UserAvatar
          brandId={row.brandId}
          name={name}
          avatarUpdatedAt={row.avatarUpdatedAt}
          className="size-12 text-lg"
        />
        <div className="min-w-0 flex-1">
          <h1 className="pm-display truncate text-[22px] leading-tight lg:text-[26px]">
            {name}
          </h1>
          <p className="mt-1 text-[13px]" style={soft}>
            {j.eventsJoined(s.eventCount)}
          </p>
        </div>
        <WhatsAppButton
          waNumber={row.waNumber}
          label={j.whatsapp(name)}
          message={j.waGreeting(name)}
        />
      </header>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label={j.colPcs} value={String(s.billedPcs)} />
        <StatCard label={j.colBilled} value={formatRupiah(s.billedAmount)} />
        <StatCard
          label={j.colUnpaid}
          value={formatRupiah(s.outstandingAmount)}
          tone={s.outstandingAmount > 0 ? 'danger' : undefined}
        />
      </div>

      <UnderlineTabs
        ariaLabel={j.tabsLabel}
        items={[
          {
            key: 'riwayat' as const,
            label: j.historyTitle,
            count: row.events.length,
          },
          {
            key: 'tagihan' as const,
            label: j.invoicesTitle,
            count: invoices.length || undefined,
            dot: invoices.some((i) => i.status === 'menunggu_review')
              ? j.reviewDot
              : undefined,
          },
        ]}
        value={activeTab}
        onChange={(key) =>
          void navigate({
            to: '.',
            search: { tab: key === 'tagihan' ? 'tagihan' : undefined },
            replace: true,
          })
        }
      />

      {activeTab === 'riwayat' && (
        <div className="app-card overflow-x-auto p-0">
          <table className="w-full min-w-[900px] text-[13px]">
            <thead style={{ background: 'var(--pm-tint)' }}>
              <tr>
                {(
                  [
                    [j.colEvent, 'left'],
                    [j.colEventDate, 'left'],
                    [j.colJoined, 'left'],
                    [j.colSubmits, 'right'],
                    [j.colPcs, 'right'],
                    [j.colBilled, 'right'],
                    [j.colUnpaid, 'right'],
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
              {row.events.map((e) => {
                const billed = e.invoiceCount > 0
                return (
                  <tr
                    key={e.calendarEventId}
                    className="cursor-pointer border-t"
                    style={{ borderColor: 'var(--app-border)' }}
                    onClick={() =>
                      navigate({
                        to: '/partner/event/jastiper/$id/$brandId',
                        params: { id: e.calendarEventId, brandId },
                        search: { submit: undefined },
                      })
                    }
                  >
                    <td className="px-4 py-3">
                      <Link
                        to="/partner/event/jastiper/$id/$brandId"
                        params={{ id: e.calendarEventId, brandId }}
                        search={{ submit: undefined }}
                        className="font-semibold no-underline"
                        style={{ color: 'inherit' }}
                        onClick={(ev) => ev.stopPropagation()}
                      >
                        {e.eventName}
                      </Link>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {formatDate(e.eventDate)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3" style={soft}>
                      {formatDate(e.joinedAt)}
                    </td>
                    <td
                      className="pm-num px-4 py-3 text-right"
                      style={e.submitCount > 0 ? undefined : soft}
                    >
                      {e.submitCount > 0 ? e.submitCount : '–'}
                    </td>
                    <td
                      className="pm-num px-4 py-3 text-right"
                      style={billed ? undefined : soft}
                    >
                      {billed ? e.billedPcs : '–'}
                    </td>
                    <td
                      className="pm-num px-4 py-3 text-right font-bold"
                      style={billed ? undefined : soft}
                    >
                      {billed ? formatRupiah(e.billedAmount) : '–'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <OutstandingCell amount={e.outstandingAmount} />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'tagihan' && <PartnerInvoiceList brandId={brandId} />}
    </main>
  )
}
