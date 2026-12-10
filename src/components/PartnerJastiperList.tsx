import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { MessageCircle } from 'lucide-react'
import { usePartnerI18n } from './PartnerI18n'
import UserAvatar from './UserAvatar'
import FilterSelect from './ui/FilterSelect'
import Pagination from './ui/Pagination'
import PartnerTableToolbar from './ui/PartnerTableToolbar'
import SortHeader, { ariaSortOf } from './ui/SortHeader'
import { buildWhatsAppLink } from '../lib/format'
import { listPartnerJastipers } from '../lib/partner-jastiper-list'
import {
  matchesQuickFilter,
  partnerJastipersQueryKey,
  summarizeJastiper,
} from '../lib/partner-jastiper-summary'
import type {
  JastiperQuickFilter,
  JastiperSummary,
  PartnerJastiperRow,
} from '../lib/partner-jastiper-summary'
import { formatRupiah } from '../lib/partner-product-rules'
import { sortRows } from '../lib/table-sort'
import { useClientPager } from '../lib/use-client-pager'
import { useTableSort } from '../lib/use-table-sort'

type SortKey =
  | 'brandName'
  | 'eventCount'
  | 'submitCount'
  | 'billedPcs'
  | 'billedAmount'
  | 'outstanding'

const QUICK_FILTERS: Array<JastiperQuickFilter> = ['semua', 'belum_lunas']

const ALL_EVENTS = 'semua'

type Entry = { row: PartnerJastiperRow; s: JastiperSummary }

/**
 * Menu Jastiper: semua jastiper yang pernah ikut event partner, satu baris per
 * jastiper. Angka pcs dan uang hanya dari tagihan (lihat `JastiperEventStat`). Filter event menghitung ulang angka untuk event itu saja (di
 * client, datanya sudah per event).
 */
export default function PartnerJastiperList() {
  const { t } = usePartnerI18n()
  const j = t.jastiper
  const {
    data: rows = [],
    isLoading,
    isError,
  } = useQuery({
    queryKey: partnerJastipersQueryKey,
    queryFn: () => listPartnerJastipers({ data: {} }),
    refetchInterval: 30_000,
  })
  const [search, setSearch] = useState('')
  const [eventId, setEventId] = useState<string>(ALL_EVENTS)
  const [quick, setQuick] = useState<JastiperQuickFilter>('semua')
  const { sort, toggle } = useTableSort<SortKey>()
  const navigate = useNavigate()

  const eventOptions = useMemo(() => {
    const byId = new Map<string, { name: string; date: string }>()
    for (const r of rows)
      for (const e of r.events)
        byId.set(e.calendarEventId, { name: e.eventName, date: e.eventDate })
    return [...byId.entries()]
      .sort((a, b) => b[1].date.localeCompare(a[1].date))
      .map(([id, e]) => ({ value: id, label: e.name }))
  }, [rows])

  // Dengan filter event, hanya jastiper yang ikut event itu yang tampil.
  const scoped: Array<Entry> = rows
    .map((row) => ({
      row,
      s: summarizeJastiper(row, eventId === ALL_EVENTS ? undefined : eventId),
    }))
    .filter((e) => e.s.eventCount > 0)
    // Urutan bawaan: belum lunas terbesar, lalu total pembelian terbesar.
    .sort(
      (a, b) =>
        b.s.outstandingAmount - a.s.outstandingAmount ||
        b.s.billedAmount - a.s.billedAmount,
    )

  const keyword = search.trim().toLowerCase()
  const nameOf = (row: PartnerJastiperRow) => row.brandName || j.noName
  const filtered = scoped.filter(
    (e) =>
      matchesQuickFilter(e.s, quick) &&
      (!keyword || nameOf(e.row).toLowerCase().includes(keyword)),
  )
  const { paged, pager, resetPage } = useClientPager(
    sortRows(filtered, sort, {
      brandName: (e) => nameOf(e.row),
      eventCount: (e) => e.s.eventCount,
      submitCount: (e) => e.s.submitCount,
      billedPcs: (e) => e.s.billedPcs,
      billedAmount: (e) => e.s.billedAmount,
      outstanding: (e) => e.s.outstandingAmount,
    }),
  )

  const totals = {
    jastipers: scoped.length,
    billed: scoped.reduce((sum, e) => sum + e.s.billedAmount, 0),
    outstanding: scoped.reduce((sum, e) => sum + e.s.outstandingAmount, 0),
    outstandingJastipers: scoped.filter((e) => e.s.outstandingAmount > 0)
      .length,
  }

  type ColumnDef = [string, SortKey, 'left' | 'right']
  const columns: Array<ColumnDef> = [
    [j.colJastiper, 'brandName', 'left'],
    [j.colEvents, 'eventCount', 'right'],
    [j.colTotalSubmits, 'submitCount', 'right'],
    [j.colPcs, 'billedPcs', 'right'],
    [j.colBilled, 'billedAmount', 'right'],
    [j.colUnpaid, 'outstanding', 'right'],
  ]

  const soft = { color: 'var(--app-text-soft)' }

  if (isLoading)
    return (
      <p className="py-6 text-center text-sm" style={soft}>
        {j.loading}
      </p>
    )
  if (isError)
    return (
      <p className="app-card px-4 py-6 text-center text-sm" style={soft}>
        {j.loadFailed}
      </p>
    )
  if (rows.length === 0)
    return (
      <p className="app-card px-4 py-6 text-center text-sm" style={soft}>
        {j.empty}
      </p>
    )

  return (
    <section className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label={j.statJastipers} value={String(totals.jastipers)} />
        <StatCard label={j.colBilled} value={formatRupiah(totals.billed)} />
        <StatCard
          label={j.colUnpaid}
          value={formatRupiah(totals.outstanding)}
          hint={j.statUnpaidHint(totals.outstandingJastipers)}
          tone={totals.outstanding > 0 ? 'danger' : undefined}
        />
      </div>

      <PartnerTableToolbar
        search={search}
        onSearchChange={(value) => {
          setSearch(value)
          resetPage()
        }}
        placeholder={j.searchPlaceholder}
        filter={
          <>
            <FilterSelect
              label={j.eventLabel}
              value={eventId}
              options={[
                { value: ALL_EVENTS, label: j.eventAll },
                ...eventOptions,
              ]}
              onChange={(value) => {
                setEventId(value)
                resetPage()
              }}
            />
            <FilterSelect
              label={j.showLabel}
              value={quick}
              options={QUICK_FILTERS.map((key) => {
                const count = scoped.filter((e) =>
                  matchesQuickFilter(e.s, key),
                ).length
                return {
                  value: key,
                  label: j.filterOption(j.filter[key], count),
                  disabled: count === 0 && key !== quick,
                }
              })}
              onChange={(value) => {
                setQuick(value)
                resetPage()
              }}
            />
          </>
        }
      />

      {filtered.length === 0 ? (
        <p className="app-card px-4 py-6 text-center text-sm" style={soft}>
          {j.noMatch}
        </p>
      ) : (
        <div className="app-card overflow-x-auto p-0">
          <table className="w-full min-w-[760px] text-[13px]">
            <thead style={{ background: 'var(--pm-tint)' }}>
              <tr>
                {columns.map(([label, key, align]) => (
                  <th
                    key={key}
                    aria-sort={ariaSortOf(sort, key)}
                    className={`px-4 py-3 text-[11px] font-bold uppercase tracking-wide ${align === 'right' ? 'text-right' : 'text-left'}`}
                    style={{ color: 'var(--pm-gold)' }}
                  >
                    <SortHeader
                      label={label}
                      sortKey={key}
                      sort={sort}
                      align={align}
                      onSort={(k) => {
                        toggle(k)
                        resetPage()
                      }}
                    />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {paged.map(({ row, s }) => {
                const name = nameOf(row)
                return (
                  <tr
                    key={row.brandId}
                    className="cursor-pointer border-t"
                    style={{ borderColor: 'var(--app-border)' }}
                    onClick={() =>
                      navigate({
                        to: '/partner/jastiper/$brandId',
                        params: { brandId: row.brandId },
                      })
                    }
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <UserAvatar
                          brandId={row.brandId}
                          name={name}
                          avatarUpdatedAt={row.avatarUpdatedAt}
                          className="size-9 text-sm"
                        />
                        <Link
                          to="/partner/jastiper/$brandId"
                          params={{ brandId: row.brandId }}
                          className="min-w-0 flex-1 truncate font-semibold no-underline"
                          style={{ color: 'inherit' }}
                          onClick={(e) => e.stopPropagation()}
                        >
                          {name}
                        </Link>
                      </div>
                    </td>
                    <td className="pm-num px-4 py-3 text-right">
                      {s.eventCount}
                    </td>
                    <td className="pm-num px-4 py-3 text-right">
                      {s.submitCount}
                    </td>
                    <td className="pm-num px-4 py-3 text-right">
                      {s.billedPcs}
                    </td>
                    <td className="pm-num px-4 py-3 text-right font-bold">
                      {formatRupiah(s.billedAmount)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <OutstandingCell amount={s.outstandingAmount} />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      <Pagination {...pager} />
    </section>
  )
}

export function StatCard({
  label,
  value,
  hint,
  tone,
}: {
  label: string
  value: string
  hint?: string
  tone?: 'danger'
}) {
  const color = tone === 'danger' ? 'var(--app-danger)' : 'var(--app-text)'
  return (
    <div className="app-card flex flex-col gap-1 p-4">
      <p
        className="text-[12px] font-semibold"
        style={{ color: 'var(--app-text-soft)' }}
      >
        {label}
      </p>
      <p
        className="pm-num text-[22px] font-bold leading-tight"
        style={{ color }}
      >
        {value}
      </p>
      {hint && (
        <p className="text-xs" style={{ color: 'var(--app-text-soft)' }}>
          {hint}
        </p>
      )}
    </div>
  )
}

/** Belum lunas: angka merah, atau "–" kalau tidak ada. */
export function OutstandingCell({ amount }: { amount: number }) {
  if (amount === 0)
    return <span style={{ color: 'var(--app-text-soft)' }}>–</span>
  return (
    <span className="pm-num font-bold" style={{ color: 'var(--app-danger)' }}>
      {formatRupiah(amount)}
    </span>
  )
}

export function WhatsAppButton({
  waNumber,
  label,
  message,
}: {
  waNumber: string | null
  label: string
  message: string
}) {
  if (!waNumber) return null
  return (
    <a
      href={buildWhatsAppLink(waNumber, message)}
      target="_blank"
      rel="noreferrer"
      aria-label={label}
      title={label}
      onClick={(e) => e.stopPropagation()}
      className="flex size-9 shrink-0 items-center justify-center rounded-full no-underline"
      style={{
        background: 'var(--app-success-soft)',
        color: 'var(--app-success)',
      }}
    >
      <MessageCircle size={15} />
    </a>
  )
}
