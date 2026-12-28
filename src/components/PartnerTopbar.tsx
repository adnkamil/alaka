import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useRouter, useRouterState } from '@tanstack/react-router'
import { CalendarDays, LogOut, Package, Search } from 'lucide-react'
import PartnerNotificationBell from './PartnerNotificationBell'
import { usePartnerT } from './PartnerI18n'
import { matchesSearch } from '../lib/partner-topbar-search'
import { logoutPartner } from '../lib/partner-functions'
import { getPartnerJastiperDetail } from '../lib/partner-jastiper-detail'
import { listPartnerJastipers } from '../lib/partner-jastiper-list'
import { partnerJastipersQueryKey } from '../lib/partner-jastiper-summary'
import {
  partnerEventQuery,
  partnerEventsQuery,
  partnerProductsQuery,
} from '../lib/queries'

const MAX_RESULTS = 5

/**
 * Topbar Partner Portal desktop: kolom cari produk/event + notifikasi & Keluar.
 * Pencarian dilakukan di client dari data katalog & event yang sudah dimiliki
 * partner (jumlahnya kecil), dan baru dimuat saat kolom cari difokuskan.
 */
export default function PartnerTopbar() {
  const queryClient = useQueryClient()
  const router = useRouter()
  const [loggingOut, setLoggingOut] = useState(false)
  const [keyword, setKeyword] = useState('')
  const [open, setOpen] = useState(false)
  const [armed, setArmed] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)
  const t = usePartnerT()

  // Halaman detail jastiper menampilkan breadcrumb sebagai ganti kolom cari.
  const pathname = useRouterState({ select: (st) => st.location.pathname })
  const crumb = /^\/partner\/event\/jastiper\/([^/]+)\/([^/]+)/.exec(pathname)
  const crumbEventId = crumb?.[1] ?? ''
  const crumbBrandId = crumb?.[2] ?? ''
  const { data: crumbEvent } = useQuery({
    ...partnerEventQuery(crumbEventId),
    enabled: crumb !== null,
  })
  const { data: crumbDetail } = useQuery({
    queryKey: ['partner-jastiper-detail', crumbEventId, crumbBrandId],
    queryFn: () =>
      getPartnerJastiperDetail({
        data: { calendarEventId: crumbEventId, brandId: crumbBrandId },
      }),
    enabled: crumb !== null,
  })
  // Detail jastiper lintas event (menu Jastiper). Kunci query sama dengan
  // halamannya, jadi datanya tidak ditarik dua kali.
  const profileCrumb = /^\/partner\/jastiper\/([^/]+)/.exec(pathname)
  const profileBrandId = profileCrumb?.[1] ?? ''
  const { data: profileRows } = useQuery({
    queryKey: [...partnerJastipersQueryKey, profileBrandId],
    queryFn: () => listPartnerJastipers({ data: { brandId: profileBrandId } }),
    enabled: profileCrumb !== null,
  })
  const profileName = profileRows
    ? profileRows.at(0)?.brandName || t.jastiper.noName
    : '…'

  const { data: products = [] } = useQuery({
    ...partnerProductsQuery,
    enabled: armed,
  })
  const { data: events = [] } = useQuery({
    ...partnerEventsQuery,
    enabled: armed,
  })

  useEffect(() => {
    function onPointerDown(e: PointerEvent) {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [])

  const productHits = products
    .filter((p) => matchesSearch(keyword, p.name, p.code))
    .slice(0, MAX_RESULTS)
  const eventHits = events
    .filter((e) => matchesSearch(keyword, e.name, e.location))
    .slice(0, MAX_RESULTS)
  const hasKeyword = keyword.trim().length > 0
  const noHits = productHits.length === 0 && eventHits.length === 0

  async function handleLogout() {
    setLoggingOut(true)
    try {
      await logoutPartner()
      queryClient.clear()
      await router.navigate({ to: '/login' })
    } finally {
      setLoggingOut(false)
    }
  }

  function close() {
    setOpen(false)
    setKeyword('')
  }

  return (
    <header className="pm-topbar">
      {crumb ? (
        <nav
          aria-label={t.shell.breadcrumb}
          className="flex min-w-0 items-center gap-2 text-[13px]"
          style={{ color: 'var(--app-text-soft)' }}
        >
          <Link to="/partner/event" className="no-underline" style={{ color: 'inherit' }}>
            {t.shell.nav.event}
          </Link>
          <span>/</span>
          <Link
            to="/partner/event/$id"
            params={{ id: crumbEventId }}
            className="truncate no-underline"
            style={{ color: 'inherit' }}
          >
            {crumbEvent?.name ?? '…'}
          </Link>
          <span>/</span>
          <span className="truncate font-semibold" style={{ color: 'var(--app-text)' }}>
            {crumbDetail?.brandName ?? '…'}
          </span>
        </nav>
      ) : profileCrumb ? (
        <nav
          aria-label={t.shell.breadcrumb}
          className="flex min-w-0 items-center gap-2 text-[13px]"
          style={{ color: 'var(--app-text-soft)' }}
        >
          <Link to="/partner/jastiper" className="no-underline" style={{ color: 'inherit' }}>
            {t.shell.nav.jastiper}
          </Link>
          <span>/</span>
          <span className="truncate font-semibold" style={{ color: 'var(--app-text)' }}>
            {profileName}
          </span>
        </nav>
      ) : (
      <div ref={boxRef} className="relative w-full max-w-[362px]">
        <Search
          size={17}
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2"
          style={{ color: 'var(--app-text-soft)' }}
        />
        <input
          type="search"
          value={keyword}
          onChange={(e) => {
            setKeyword(e.target.value)
            setOpen(true)
          }}
          onFocus={() => {
            setArmed(true)
            setOpen(true)
          }}
          onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
          placeholder={t.shell.searchPlaceholder}
          aria-label={t.shell.searchLabel}
          className="app-input pl-10"
          style={{ height: 42, borderRadius: 12 }}
        />

        {open && hasKeyword && (
          <div
            className="app-card absolute left-0 right-0 top-[calc(100%+6px)] z-50 flex flex-col gap-1 p-2"
            style={{ boxShadow: '0 12px 32px rgba(43,33,24,0.12)' }}
          >
            {noHits && (
              <p
                className="px-3 py-2 text-sm"
                style={{ color: 'var(--app-text-soft)' }}
              >
                {t.shell.searchNoMatches}
              </p>
            )}
            {productHits.map((p) => (
              <Link
                key={p.id}
                to="/partner/katalog/$id"
                params={{ id: p.id }}
                onClick={close}
                className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm no-underline hover:bg-[var(--pm-tint)]"
                style={{ color: 'inherit' }}
              >
                <Package size={15} style={{ color: 'var(--app-accent)' }} />
                <span className="truncate font-medium">{p.name}</span>
                <span
                  className="ml-auto text-[11px]"
                  style={{ color: 'var(--app-text-mute)' }}
                >
                  {t.shell.searchKindProduct}
                </span>
              </Link>
            ))}
            {eventHits.map((e) => (
              <Link
                key={e.id}
                to="/partner/event/$id"
                params={{ id: e.id }}
                onClick={close}
                className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm no-underline hover:bg-[var(--pm-tint)]"
                style={{ color: 'inherit' }}
              >
                <CalendarDays
                  size={15}
                  style={{ color: 'var(--app-accent)' }}
                />
                <span className="truncate font-medium">{e.name}</span>
                <span
                  className="ml-auto text-[11px]"
                  style={{ color: 'var(--app-text-mute)' }}
                >
                  {t.shell.searchKindEvent}
                </span>
              </Link>
            ))}
          </div>
        )}
      </div>
      )}

      <div className="flex items-center gap-2">
        <PartnerNotificationBell />
        <button
          type="button"
          onClick={handleLogout}
          disabled={loggingOut}
          className="flex h-[42px] items-center gap-2 rounded-xl px-3 text-[13px] font-bold hover:bg-[var(--pm-tint)] disabled:opacity-60"
          style={{ color: 'var(--app-accent)' }}
        >
          <LogOut size={16} aria-hidden />
          {t.shell.logout}
        </button>
      </div>
    </header>
  )
}
