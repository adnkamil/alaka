import { useState } from 'react'
import {
  queryOptions,
  useQueryClient,
  useSuspenseQuery,
} from '@tanstack/react-query'
import { createFileRoute } from '@tanstack/react-router'
import { Search, Trash2 } from 'lucide-react'
import ConfirmModal from '../../components/ui/ConfirmModal'
import FilterSelect from '../../components/ui/FilterSelect'
import Toast from '../../components/ui/Toast'
import UnderlineTabs from '../../components/ui/UnderlineTabs'
import { deleteBrandAdmin, fetchAdminUsers } from '../../lib/admin-functions'
import { getErrorMessage } from '../../lib/error-message'
import { formatDate, formatDateTime } from '../../lib/format'
import { formatRupiah } from '../../lib/partner-product-rules'
import type { AdminUserRow } from '../../lib/admin-queries'
import type { PlanKey } from '../../lib/subscription'

const adminUsersQuery = queryOptions({
  queryKey: ['admin-users'],
  queryFn: () => fetchAdminUsers(),
})

export const Route = createFileRoute('/admin/customers')({
  loader: ({ context }) => context.queryClient.ensureQueryData(adminUsersQuery),
  component: AdminCustomersPage,
})

/** Badge status langganan — labelnya sengaja sama dengan `PLAN_INFO` di lib. */
const PLAN_BADGE: Record<PlanKey, { label: string; bg: string; fg: string }> = {
  pro: { label: 'PRO', bg: 'var(--app-success-soft)', fg: 'var(--app-success)' },
  trial: { label: 'Trial', bg: 'var(--app-accent-soft)', fg: 'var(--app-accent)' },
  free: { label: 'FREE', bg: 'var(--app-border)', fg: 'var(--app-text-mute)' },
}

type Tab = 'all' | PlanKey
const TABS: Array<{ key: Tab; label: string }> = [
  { key: 'all', label: 'Semua' },
  { key: 'pro', label: 'PRO' },
  { key: 'trial', label: 'Trial' },
  { key: 'free', label: 'FREE' },
]

type SortBy = 'activity' | 'newest' | 'revenue'
const SORT_OPTIONS: Array<{ value: SortBy; label: string }> = [
  { value: 'activity', label: 'Aktivitas terbaru' },
  { value: 'newest', label: 'Terdaftar terbaru' },
  { value: 'revenue', label: 'Revenue tertinggi' },
]

function timeOf(value: Date | string | null) {
  return value ? new Date(value).getTime() : 0
}

// Urutan default: akun aktif dulu, lalu yang aktivitas pesanannya paling baru
// (yang belum pernah ada aktivitas jatuh ke bawah), tie-break user terbaru.
function compareByActivity(a: AdminUserRow, b: AdminUserRow) {
  if (a.isActive !== b.isActive) return a.isActive ? -1 : 1
  return (
    timeOf(b.lastActivityAt) - timeOf(a.lastActivityAt) ||
    timeOf(b.createdAt) - timeOf(a.createdAt)
  )
}

function AdminCustomersPage() {
  const { data: users } = useSuspenseQuery(adminUsersQuery)
  const [tab, setTab] = useState<Tab>('all')
  const [sortBy, setSortBy] = useState<SortBy>('activity')
  const [search, setSearch] = useState('')
  const [notice, setNotice] = useState<string | null>(null)

  const counts: Record<Tab, number> = {
    all: users.length,
    pro: users.filter((user) => user.plan === 'pro').length,
    trial: users.filter((user) => user.plan === 'trial').length,
    free: users.filter((user) => user.plan === 'free').length,
  }

  const keyword = search.trim().toLowerCase()
  const visible = users
    .filter((user) => {
      if (tab !== 'all' && user.plan !== tab) return false
      if (!keyword) return true
      return (
        user.name.toLowerCase().includes(keyword) ||
        user.email.toLowerCase().includes(keyword) ||
        (user.brandName?.toLowerCase().includes(keyword) ?? false)
      )
    })
    .sort((a, b) => {
      if (sortBy === 'revenue') return b.revenue - a.revenue
      if (sortBy === 'newest') return timeOf(b.createdAt) - timeOf(a.createdAt)
      return compareByActivity(a, b)
    })

  return (
    <main className="pm-wide flex flex-col gap-4 px-4 pb-6 pt-6">
      <header>
        <h1 className="pm-display text-[22px] leading-tight lg:text-[26px]">Customer</h1>
        <p className="mt-1 text-xs" style={{ color: 'var(--app-text-soft)' }}>
          Semua brand jastiper yang terdaftar: paket, aktivitas pesanan, dan revenue PRO.
        </p>
      </header>

      <UnderlineTabs
        ariaLabel="Paket customer"
        items={TABS.map((t) => ({ ...t, count: counts[t.key] }))}
        value={tab}
        onChange={setTab}
      />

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
            placeholder="Cari brand, nama, atau email"
            aria-label="Cari brand, nama, atau email"
            className="app-input pl-10"
            style={{ height: 42, borderRadius: 12 }}
          />
        </div>
        <FilterSelect label="Urutkan" value={sortBy} options={SORT_OPTIONS} onChange={setSortBy} />
      </div>

      {visible.length === 0 ? (
        <p className="app-card px-4 py-6 text-center text-sm" style={{ color: 'var(--app-text-soft)' }}>
          {users.length === 0 ? 'Belum ada customer.' : 'Tidak ada customer yang cocok.'}
        </p>
      ) : (
        <>
          <div className="flex flex-col gap-3 lg:hidden">
            {visible.map((user) => (
              <CustomerCard key={user.id} user={user} onNotice={setNotice} />
            ))}
          </div>

          <div className="app-card hidden overflow-x-auto p-0 lg:block">
            <table className="w-full min-w-[1100px] table-fixed text-[13px]">
              <colgroup>
                <col />
                <col className="w-[170px]" />
                <col />
                <col className="w-[100px]" />
                <col className="w-[180px]" />
                <col className="w-[130px]" />
                <col className="w-[130px]" />
                <col className="w-[90px]" />
              </colgroup>
              <thead style={{ background: 'var(--pm-tint)' }}>
                <tr>
                  {(
                    [
                      ['Brand', 'left'],
                      ['Pemilik', 'left'],
                      ['Email', 'left'],
                      ['Paket', 'left'],
                      ['Aktivitas terakhir', 'left'],
                      ['Revenue', 'right'],
                      ['Terdaftar', 'left'],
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
                {visible.map((user) => (
                  <CustomerTableRow key={user.id} user={user} onNotice={setNotice} />
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {notice && <Toast message={notice} onClose={() => setNotice(null)} />}
    </main>
  )
}

function useDeleteBrand(user: AdminUserRow, onNotice: (message: string) => void) {
  const queryClient = useQueryClient()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)

  async function handleDelete() {
    setDeleting(true)
    try {
      const result = await deleteBrandAdmin({ data: { brandId: user.brandId } })
      setConfirmOpen(false)
      onNotice(`Brand "${user.brandName || user.name}" dan ${result.deletedUsers} akun dihapus`)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['admin-users'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-metrics'] }),
        queryClient.invalidateQueries({ queryKey: ['admin-transactions'] }),
      ])
    } catch (err) {
      setConfirmOpen(false)
      onNotice(getErrorMessage(err, 'Gagal menghapus brand'))
    } finally {
      setDeleting(false)
    }
  }

  return { confirmOpen, setConfirmOpen, deleting, handleDelete }
}

/** Dialog konfirmasi hapus brand, dipakai kartu mobile & baris desktop. */
function DeleteBrandModal({
  user,
  confirmOpen,
  setConfirmOpen,
  deleting,
  handleDelete,
}: { user: AdminUserRow } & ReturnType<typeof useDeleteBrand>) {
  return (
    <ConfirmModal
      open={confirmOpen}
      title={`Hapus brand "${user.brandName || user.name}"?`}
      content={`Brand ini beserta ${1 + user.adminCount} akun di dalamnya (pemilik dan admin brand) dan SEMUA datanya — event, pesanan, customer, aturan fee, langganan — akan dihapus permanen. Tindakan ini tidak bisa dibatalkan.`}
      okText="Hapus permanen"
      loading={deleting}
      onOk={handleDelete}
      onCancel={() => setConfirmOpen(false)}
    />
  )
}

/** Badge paket; untuk PRO, masa aktifnya ada di tooltip. */
function PlanBadge({ user }: { user: AdminUserRow }) {
  const badge = PLAN_BADGE[user.plan]
  return (
    <span
      className="app-badge whitespace-nowrap"
      style={{ background: badge.bg, color: badge.fg }}
      title={user.plan === 'pro' && user.proUntil ? `Aktif sampai ${formatDate(user.proUntil)}` : undefined}
    >
      {badge.label}
    </span>
  )
}

/** Tanggal aktivitas terakhir + titik hijau kalau masih aktif (7 hari terakhir). */
function Activity({ user }: { user: AdminUserRow }) {
  if (!user.lastActivityAt) {
    return <span style={{ color: 'var(--app-text-mute)' }}>Belum ada</span>
  }
  return (
    <span
      className="inline-flex items-center gap-2 whitespace-nowrap"
      title={user.isActive ? 'Aktif 7 hari terakhir' : 'Tidak aktif 7 hari terakhir'}
    >
      <span
        aria-hidden
        className="h-2 w-2 shrink-0 rounded-full"
        style={{ background: user.isActive ? 'var(--app-success)' : 'var(--app-border)' }}
      />
      <span style={{ color: 'var(--app-text-soft)' }}>{formatDateTime(user.lastActivityAt)}</span>
      <span className="sr-only">{user.isActive ? '(aktif)' : '(tidak aktif)'}</span>
    </span>
  )
}

function AdminTag() {
  return (
    <span
      className="app-badge shrink-0"
      style={{ background: 'var(--app-border)', color: 'var(--app-text-soft)' }}
    >
      Admin
    </span>
  )
}

/** Kartu satu customer di mobile. */
function CustomerCard({
  user,
  onNotice,
}: {
  user: AdminUserRow
  onNotice: (message: string) => void
}) {
  const del = useDeleteBrand(user, onNotice)

  return (
    <article className="app-card flex flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[15px] font-bold">
            <span className="truncate">{user.brandName || user.name}</span>
            {user.isAdmin && <AdminTag />}
          </p>
          <p className="truncate text-xs" style={{ color: 'var(--app-text-soft)' }}>
            {user.brandName ? `${user.name} · ${user.email}` : user.email}
          </p>
        </div>
        <PlanBadge user={user} />
      </div>

      <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
        <Field label="Aktivitas terakhir">
          <Activity user={user} />
        </Field>
        <Field label="Revenue">
          <span className="pm-num font-bold">{formatRupiah(user.revenue)}</span>
        </Field>
        <Field label="Terdaftar">{formatDate(user.createdAt)}</Field>
        {user.plan === 'pro' && user.proUntil && (
          <Field label="PRO sampai">{formatDate(user.proUntil)}</Field>
        )}
        {user.adminCount > 0 && <Field label="Admin brand">{user.adminCount} akun</Field>}
      </dl>

      <button
        type="button"
        onClick={() => del.setConfirmOpen(true)}
        className="app-icon-action self-end"
        data-tone="danger"
        aria-label={`Hapus brand ${user.brandName || user.name}`}
        title="Hapus brand"
      >
        <Trash2 size={17} aria-hidden />
      </button>
      <DeleteBrandModal user={user} {...del} />
    </article>
  )
}

/** Satu baris tabel customer di desktop. */
function CustomerTableRow({
  user,
  onNotice,
}: {
  user: AdminUserRow
  onNotice: (message: string) => void
}) {
  const del = useDeleteBrand(user, onNotice)

  return (
    <tr className="border-t align-middle" style={{ borderColor: 'var(--app-border)' }}>
      <td className="px-4 py-3">
        <p className="flex items-center gap-2 font-semibold">
          <span className="truncate" title={user.brandName || user.name}>
            {user.brandName || user.name}
          </span>
          {user.isAdmin && <AdminTag />}
        </p>
      </td>
      <td className="px-4 py-3">
        <p className="truncate" title={user.name}>
          {user.name}
        </p>
        {user.adminCount > 0 && (
          <p className="text-[11px]" style={{ color: 'var(--app-text-soft)' }}>
            + {user.adminCount} admin
          </p>
        )}
      </td>
      <td className="px-4 py-3" style={{ color: 'var(--app-text-soft)' }}>
        <p className="truncate" title={user.email}>
          {user.email}
        </p>
      </td>
      <td className="px-4 py-3">
        <PlanBadge user={user} />
      </td>
      <td className="px-4 py-3">
        <Activity user={user} />
      </td>
      <td className="pm-num whitespace-nowrap px-4 py-3 text-right font-bold">
        {formatRupiah(user.revenue)}
      </td>
      <td className="whitespace-nowrap px-4 py-3" style={{ color: 'var(--app-text-soft)' }}>
        {formatDate(user.createdAt)}
      </td>
      <td className="px-4 py-3 text-right">
        <button
          type="button"
          onClick={() => del.setConfirmOpen(true)}
          className="app-icon-action"
          data-tone="danger"
          aria-label={`Hapus brand ${user.brandName || user.name}`}
          title="Hapus brand"
        >
          <Trash2 size={16} aria-hidden />
        </button>
        <DeleteBrandModal user={user} {...del} />
      </td>
    </tr>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt style={{ color: 'var(--app-text-mute)' }}>{label}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  )
}
