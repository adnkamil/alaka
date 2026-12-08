import { useQuery } from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import { ArrowLeft, PackageCheck } from 'lucide-react'
import { useState } from 'react'
import { PARTNER_STATUS_FILTERS } from '../../../lib/event-slot'
import { getPartnerEventPicklist } from '../../../lib/partner-picklist-functions'
import { useClientPager } from '../../../lib/use-client-pager'
import { usePartnerT } from '../../../components/PartnerI18n'
import PartnerTableToolbar from '../../../components/ui/PartnerTableToolbar'
import Pagination from '../../../components/ui/Pagination'
import SortHeader, { ariaSortOf } from '../../../components/ui/SortHeader'
import { sortRows } from '../../../lib/table-sort'
import { useTableSort } from '../../../lib/use-table-sort'

export const Route = createFileRoute('/partner/event/rekap/$id')({
  // Status jastiper yang direkap, mengikuti chip di halaman event.
  validateSearch: (search: Record<string, unknown>) => ({
    status:
      PARTNER_STATUS_FILTERS.find((f) => f.key === search.status)?.key ??
      ('semua' as const),
  }),
  component: PartnerEventRekapPage,
})

function PartnerEventRekapPage() {
  const { id } = Route.useParams()
  const { status } = Route.useSearch()
  const t = usePartnerT()
  const rc = t.recap
  const statusLabel = rc.status[status]
  const { data, error, isLoading } = useQuery({
    queryKey: ['partner-event-picklist', id, status],
    queryFn: () =>
      getPartnerEventPicklist({ data: { calendarEventId: id, status } }),
  })

  const totalPcs = data?.rows.reduce((sum, r) => sum + r.requested, 0) ?? 0

  const [search, setSearch] = useState('')
  const rekapRows = (data?.rows ?? []).filter((row) =>
    row.productName.toLowerCase().includes(search.trim().toLowerCase()),
  )
  const rekapSort = useTableSort<
    'productName' | 'variation' | 'size' | 'requested' | 'provided' | 'jastipers'
  >()
  const rekapPager = useClientPager(
    sortRows(rekapRows, rekapSort.sort, {
      productName: (r) => r.productName,
      variation: (r) => r.variation,
      size: (r) => r.size,
      requested: (r) => r.requested,
      provided: (r) => r.provided,
      jastipers: (r) => r.jastipers.length,
    }),
  )

  return (
    <main className="pm-wide flex flex-col gap-4 px-5 pb-8 pt-4 lg:gap-5">
      <header className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <Link
            to="/partner/event/$id"
            params={{ id }}
            aria-label={t.common.back}
            className="-ml-1 flex size-8 shrink-0 items-center justify-center lg:hidden"
            style={{ color: 'var(--app-text)' }}
          >
            <ArrowLeft size={22} />
          </Link>
          <div>
            <h1 className="pm-display text-[22px] leading-tight lg:text-[26px]">{rc.title}</h1>
            <p className="mt-1 text-[13px]" style={{ color: 'var(--app-text-soft)' }}>
              {rc.summary(totalPcs, statusLabel)}
            </p>
          </div>
        </div>
        <Link to="/partner/event/$id" params={{ id }} className="app-btn-outline hidden lg:inline-flex" style={{ minHeight: 40, fontSize: 13 }}>
          {rc.backToEvent}
        </Link>
      </header>

      {error && (
        <div className="app-card p-4 text-sm" style={{ color: 'var(--app-danger)' }}>
          {rc.loadFailed}
        </div>
      )}
      {isLoading && <p className="text-sm" style={{ color: 'var(--app-text-soft)' }}>{t.common.loading}</p>}
      {data && data.rows.length === 0 && (
        <div className="app-card flex flex-col items-center gap-2 p-8 text-center">
          <PackageCheck size={28} style={{ color: 'var(--app-text-soft)' }} />
          <p className="text-sm" style={{ color: 'var(--app-text-soft)' }}>{rc.empty}</p>
        </div>
      )}

      {data && data.rows.length > 0 && (
        <>
        <PartnerTableToolbar
          search={search}
          onSearchChange={(value) => {
            setSearch(value)
            rekapPager.resetPage()
          }}
          placeholder={rc.searchProduct}
        />
        {rekapRows.length === 0 && (
          <p className="py-6 text-center text-sm" style={{ color: 'var(--app-text-soft)' }}>
            {rc.noMatch}
          </p>
        )}
        <div className="flex flex-col gap-3 lg:hidden">
          {rekapPager.paged.map((row) => (
            <article
              key={`m-${row.productName}|${row.size ?? ''}|${row.variation ?? ''}`}
              className="app-card flex flex-col gap-2 p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold leading-snug">{row.productName}</p>
                  <p className="mt-0.5 text-xs" style={{ color: 'var(--app-text-soft)' }}>
                    {[row.variation, row.size].filter(Boolean).join(' · ') || rc.standard}
                  </p>
                </div>
                <span className="app-badge shrink-0" title={row.jastipers.join(', ')}>
                  {rc.jastiperCount(row.jastipers.length)}
                </span>
              </div>
              <div className="flex gap-4 text-xs" style={{ color: 'var(--app-text-soft)' }}>
                <span>
                  {rc.requestedShort}{' '}
                  <span className="pm-num text-sm font-bold" style={{ color: 'var(--app-text)' }}>{row.requested}</span>
                </span>
                <span>
                  {rc.providedShort}{' '}
                  <span className="pm-num text-sm font-bold" style={{ color: 'var(--app-accent)' }}>{row.provided}</span>
                </span>
              </div>
            </article>
          ))}
        </div>

        <div className="app-card hidden overflow-x-auto p-0 lg:block">
          <table className="w-full text-[13px]">
            <thead style={{ background: 'var(--app-card-soft)' }}>
              <tr>
                {(
                  [
                    [rc.colProduct, 'productName'],
                    [rc.colVariation, 'variation'],
                    [rc.colSize, 'size'],
                    [rc.colRequested, 'requested'],
                    [rc.colProvided, 'provided'],
                    [rc.colJastipers, 'jastipers'],
                  ] as const
                ).map(([h, key]) => (
                  <th
                    key={h}
                    aria-sort={key ? ariaSortOf(rekapSort.sort, key) : undefined}
                    className={`px-4 py-3 text-left text-[11px] font-semibold ${key === 'requested' || key === 'provided' || key === 'jastipers' ? 'text-right' : ''}`}
                    style={{ color: 'var(--app-text-soft)' }}
                  >
                    <SortHeader
                      label={h}
                      sortKey={key}
                      sort={rekapSort.sort}
                      onSort={(k) => {
                        rekapSort.toggle(k)
                        rekapPager.resetPage()
                      }}
                      align={key === 'requested' || key === 'provided' || key === 'jastipers' ? 'right' : 'left'}
                    />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rekapPager.paged.map((row) => (
                <tr
                  key={`${row.productName}|${row.size ?? ''}|${row.variation ?? ''}`}
                  className="border-t"
                  style={{ borderColor: 'var(--app-border)' }}
                >
                  <td className="px-4 py-3 font-bold">{row.productName}</td>
                  <td className="px-4 py-3">{row.variation ?? '-'}</td>
                  <td className="px-4 py-3">{row.size ?? '-'}</td>
                  <td className="pm-num px-4 py-3 text-right text-sm font-bold">
                    {row.requested}
                  </td>
                  <td className="pm-num px-4 py-3 text-right text-sm font-bold" style={{ color: 'var(--app-accent)' }}>
                    {row.provided}
                  </td>
                  <td className="pm-num px-4 py-3 text-right text-sm" title={row.jastipers.join(', ')}>
                    {row.jastipers.length}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination {...rekapPager.pager} />
        </>
      )}
    </main>
  )
}
