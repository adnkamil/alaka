import { queryOptions, useSuspenseQuery } from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import {
  Banknote,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Crown,
  Hourglass,
  Receipt,
  Users,
} from 'lucide-react'
import { fetchAdminMetrics } from '../../lib/admin-functions'
import type { LucideIcon } from 'lucide-react'

const adminMetricsQuery = queryOptions({
  queryKey: ['admin-metrics'],
  queryFn: () => fetchAdminMetrics(),
})

export const Route = createFileRoute('/admin/')({
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(adminMetricsQuery),
  component: AdminDashboardPage,
})

function formatIDR(value: string | number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Number(value))
}

function MetricCard({
  label,
  value,
  icon: Icon,
  tone = 'accent',
  hint,
}: {
  label: string
  value: string
  icon: LucideIcon
  tone?: 'accent' | 'success' | 'warning' | 'danger'
  hint?: string
}) {
  const toneVars: Record<string, { bg: string; fg: string }> = {
    accent: { bg: 'var(--app-accent-soft)', fg: 'var(--app-accent)' },
    success: { bg: 'var(--app-success-soft)', fg: 'var(--app-success)' },
    warning: { bg: 'var(--app-warning-soft)', fg: 'var(--app-warning)' },
    danger: { bg: 'var(--app-danger-soft)', fg: 'var(--app-danger)' },
  }
  const colors = toneVars[tone]

  return (
    <div className="app-card flex items-center justify-between p-4">
      <div>
        <p className="mb-1 text-xs" style={{ color: 'var(--app-text-soft)' }}>
          {label}
        </p>
        <p className="text-lg font-bold">{value}</p>
        {hint && (
          <p
            className="mt-0.5 text-[11px]"
            style={{ color: 'var(--app-text-mute)' }}
          >
            {hint}
          </p>
        )}
      </div>
      <span
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
        style={{ background: colors.bg, color: colors.fg }}
      >
        <Icon size={18} />
      </span>
    </div>
  )
}

function AdminDashboardPage() {
  const { data: metrics } = useSuspenseQuery(adminMetricsQuery)

  return (
    <main className="pm-wide px-4 pb-6 pt-6">
      <h1 className="mb-1 pm-display text-[22px] leading-tight lg:text-[26px]">
        Dashboard
      </h1>
      <p className="mb-6 text-xs" style={{ color: 'var(--app-text-soft)' }}>
        Ringkasan user dan langganan PRO.
      </p>

      {/* Kartu metrik selalu 2 per baris. Sengaja `grid-cols-2` polos, BUKAN
          `sm:grid-cols-2`: `sm:` itu breakpoint viewport, jadi di layar ponsel
          (< 640px) ia tidak pernah aktif dan kartu jatuh menumpuk satu-satu —
          padahal shell 480px ini cukup buat dua kartu. */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-5 lg:gap-4">
        <MetricCard
          label="Total Users"
          value={String(metrics.totalUsers)}
          icon={Users}
        />
        <MetricCard
          label="Active Users"
          value={String(metrics.activeUsers)}
          icon={Clock}
          hint={`Aktivitas pesanan ${metrics.activeWindowDays} hari terakhir`}
        />
        <MetricCard
          label="PRO Active"
          value={String(metrics.proActive)}
          icon={Crown}
          tone="success"
        />
        <MetricCard
          label="User Trial"
          value={String(metrics.trialUsers)}
          icon={Hourglass}
          tone="warning"
          hint="Masa trial masih berjalan"
        />
        <MetricCard
          label="PRO Revenue"
          value={formatIDR(metrics.proRevenue)}
          icon={Banknote}
          tone="accent"
          hint="Total pembayaran PRO yang lunas"
        />
      </section>

      <section className="mt-6 flex flex-col gap-3 lg:max-w-xl">
        {/* Hanya muncul selama masih ada pengajuan manual dari sebelum Midtrans. */}
        {metrics.manualPending > 0 && (
          <ShortcutLink
            to="/admin/transaksi"
            search={{ status: 'awaiting_review' }}
            icon={ClipboardCheck}
            title={`${metrics.manualPending} pengajuan manual menunggu verifikasi`}
            body="Pengajuan lama dari sebelum Midtrans. Periksa bukti transfernya di halaman Transaksi."
            highlight
          />
        )}
        <ShortcutLink
          to="/admin/transaksi"
          icon={Receipt}
          title="Lihat transaksi"
          body="Pembayaran PRO dan top up partner. Status lunas diperbarui otomatis oleh Midtrans."
        />
      </section>
    </main>
  )
}

function ShortcutLink({
  to,
  search,
  icon: Icon,
  title,
  body,
  highlight = false,
}: {
  to: '/admin/transaksi'
  search?: { status: 'awaiting_review' }
  icon: LucideIcon
  title: string
  body: string
  highlight?: boolean
}) {
  return (
    <Link
      to={to}
      search={search}
      className="app-card flex items-center gap-3 p-4 no-underline"
      style={
        highlight
          ? { borderColor: 'var(--app-accent)', background: 'var(--app-accent-soft)' }
          : undefined
      }
    >
      <span
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
        style={{ background: 'var(--app-accent-soft)', color: 'var(--app-accent)' }}
      >
        <Icon size={18} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold" style={{ color: 'var(--app-text)' }}>
          {title}
        </span>
        <span className="block text-xs" style={{ color: 'var(--app-text-soft)' }}>
          {body}
        </span>
      </span>
      <ChevronRight size={18} style={{ color: 'var(--app-text-mute)' }} />
    </Link>
  )
}
