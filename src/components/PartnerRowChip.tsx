import type { PartnerBadgeTone } from '../lib/event-slot'

const TONE_STYLE: Record<
  PartnerBadgeTone | 'danger',
  { background: string; color: string }
> = {
  neutral: { background: 'var(--pm-muted)', color: 'var(--app-text-soft)' },
  info: { background: 'var(--app-info-soft)', color: 'var(--app-info)' },
  warn: { background: 'var(--app-warning-soft)', color: 'var(--app-warning)' },
  success: {
    background: 'var(--app-success-soft)',
    color: 'var(--app-success)',
  },
  danger: { background: 'var(--app-danger-soft)', color: 'var(--app-danger)' },
}

/** Warna titik untuk varian `dot`; abu-abu untuk netral supaya tidak ikut ramai. */
const DOT_COLOR: Record<PartnerBadgeTone | 'danger', string> = {
  neutral: 'var(--app-text-mute)',
  info: 'var(--app-info)',
  warn: 'var(--app-warning-mark)',
  success: 'var(--app-success)',
  danger: 'var(--app-danger)',
}

/**
 * Chip kecil status baris tabel: Cukup / Kurang 2 / Menunggu / Pengganti.
 * `pill` untuk status yang perlu perhatian; `dot` (titik + teks) untuk status
 * yang sekadar informasi, supaya tabel panjang tidak penuh blok warna.
 */
export default function PartnerRowChip({
  label,
  tone,
  variant = 'pill',
}: {
  label: string
  tone: PartnerBadgeTone | 'danger'
  variant?: 'pill' | 'dot'
}) {
  if (variant === 'dot') {
    return (
      <span
        className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium"
        style={{
          color:
            tone === 'neutral' ? 'var(--app-text-soft)' : 'var(--app-text)',
        }}
      >
        <span
          aria-hidden="true"
          className="size-1.5 shrink-0 rounded-full"
          style={{ background: DOT_COLOR[tone] }}
        />
        {label}
      </span>
    )
  }
  return (
    <span
      className="inline-flex items-center whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-semibold"
      style={TONE_STYLE[tone]}
    >
      {label}
    </span>
  )
}
