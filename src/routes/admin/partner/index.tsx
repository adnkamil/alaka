import { useState } from 'react'
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import {
  Mail,
  Pencil,
  Plus,
  Power,
  Search,
  Trash2,
  Wallet,
} from 'lucide-react'
import PartnerFormModal from '../../../components/PartnerFormModal'
import PartnerLogo from '../../../components/PartnerLogo'
import ConfirmModal from '../../../components/ui/ConfirmModal'
import Toast from '../../../components/ui/Toast'
import { getErrorMessage } from '../../../lib/error-message'
import { formatDate, formatPhoneNumber } from '../../../lib/format'
import { partnerInitials } from '../../../lib/partner-logo-rules'
import {
  createAdminPartner,
  deleteAdminPartner,
  resendAdminPartnerInvitation,
  setAdminPartnerDisabled,
  updateAdminPartner,
} from '../../../lib/partner-functions'
import { adminPartnersQuery } from '../../../lib/queries'
import type { PartnerRow } from '../../../lib/partner-queries'
import type { PartnerStatus } from '../../../lib/partner-rules'
import type { PartnerFormValue } from '../../../components/PartnerFormModal'
import UnderlineTabs from '../../../components/ui/UnderlineTabs'

export const Route = createFileRoute('/admin/partner/')({
  // `q` = kata kunci pencarian; dipakai bersama oleh topbar desktop & halaman.
  validateSearch: (search: Record<string, unknown>): { q?: string } => ({
    q: typeof search.q === 'string' && search.q !== '' ? search.q : undefined,
  }),
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(adminPartnersQuery),
  component: AdminPartnerPage,
})

type Tab = 'all' | PartnerStatus

const TABS: Array<{ key: Tab; label: string }> = [
  { key: 'all', label: 'Semua' },
  { key: 'aktif', label: 'Aktif' },
  { key: 'diundang', label: 'Diundang' },
  { key: 'nonaktif', label: 'Nonaktif' },
]

const STATUS_LABEL: Record<PartnerStatus, string> = {
  aktif: 'Aktif',
  diundang: 'Diundang',
  nonaktif: 'Nonaktif',
}

const STATUS_STYLE: Record<PartnerStatus, { bg: string; fg: string }> = {
  aktif: { bg: 'var(--app-success-soft)', fg: 'var(--app-success)' },
  diundang: { bg: 'var(--app-accent-soft)', fg: 'var(--app-accent)' },
  nonaktif: { bg: 'var(--app-border)', fg: 'var(--app-text-soft)' },
}

function AdminPartnerPage() {
  const { data: partners } = useSuspenseQuery(adminPartnersQuery)
  const queryClient = useQueryClient()
  const [tab, setTab] = useState<Tab>('all')
  const { q } = Route.useSearch()
  const navigate = Route.useNavigate()
  const search = q ?? ''
  const setSearch = (value: string) =>
    void navigate({ search: { q: value || undefined }, replace: true })
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<PartnerRow | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const counts: Record<Tab, number> = {
    all: partners.length,
    aktif: partners.filter((p) => p.status === 'aktif').length,
    diundang: partners.filter((p) => p.status === 'diundang').length,
    nonaktif: partners.filter((p) => p.status === 'nonaktif').length,
  }

  const keyword = search.trim().toLowerCase()
  const visible = partners.filter((p) => {
    if (tab !== 'all' && p.status !== tab) return false
    if (!keyword) return true
    return (
      p.name.toLowerCase().includes(keyword) ||
      p.email.toLowerCase().includes(keyword)
    )
  })

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ['admin-partners'] })
  }

  async function handleCreate(value: PartnerFormValue) {
    await createAdminPartner({
      data: {
        name: value.name,
        email: value.email,
        waNumber: value.waNumber || undefined,
      },
    })
    setFormOpen(false)
    setNotice(`Undangan dikirim ke ${value.email}`)
    await refresh()
  }

  async function handleUpdate(partner: PartnerRow, value: PartnerFormValue) {
    const result = await updateAdminPartner({
      data: {
        id: partner.id,
        name: value.name,
        email: value.email,
        waNumber: value.waNumber || undefined,
      },
    })
    setEditing(null)
    setNotice(
      result.invitationSent
        ? `Tersimpan. Undangan baru dikirim ke ${value.email}`
        : 'Perubahan tersimpan',
    )
    await refresh()
  }

  return (
    <>
      <main className="pm-wide flex flex-col gap-4 px-4 pb-6 pt-6">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="pm-display text-[22px] leading-tight lg:text-[26px]">
              Kelola Partner
            </h1>
            <p className="mt-1 text-xs" style={{ color: 'var(--app-text-soft)' }}>
              Daftarkan brand partner. Mereka menerima email undangan untuk
              membuat kata sandi, lalu masuk lewat halaman login biasa.
            </p>
          </div>
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
            <Link
              to="/admin/partner/saldo"
              className="app-btn-outline gap-2 whitespace-nowrap"
              style={{ minHeight: 42, fontSize: 13 }}
            >
              <Wallet size={15} />
              Saldo kredit
            </Link>
            <button
              type="button"
              onClick={() => setFormOpen(true)}
              className="app-btn-primary gap-2 whitespace-nowrap"
              style={{ minHeight: 42, fontSize: 13 }}
            >
              <Plus size={15} />
              Tambah partner
            </button>
          </div>
        </header>

        <UnderlineTabs
          ariaLabel="Status partner"
          items={TABS.map((t) => ({ ...t, count: counts[t.key] }))}
          value={tab}
          onChange={setTab}
        />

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
            placeholder="Cari nama atau email"
            aria-label="Cari nama atau email"
            className="app-input pl-10"
            style={{ height: 42, borderRadius: 12 }}
          />
        </div>

        {visible.length === 0 ? (
          <p
            className="app-card px-4 py-6 text-center text-sm"
            style={{ color: 'var(--app-text-soft)' }}
          >
            {partners.length === 0
              ? 'Belum ada partner. Tambahkan yang pertama.'
              : 'Tidak ada partner yang cocok.'}
          </p>
        ) : (
          <>
            <div className="flex flex-col gap-3 lg:hidden">
              {visible.map((partner) => (
                <PartnerCard
                  key={partner.id}
                  partner={partner}
                  onEdit={() => setEditing(partner)}
                  onNotice={setNotice}
                  onChanged={refresh}
                />
              ))}
            </div>

            <div className="app-card hidden overflow-x-auto p-0 lg:block">
              <table className="w-full min-w-[1100px] table-fixed text-[13px]">
                <colgroup>
                  <col />
                  <col />
                  <col className="w-[160px]" />
                  <col className="w-[90px]" />
                  <col className="w-[90px]" />
                  <col className="w-[120px]" />
                  <col className="w-[110px]" />
                  <col className="w-[170px]" />
                </colgroup>
                <thead style={{ background: 'var(--pm-tint)' }}>
                  <tr>
                    {(
                      [
                        ['Partner', 'left'],
                        ['Email', 'left'],
                        ['No. WhatsApp', 'left'],
                        ['Produk', 'right'],
                        ['Event', 'right'],
                        ['Didaftarkan', 'left'],
                        ['Status', 'left'],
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
                  {visible.map((partner) => (
                    <PartnerTableRow
                      key={partner.id}
                      partner={partner}
                      onEdit={() => setEditing(partner)}
                      onNotice={setNotice}
                      onChanged={refresh}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </main>

      {formOpen && (
        <PartnerFormModal
          onClose={() => setFormOpen(false)}
          onSubmit={handleCreate}
        />
      )}
      {editing && (
        <PartnerFormModal
          initial={{
            name: editing.name,
            email: editing.email,
            waNumber: editing.waNumber ?? '',
          }}
          note={
            editing.status === 'diundang'
              ? 'Kalau email diganti, undangan lama hangus dan undangan baru dikirim ke email yang baru.'
              : editing.status === 'aktif'
                ? 'Kalau email diganti, partner keluar dari semua perangkat dan harus masuk lagi dengan email baru.'
                : 'Partner ini sedang nonaktif. Perubahan tersimpan, tapi tidak ada email yang dikirim.'
          }
          onClose={() => setEditing(null)}
          onSubmit={(value) => handleUpdate(editing, value)}
        />
      )}
      {notice && <Toast message={notice} onClose={() => setNotice(null)} />}
    </>
  )
}

function usePartnerActions(
  partner: PartnerRow,
  onNotice: (message: string) => void,
  onChanged: () => Promise<void>,
) {
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState<'disable' | 'delete' | null>(null)
  const disabled = partner.status === 'nonaktif'

  async function run(action: () => Promise<string>, fallback: string) {
    setBusy(true)
    try {
      onNotice(await action())
      await onChanged()
    } catch (err) {
      onNotice(getErrorMessage(err, fallback))
    } finally {
      setBusy(false)
      setConfirm(null)
    }
  }

  const resend = () =>
    run(async () => {
      await resendAdminPartnerInvitation({ data: { id: partner.id } })
      return `Undangan dikirim ulang ke ${partner.email}`
    }, 'Gagal mengirim ulang undangan')

  const toggleDisabled = () =>
    run(async () => {
      await setAdminPartnerDisabled({
        data: { id: partner.id, disabled: !disabled },
      })
      return disabled
        ? `${partner.name} diaktifkan kembali`
        : `${partner.name} dinonaktifkan`
    }, 'Gagal mengubah status partner')

  const remove = () =>
    run(async () => {
      await deleteAdminPartner({ data: { id: partner.id } })
      return `${partner.name} dihapus`
    }, 'Gagal menghapus partner')

  return {
    busy,
    confirm,
    setConfirm,
    disabled,
    resend,
    toggleDisabled,
    remove,
  }
}

type PartnerActions = ReturnType<typeof usePartnerActions>

/** Dialog konfirmasi nonaktifkan / hapus, dipakai kartu mobile & baris desktop. */
function PartnerConfirmModals({
  partner,
  actions,
}: {
  partner: PartnerRow
  actions: PartnerActions
}) {
  const { busy, confirm, setConfirm, toggleDisabled, remove } = actions
  return (
    <>
      <ConfirmModal
        open={confirm === 'disable'}
        title={`Nonaktifkan ${partner.name}?`}
        content="Partner langsung keluar dari semua perangkat dan tidak bisa masuk lagi sampai diaktifkan. Produk, katalog, dan event-nya tetap ada; event yang sedang berjalan tetap tampil ke jastiper kecuali kamu akhiri."
        okText="Nonaktifkan"
        loading={busy}
        onOk={toggleDisabled}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmModal
        open={confirm === 'delete'}
        title={`Hapus ${partner.name}?`}
        content={`Akun, ${partner.productCount} produk, foto produk, dan katalog PDF-nya dihapus permanen dan tidak bisa dikembalikan. ${partner.eventCount} event miliknya tetap ada sebagai event admin supaya jastiper yang sudah ikut tidak kehilangan data. Kalau hanya ingin menghentikan akses, pakai Nonaktifkan.`}
        okText="Hapus permanen"
        loading={busy}
        onOk={remove}
        onCancel={() => setConfirm(null)}
      />
    </>
  )
}

function PartnerCard({
  partner,
  onEdit,
  onNotice,
  onChanged,
}: {
  partner: PartnerRow
  onEdit: () => void
  onNotice: (message: string) => void
  onChanged: () => Promise<void>
}) {
  const actions = usePartnerActions(partner, onNotice, onChanged)
  const { busy, setConfirm, disabled, resend, toggleDisabled } = actions
  const style = STATUS_STYLE[partner.status]

  return (
    <div className="app-card p-4">
      <div className="flex items-start justify-between gap-3">
        <PartnerLogo name={partner.name} logoUrl={partner.logoUrl} size={44} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{partner.name}</p>
          <p
            className="truncate text-xs"
            style={{ color: 'var(--app-text-soft)' }}
          >
            {partner.email}
          </p>
          <p className="mt-1 text-xs" style={{ color: 'var(--app-text-mute)' }}>
            {partner.waNumber
              ? `${formatPhoneNumber(partner.waNumber)} · `
              : ''}
            Didaftarkan {formatDate(partner.createdAt)}
          </p>
          <p
            className="mt-1 text-xs font-semibold"
            style={{ color: 'var(--app-accent)' }}
          >
            {partner.productCount} produk · {partner.eventCount} event
          </p>
        </div>
        <span
          className="app-badge shrink-0"
          style={{ background: style.bg, color: style.fg }}
        >
          {STATUS_LABEL[partner.status]}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs font-semibold">
        <button
          type="button"
          disabled={busy}
          onClick={onEdit}
          className="flex items-center gap-1.5 disabled:opacity-50"
          style={{ color: 'var(--app-accent)' }}
        >
          <Pencil size={13} />
          Ubah
        </button>
        {partner.status === 'diundang' && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void resend()}
            className="flex items-center gap-1.5 disabled:opacity-50"
            style={{ color: 'var(--app-accent)' }}
          >
            <Mail size={13} />
            {busy ? 'Mengirim...' : 'Kirim ulang undangan'}
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            disabled ? void toggleDisabled() : setConfirm('disable')
          }
          className="flex items-center gap-1.5 disabled:opacity-50"
          style={{ color: 'var(--app-text-soft)' }}
        >
          <Power size={13} />
          {disabled ? 'Aktifkan' : 'Nonaktifkan'}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => setConfirm('delete')}
          className="flex items-center gap-1.5 disabled:opacity-50"
          style={{ color: 'var(--app-danger)' }}
        >
          <Trash2 size={13} />
          Hapus
        </button>
      </div>

      <PartnerConfirmModals partner={partner} actions={actions} />
    </div>
  )
}

/** Satu baris tabel partner di desktop. */
function PartnerTableRow({
  partner,
  onEdit,
  onNotice,
  onChanged,
}: {
  partner: PartnerRow
  onEdit: () => void
  onNotice: (message: string) => void
  onChanged: () => Promise<void>
}) {
  const actions = usePartnerActions(partner, onNotice, onChanged)
  const { busy, setConfirm, disabled, resend, toggleDisabled } = actions
  const style = STATUS_STYLE[partner.status]

  return (
    <tr className="border-t align-middle" style={{ borderColor: 'var(--app-border)' }}>
      <td className="px-4 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <PartnerLogo
            name={partner.name}
            logoUrl={partner.logoUrl}
            size={36}
            shape="circle"
            initials={partnerInitials(partner.name)}
            className="pm-display text-xs"
          />
          <p className="truncate font-semibold" title={partner.name}>
            {partner.name}
          </p>
        </div>
      </td>
      <td className="px-4 py-3" style={{ color: 'var(--app-text-soft)' }}>
        <p className="truncate" title={partner.email}>
          {partner.email}
        </p>
      </td>
      <td className="pm-num whitespace-nowrap px-4 py-3">
        {partner.waNumber ? (
          formatPhoneNumber(partner.waNumber)
        ) : (
          <span style={{ color: 'var(--app-text-mute)' }}>—</span>
        )}
      </td>
      <td className="pm-num px-4 py-3 text-right font-bold">{partner.productCount}</td>
      <td className="pm-num px-4 py-3 text-right font-bold">{partner.eventCount}</td>
      <td className="whitespace-nowrap px-4 py-3" style={{ color: 'var(--app-text-soft)' }}>
        {formatDate(partner.createdAt)}
      </td>
      <td className="px-4 py-3">
        <span
          className="app-badge whitespace-nowrap"
          style={{ background: style.bg, color: style.fg }}
        >
          {STATUS_LABEL[partner.status]}
        </span>
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center justify-end gap-1">
          <IconAction label="Ubah" disabled={busy} onClick={onEdit}>
            <Pencil size={15} />
          </IconAction>
          {partner.status === 'diundang' && (
            <IconAction
              label={busy ? 'Mengirim…' : 'Kirim ulang undangan'}
              disabled={busy}
              onClick={() => void resend()}
            >
              <Mail size={15} />
            </IconAction>
          )}
          <IconAction
            label={disabled ? 'Aktifkan' : 'Nonaktifkan'}
            disabled={busy}
            onClick={() => (disabled ? void toggleDisabled() : setConfirm('disable'))}
          >
            <Power size={15} />
          </IconAction>
          <IconAction
            label="Hapus"
            disabled={busy}
            danger
            onClick={() => setConfirm('delete')}
          >
            <Trash2 size={15} />
          </IconAction>
        </div>
        <PartnerConfirmModals partner={partner} actions={actions} />
      </td>
    </tr>
  )
}

/** Tombol ikon di kolom aksi; labelnya jadi tooltip & nama aksesibel. */
function IconAction({
  label,
  disabled,
  danger = false,
  onClick,
  children,
}: {
  label: string
  disabled: boolean
  danger?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex size-9 items-center justify-center rounded-lg hover:bg-[var(--pm-tint)] disabled:opacity-50"
      style={{ color: danger ? 'var(--app-danger)' : 'var(--app-text-soft)' }}
    >
      {children}
    </button>
  )
}
