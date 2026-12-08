import { Fragment, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import { ChevronLeft, Pencil, Search, X } from 'lucide-react'
import FilterSelect from '../../../components/ui/FilterSelect'
import {
  adjustPartnerCredit,
  fetchAdminPartnerCredits,
} from '../../../lib/admin-partner-credit-functions'
import type { AdminPartnerCreditRow } from '../../../lib/admin-partner-credit-functions'
import { getErrorMessage } from '../../../lib/error-message'
import { CREDIT_ADJUSTMENT_NOTE_MAX } from '../../../lib/partner-credit'
import { formatRupiah } from '../../../lib/partner-product-rules'

export const Route = createFileRoute('/admin/partner/saldo')({
  component: AdminPartnerCreditPage,
})

const CREDITS_KEY = 'admin-partner-credits'

/**
 * Saldo kredit semua partner + koreksi manual. Top up masuk otomatis lewat
 * Midtrans; riwayatnya ada di halaman Transaksi.
 */
function AdminPartnerCreditPage() {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<BalanceFilter>('all')
  const [adjustingId, setAdjustingId] = useState<string | null>(null)
  const { data: rows = [], isLoading, error } = useQuery({
    queryKey: [CREDITS_KEY],
    queryFn: () => fetchAdminPartnerCredits(),
  })
  const owingCount = rows.filter((r) => r.balance < 0).length
  const q = search.trim().toLowerCase()
  const visible = rows.filter(
    (r) =>
      (filter === 'all' || r.balance < 0) &&
      (!q || r.name.toLowerCase().includes(q) || r.email.toLowerCase().includes(q)),
  )
  const toggleAdjust = (id: string) => setAdjustingId((current) => (current === id ? null : id))

  return (
    <main className="pm-wide flex flex-col gap-4 px-4 pb-6 pt-6">
      <header>
        <Link
          to="/admin/partner"
          className="mb-2 inline-flex items-center gap-1 text-xs font-semibold no-underline"
          style={{ color: 'var(--app-text-soft)' }}
        >
          <ChevronLeft size={14} />
          Kelola Partner
        </Link>
        <h1 className="pm-display text-[22px] leading-tight lg:text-[26px]">Saldo Kredit Partner</h1>
        <p className="mt-1 text-xs" style={{ color: 'var(--app-text-soft)' }}>
          Saldo dipakai membayar biaya admin ALAKA saat tagihan partner lunas. Persen biaya
          admin diatur di Pengaturan. Riwayat top up ada di{' '}
          <Link to="/admin/transaksi" className="font-semibold">
            Transaksi
          </Link>
          .
        </p>
      </header>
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
            placeholder="Cari nama atau email partner"
            aria-label="Cari nama atau email partner"
            className="app-input pl-10"
            style={{ height: 42, borderRadius: 12 }}
          />
        </div>
        <FilterSelect<BalanceFilter>
          label="Saldo"
          value={filter}
          options={[
            { value: 'all', label: `Semua (${rows.length})` },
            {
              value: 'owing',
              label: `Menunggak (${owingCount})`,
              disabled: owingCount === 0 && filter !== 'owing',
            },
          ]}
          onChange={setFilter}
        />
      </div>

      {error && (
        <p role="alert" className="text-sm" style={{ color: 'var(--app-danger)' }}>
          {getErrorMessage(error, 'Gagal memuat saldo partner')}
        </p>
      )}
      {isLoading && (
        <p className="py-6 text-center text-sm" style={{ color: 'var(--app-text-soft)' }}>
          Memuat…
        </p>
      )}
      {!isLoading && !error && visible.length === 0 && (
        <p className="app-card px-4 py-6 text-center text-sm" style={{ color: 'var(--app-text-soft)' }}>
          {rows.length === 0 ? 'Belum ada partner.' : 'Tidak ada partner yang cocok.'}
        </p>
      )}

      {visible.length > 0 && (
        <>
          <div className="flex flex-col gap-3 lg:hidden">
            {visible.map((row) => (
              <article key={row.id} className="app-card flex flex-col gap-3 p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-bold">{row.name}</p>
                    <p className="truncate text-xs" style={{ color: 'var(--app-text-soft)' }}>
                      {row.email}
                    </p>
                  </div>
                  <BalanceAmount balance={row.balance} className="text-base" />
                </div>
                {adjustingId === row.id ? (
                  <AdjustForm partner={row} onDone={() => setAdjustingId(null)} />
                ) : (
                  <button
                    type="button"
                    className="app-icon-action self-end"
                    aria-label={`Koreksi saldo ${row.name}`}
                    title="Koreksi saldo"
                    onClick={() => setAdjustingId(row.id)}
                  >
                    <Pencil size={17} aria-hidden />
                  </button>
                )}
              </article>
            ))}
          </div>

          <div className="app-card hidden overflow-x-auto p-0 lg:block">
            <table className="w-full min-w-[720px] table-fixed text-[13px]">
              <colgroup>
                <col />
                <col className="w-[300px]" />
                <col className="w-[160px]" />
                <col className="w-[140px]" />
              </colgroup>
              <thead style={{ background: 'var(--pm-tint)' }}>
                <tr>
                  {(
                    [
                      ['Partner', 'left'],
                      ['Email', 'left'],
                      ['Saldo', 'right'],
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
                {visible.map((row) => (
                  <Fragment key={row.id}>
                    <tr className="border-t align-middle" style={{ borderColor: 'var(--app-border)' }}>
                      <td className="px-4 py-3">
                        <p className="truncate font-semibold" title={row.name}>
                          {row.name}
                        </p>
                      </td>
                      <td className="px-4 py-3" style={{ color: 'var(--app-text-soft)' }}>
                        <p className="truncate" title={row.email}>
                          {row.email}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <BalanceAmount balance={row.balance} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          className="app-icon-action"
                          aria-expanded={adjustingId === row.id}
                          aria-label={`${adjustingId === row.id ? 'Tutup koreksi' : 'Koreksi saldo'} ${row.name}`}
                          title={adjustingId === row.id ? 'Tutup' : 'Koreksi saldo'}
                          onClick={() => toggleAdjust(row.id)}
                        >
                          {adjustingId === row.id ? (
                            <X size={16} aria-hidden />
                          ) : (
                            <Pencil size={16} aria-hidden />
                          )}
                        </button>
                      </td>
                    </tr>
                    {adjustingId === row.id && (
                      <tr>
                        <td colSpan={4} className="px-4 pb-4">
                          <div className="ml-auto max-w-md">
                            <AdjustForm partner={row} onDone={() => setAdjustingId(null)} />
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </main>
  )
}

type BalanceFilter = 'all' | 'owing'

/** Saldo partner; minus = tunggakan, ditandai merah. */
function BalanceAmount({ balance, className = '' }: { balance: number; className?: string }) {
  return (
    <span className={`shrink-0 text-right ${className}`}>
      <span
        className="pm-num block whitespace-nowrap font-bold"
        style={{ color: balance < 0 ? 'var(--app-danger)' : 'var(--app-text)' }}
      >
        {formatRupiah(balance)}
      </span>
      {balance < 0 && (
        <span className="block text-[11px] font-semibold" style={{ color: 'var(--app-danger)' }}>
          Menunggak
        </span>
      )}
    </span>
  )
}

function AdjustForm({
  partner,
  onDone,
}: {
  partner: AdminPartnerCreditRow
  onDone: () => void
}) {
  const queryClient = useQueryClient()
  const [direction, setDirection] = useState<'add' | 'subtract'>('add')
  const [digits, setDigits] = useState('')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSave() {
    const value = Number(digits)
    if (!digits || !Number.isSafeInteger(value) || value <= 0) {
      setError('Isi nominal koreksi.')
      return
    }
    if (!note.trim()) {
      setError('Catatan koreksi wajib diisi.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      await adjustPartnerCredit({
        data: {
          partnerId: partner.id,
          amount: direction === 'add' ? value : -value,
          note: note.trim(),
        },
      })
      await queryClient.invalidateQueries({ queryKey: [CREDITS_KEY] })
      onDone()
    } catch (err) {
      setError(getErrorMessage(err, 'Gagal menyimpan koreksi'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl p-3" style={{ background: 'var(--app-accent-soft)' }}>
      <div className="flex gap-2" role="radiogroup" aria-label="Arah koreksi">
        {(
          [
            ['add', 'Tambah saldo'],
            ['subtract', 'Kurangi saldo'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={direction === key}
            onClick={() => setDirection(key)}
            className="rounded-xl border px-3 py-1.5 text-xs font-semibold"
            style={{
              borderColor: direction === key ? 'var(--app-accent)' : 'var(--app-border)',
              background: direction === key ? 'var(--app-card)' : 'transparent',
              color: direction === key ? 'var(--app-accent)' : 'var(--app-text-soft)',
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div
        className="flex items-center overflow-hidden rounded-xl border"
        style={{ borderColor: 'var(--app-border)', background: 'var(--app-card)' }}
      >
        <span className="shrink-0 px-3 text-sm" style={{ color: 'var(--app-text-soft)' }}>
          Rp
        </span>
        <input
          autoFocus
          inputMode="numeric"
          aria-label="Nominal koreksi"
          value={digits ? Number(digits).toLocaleString('id-ID') : ''}
          onChange={(e) => setDigits(e.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, ''))}
          className="app-input min-w-0 flex-1 border-0 pl-0"
          placeholder="10.000"
        />
      </div>
      <input
        className="app-input"
        aria-label="Catatan koreksi"
        value={note}
        maxLength={CREDIT_ADJUSTMENT_NOTE_MAX}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Catatan (wajib), mis. transfer dobel 12 Nov"
      />
      {error && (
        <p role="alert" className="text-xs" style={{ color: 'var(--app-danger)' }}>
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          disabled={saving}
          onClick={onDone}
          className="app-btn-outline text-xs"
        >
          Batal
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="app-btn-primary text-xs"
        >
          {saving ? 'Menyimpan…' : 'Simpan koreksi'}
        </button>
      </div>
    </div>
  )
}
