import { Search } from 'lucide-react'
import { usePartnerT } from '../PartnerI18n'

interface PartnerTableToolbarProps {
  search: string
  onSearchChange: (value: string) => void
  placeholder?: string
  label?: string
  /** Filter tambahan (mis. dropdown status) di samping kolom cari. */
  filter?: React.ReactNode
  /**
   * Aksi untuk baris yang dipilih, di kanan. Selama ada, toolbar menempel di
   * atas layar desktop supaya aksinya tetap terlihat saat tabel di-scroll.
   */
  actions?: React.ReactNode
}

/**
 * Baris di atas tabel partner: kolom cari di kiri, aksi baris terpilih di
 * kanan. Paginasi ada di bawah tabel. Dipakai semua tabel partner supaya
 * tampilannya seragam.
 */
export default function PartnerTableToolbar({
  search,
  onSearchChange,
  placeholder,
  label,
  filter,
  actions,
}: PartnerTableToolbarProps) {
  const t = usePartnerT()
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 ${
        actions ? 'lg:sticky lg:top-[72px] lg:z-10 lg:-my-2 lg:py-2' : ''
      }`}
      style={actions ? { background: 'var(--app-bg)' } : undefined}
    >
      <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
        <div className="relative w-full max-w-[336px] sm:w-[336px]">
          <Search
            size={17}
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2"
            style={{ color: 'var(--app-text-soft)' }}
          />
          <input
            type="search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={placeholder ?? t.shell.tableSearch}
            aria-label={label ?? placeholder ?? t.shell.tableSearch}
            className="app-input pl-10"
            style={{ height: 42, borderRadius: 12 }}
          />
        </div>
        {filter}
      </div>
      {actions && (
        <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
          {actions}
        </div>
      )}
    </div>
  )
}
