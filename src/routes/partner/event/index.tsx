import { useEffect, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import {
  CalendarDays,
  ChevronRight,
  Image as ImageIcon,
  Inbox,
  MapPin,
  Plus,
  TriangleAlert,
} from 'lucide-react'
import PartnerEventStatusBadge from '../../../components/PartnerEventStatusBadge'
import { usePartnerI18n } from '../../../components/PartnerI18n'
import UnderlineTabs from '../../../components/ui/UnderlineTabs'
import Pagination from '../../../components/ui/Pagination'
import PartnerTableToolbar from '../../../components/ui/PartnerTableToolbar'
import SortHeader, { ariaSortOf } from '../../../components/ui/SortHeader'
import { useTableSort } from '../../../lib/use-table-sort'
import type { EventSortKey, PartnerEventRow } from '../../../lib/partner-event-queries'
import type { SortState } from '../../../lib/table-sort'
import { useDebouncedValue } from '../../../lib/use-debounced-value'
import { DEFAULT_PAGE_SIZE } from '../../../lib/pagination'
import { partnerEventStatus } from '../../../lib/partner-event-rules'
import { partnerEventsPageQuery } from '../../../lib/queries'
import { todayIsoDateInAppTimeZone } from '../../../lib/timezone'
import type { PartnerEventStatus } from '../../../lib/partner-event-rules'

export const Route = createFileRoute('/partner/event/')({
  // Halaman pertama dimuat dulu; halaman/tab berikutnya ditarik per halaman.
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(
      partnerEventsPageQuery({
        tab: 'all',
        page: 1,
        pageSize: DEFAULT_PAGE_SIZE,
      }),
    ),
  component: PartnerEventListPage,
})

type Tab = 'all' | PartnerEventStatus

const TAB_KEYS: Array<Tab> = ['all', 'berjalan', 'mendatang', 'selesai']

function useTabs(counts: Record<Tab, number>) {
  const { t } = usePartnerI18n()
  return TAB_KEYS.map((key) => ({
    key,
    label: key === 'all' ? t.event.tabAll : t.event.status[key],
    count: counts[key],
  }))
}

function PartnerEventListPage() {
  const [tab, setTab] = useState<Tab>('all')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  const [search, setSearch] = useState('')
  const debouncedSearch = useDebouncedValue(search.trim())
  const today = todayIsoDateInAppTimeZone()
  const { sort, toggle } = useTableSort<EventSortKey>()
  const { t, formatDateRange } = usePartnerI18n()

  const { data } = useQuery({
    ...partnerEventsPageQuery({
      tab,
      page,
      pageSize,
      search: debouncedSearch,
      sort,
    }),
    // Tabel tetap tampil (data lama) selama halaman berikutnya ditarik.
    placeholderData: keepPreviousData,
  })

  // Server membatasi halaman di luar jangkauan (mis. event terakhir dihapus).
  const serverPage = data?.page
  useEffect(() => {
    if (serverPage !== undefined && serverPage !== page) setPage(serverPage)
  }, [serverPage, page])

  const tabs = useTabs(data?.counts ?? { all: 0, berjalan: 0, mendatang: 0, selesai: 0 })
  if (!data) return null
  const { counts } = data
  const visible = data.rows.map((event) => ({
    event,
    status: partnerEventStatus(event, today),
  }))

  function changeTab(next: Tab) {
    setTab(next)
    setPage(1)
  }
  function onSort(key: EventSortKey) {
    toggle(key)
    setPage(1)
  }
  function onSearchChange(value: string) {
    setSearch(value)
    setPage(1)
  }
  const pager = {
    page: data.page,
    pageSize: data.pageSize,
    total: data.total,
    onPageChange: setPage,
    onPageSizeChange: (size: number) => {
      setPageSize(size)
      setPage(1)
    },
  }

  return (
    <>
      <main className="flex flex-col gap-3.5 px-5 pb-[150px] pt-4 lg:hidden">
        <h1 className="pm-display text-[22px] leading-tight">{t.event.title}</h1>

        <UnderlineTabs
          ariaLabel={t.event.statusTabsLabel}
          items={tabs}
          value={tab}
          onChange={changeTab}
        />

        {visible.length === 0 ? (
          <div className="app-card flex flex-col items-center gap-2 p-8 text-center">
            <Inbox size={28} style={{ color: 'var(--app-text-mute)' }} />
            <p className="text-sm" style={{ color: 'var(--app-text-soft)' }}>
              {counts.all === 0 ? t.event.emptyAll : t.event.emptyTab}
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-3.5">
            {visible.map(({ event, status }) => (
              <Link
                key={event.id}
                to="/partner/event/$id"
                params={{ id: event.id }}
                className="app-card block overflow-hidden no-underline"
                style={{ color: 'inherit' }}
              >
                <div
                  className="flex h-[84px] w-full items-center justify-center overflow-hidden"
                  style={{
                    background: event.bannerSrc ? undefined : 'var(--pm-tint)',
                    color: 'var(--app-text-mute)',
                  }}
                >
                  {event.bannerSrc ? (
                    <img
                      src={event.bannerSrc}
                      alt=""
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <ImageIcon size={26} />
                  )}
                </div>
                <div className="flex flex-col gap-1.5 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="pm-display text-base leading-snug">
                      {event.name}
                    </p>
                    <PartnerEventStatusBadge status={status} />
                  </div>
                  <p
                    className="flex items-center gap-1.5 text-xs"
                    style={{ color: 'var(--app-text-soft)' }}
                  >
                    <CalendarDays size={14} />
                    {formatDateRange(event.eventDate, event.endDate)}
                  </p>
                  <p
                    className="flex items-center gap-1.5 text-xs"
                    style={{ color: 'var(--app-text-soft)' }}
                  >
                    <MapPin size={14} />
                    <span className="truncate">
                      {event.isOnline ? t.event.onlinePrefix : ''}
                      {event.location}
                    </span>
                  </p>
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className="app-badge"
                        style={{
                          background: 'var(--app-success-soft)',
                          color: 'var(--app-success)',
                        }}
                      >
                        {t.event.jastiperJoined(event.participantCount)}
                      </span>
                      {needsProducts(event) && <NoProductsBadge />}
                    </div>
                    <ChevronRight
                      size={18}
                      style={{ color: 'var(--app-text-mute)' }}
                    />
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}

        <PartnerTableToolbar
          search={search}
          onSearchChange={onSearchChange}
          placeholder={t.event.searchName}
          pager={pager}
        />

        <div className="pm-footer">
          <Link
            to="/partner/event/baru"
            className="app-btn-primary w-full gap-2 no-underline"
          >
            <Plus size={18} />
            {t.event.create}
          </Link>
        </div>
      </main>
      <EventsDesktop
        visible={visible}
        counts={counts}
        tab={tab}
        onTab={changeTab}
        pager={pager}
        search={search}
        onSearchChange={onSearchChange}
        searching={debouncedSearch !== ''}
        sort={sort}
        onSort={onSort}
        tabs={tabs}
      />
    </>
  )
}

/** Event yang masih berjalan/mendatang tapi belum punya produk sama sekali. */
function needsProducts(event: PartnerEventRow) {
  return event.productCount === 0 && !event.isEnded
}

function NoProductsBadge() {
  const { t } = usePartnerI18n()
  return (
    <span
      className="app-badge inline-flex items-center gap-1"
      title={t.event.noProductsHint}
      style={{
        background: 'var(--app-warning-soft)',
        color: 'var(--app-warning)',
      }}
    >
      <TriangleAlert size={12} aria-hidden />
      {t.event.noProducts}
    </span>
  )
}

const COLUMNS =
  'min-w-[980px] grid-cols-[minmax(0,1.5fr)_170px_minmax(0,1fr)_90px_110px_110px]'

type EventWithStatus = {
  event: PartnerEventRow
  status: PartnerEventStatus
}

/** Daftar event layout desktop (>= lg): tabel, gaya sama dengan katalog. */
function EventsDesktop({
  visible,
  counts,
  tab,
  onTab,
  pager,
  search,
  onSearchChange,
  searching,
  sort,
  onSort,
  tabs,
}: {
  tabs: ReturnType<typeof useTabs>
  visible: Array<EventWithStatus>
  counts: Record<Tab, number>
  tab: Tab
  onTab: (tab: Tab) => void
  pager: React.ComponentProps<typeof Pagination>
  search: string
  onSearchChange: (value: string) => void
  searching: boolean
  sort: SortState<EventSortKey>
  onSort: (key: EventSortKey) => void
}) {
  const { t, formatDateRange } = usePartnerI18n()
  return (
    <main className="pm-wide hidden flex-col gap-5 lg:flex">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h1 className="pm-display text-[26px] leading-tight">{t.event.title}</h1>
          <p
            className="mt-1 text-[13px]"
            style={{ color: 'var(--app-text-soft)' }}
          >
            {t.event.summary(counts.all, counts.berjalan)}
          </p>
        </div>
        <Link
          to="/partner/event/baru"
          className="app-btn-primary gap-2 no-underline"
          style={{ minHeight: 44, fontSize: 14 }}
        >
          <Plus size={16} />
          {t.event.create}
        </Link>
      </header>

      <UnderlineTabs
        ariaLabel={t.event.statusTabsLabel}
        items={tabs}
        value={tab}
        onChange={onTab}
      />

      {visible.length === 0 && searching ? (
        <>
          <PartnerTableToolbar
            search={search}
            onSearchChange={onSearchChange}
            placeholder={t.event.searchName}
            pager={pager}
          />
          <p className="py-6 text-center text-sm" style={{ color: 'var(--app-text-soft)' }}>
            {t.event.noSearchMatch}
          </p>
        </>
      ) : visible.length === 0 ? (
        <div className="app-card flex flex-col items-center gap-2 p-10 text-center">
          <Inbox size={28} style={{ color: 'var(--app-text-mute)' }} />
          <p className="text-sm" style={{ color: 'var(--app-text-soft)' }}>
            {counts.all === 0 ? t.event.emptyAll : t.event.emptyTab}
          </p>
        </div>
      ) : (
        <>
          <PartnerTableToolbar
            search={search}
            onSearchChange={onSearchChange}
            placeholder={t.event.searchName}
            pager={pager}
          />
          <div className="app-card overflow-x-auto">
            <div
              className={`grid ${COLUMNS} items-center gap-4 px-5 py-3.5 text-[11px] font-bold uppercase tracking-wide`}
              style={{ background: 'var(--pm-tint)', color: 'var(--pm-gold)' }}
            >
              {(
                [
                  [t.event.colEvent, 'name'],
                  [t.event.colDate, 'eventDate'],
                  [t.event.colLocation, 'location'],
                  [t.event.colType, 'isOnline'],
                  [t.event.colJastiper, 'participantCount'],
                ] as const
              ).map(([label, key]) => (
                <div key={key} role="columnheader" aria-sort={ariaSortOf(sort, key)}>
                  <SortHeader label={label} sortKey={key} sort={sort} onSort={onSort} />
                </div>
              ))}
              <span>{t.event.colStatus}</span>
            </div>
            {visible.map(({ event, status }) => (
              <div
                key={event.id}
                className={`grid ${COLUMNS} items-center gap-4 border-t px-5 py-3`}
                style={{ borderColor: 'var(--app-border)' }}
              >
                <Link
                  to="/partner/event/$id"
                  params={{ id: event.id }}
                  className="flex min-w-0 items-center gap-3.5 no-underline"
                  style={{ color: 'inherit' }}
                >
                  <div
                    className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl"
                    style={{
                      background: 'var(--pm-tint)',
                      color: 'var(--pm-gold)',
                    }}
                  >
                    {event.bannerSrc ? (
                      <img
                        src={event.bannerSrc}
                        alt=""
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <ImageIcon size={20} />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold">{event.name}</p>
                    {needsProducts(event) && (
                      <div className="mt-1">
                        <NoProductsBadge />
                      </div>
                    )}
                  </div>
                </Link>
                <span
                  className="text-[13px]"
                  style={{ color: 'var(--app-text-soft)' }}
                >
                  {formatDateRange(event.eventDate, event.endDate)}
                </span>
                <span
                  className="truncate text-[13px]"
                  style={{ color: 'var(--app-text-soft)' }}
                >
                  {event.location}
                </span>
                <div>
                  <span
                    className="app-badge"
                    style={
                      event.isOnline
                        ? {
                            background: 'var(--pm-tint)',
                            color: 'var(--pm-gold)',
                          }
                        : {
                            background: 'var(--app-accent-soft)',
                            color: 'var(--app-accent)',
                          }
                    }
                  >
                    {event.isOnline ? t.event.online : t.event.offline}
                  </span>
                </div>
                <span
                  className="pm-num text-sm font-bold"
                  style={{ color: 'var(--app-success)' }}
                >
                  {t.event.jastiperCount(event.participantCount)}
                </span>
                <div>
                  <PartnerEventStatusBadge status={status} />
                </div>
              </div>
            ))}
          </div>
          <Pagination {...pager} />
        </>
      )}
    </main>
  )
}
