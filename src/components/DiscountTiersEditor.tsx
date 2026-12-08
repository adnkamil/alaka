import { Plus, Trash2 } from 'lucide-react'
import { MAX_DISCOUNT_TIERS } from '../lib/invoice-discount'
import type { DiscountTier } from '../lib/invoice-discount'
import RupiahInput from './ui/RupiahInput'
import { usePartnerT } from './PartnerI18n'

/** Isian satu jenjang. Nominal berupa string digit; kosong = belum diisi. */
export type TierDraft = {
  key: number
  minSubtotal: string
  type: DiscountTier['type']
  percent: string
  maxDiscount: string
  amount: string
}

let nextKey = 0
const newKey = () => (nextKey += 1)

export function tiersToDrafts(
  tiers: ReadonlyArray<DiscountTier>,
): Array<TierDraft> {
  return tiers.map((tier) => ({
    key: newKey(),
    minSubtotal: String(tier.minSubtotal),
    type: tier.type,
    percent: tier.type === 'percent' ? String(tier.percent) : '',
    maxDiscount:
      tier.type === 'percent' && tier.maxDiscount !== null
        ? String(tier.maxDiscount)
        : '',
    amount: tier.type === 'fixed' ? String(tier.amount) : '',
  }))
}

/** Isian → jenjang. Isian kosong jadi 0, lalu ditolak `validateDiscountTiers`. */
export function draftsToTiers(
  drafts: ReadonlyArray<TierDraft>,
): Array<DiscountTier> {
  return drafts.map((d) => {
    const minSubtotal = Number(d.minSubtotal) || 0
    return d.type === 'percent'
      ? {
          type: 'percent',
          minSubtotal,
          percent: Number(d.percent.replace(',', '.')) || 0,
          maxDiscount: d.maxDiscount === '' ? null : Number(d.maxDiscount),
        }
      : { type: 'fixed', minSubtotal, amount: Number(d.amount) || 0 }
  })
}

const inputClass = 'app-input pm-num font-normal'

/**
 * Daftar isian jenjang diskon tagihan (tanpa tombol simpan). Dipakai kartu
 * Diskon di halaman event dan form Buat / Ubah event.
 */
export default function DiscountTiersEditor({
  rows,
  onChange,
  errorIndex = null,
}: {
  rows: Array<TierDraft>
  onChange: (rows: Array<TierDraft>) => void
  /** Baris yang ditandai salah (urutan isian). */
  errorIndex?: number | null
}) {
  const s = usePartnerT().eventDetail.discount
  const update = (key: number, patch: Partial<TierDraft>) =>
    onChange(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)))

  return (
    <div className="flex flex-col gap-3">
      {rows.length === 0 ? (
        <p className="text-[13px]" style={{ color: 'var(--app-text-soft)' }}>
          {s.empty}
        </p>
      ) : (
        <ol className="flex flex-col gap-3">
          {rows.map((row, index) => (
            <li
              key={row.key}
              className="flex flex-col gap-3 rounded-xl border p-3"
              style={{
                borderColor:
                  errorIndex === index
                    ? 'var(--app-danger)'
                    : 'var(--app-border)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[13px] font-bold">
                  {s.tierHeading(index + 1)}
                </p>
                <button
                  type="button"
                  onClick={() =>
                    onChange(rows.filter((r) => r.key !== row.key))
                  }
                  aria-label={`${s.removeTier} ${index + 1}`}
                  className="flex h-9 w-9 items-center justify-center rounded-lg"
                  style={{ color: 'var(--app-danger)' }}
                >
                  <Trash2 size={16} />
                </button>
              </div>
              <label className="flex flex-col gap-1 text-[13px] font-semibold">
                {s.minSubtotal}
                <RupiahInput
                  value={row.minSubtotal}
                  onChange={(v) => update(row.key, { minSubtotal: v })}
                  className={inputClass}
                />
              </label>
              <div className="flex flex-col gap-1 text-[13px] font-semibold">
                <span id={`discount-type-${row.key}`}>{s.type}</span>
                <div
                  role="group"
                  aria-labelledby={`discount-type-${row.key}`}
                  className="grid grid-cols-2 gap-2"
                >
                  {(
                    [
                      ['percent', s.typePercent],
                      ['fixed', s.typeFixed],
                    ] as const
                  ).map(([type, label]) => {
                    const active = row.type === type
                    return (
                      <button
                        key={type}
                        type="button"
                        aria-pressed={active}
                        onClick={() => update(row.key, { type })}
                        className="min-h-10 rounded-xl border px-3 py-2 text-sm"
                        style={{
                          borderColor: active
                            ? 'var(--app-accent)'
                            : 'var(--app-border)',
                          color: active
                            ? 'var(--app-accent)'
                            : 'var(--app-text)',
                          fontWeight: active ? 700 : 400,
                        }}
                      >
                        {label}
                      </button>
                    )
                  })}
                </div>
              </div>
              {row.type === 'percent' ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="flex flex-col gap-1 text-[13px] font-semibold">
                    {s.percent}
                    <input
                      type="text"
                      inputMode="decimal"
                      value={row.percent}
                      onChange={(e) =>
                        update(row.key, {
                          percent: e.target.value
                            .replace(/[^\d.,]/g, '')
                            .slice(0, 5),
                        })
                      }
                      className={inputClass}
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-[13px] font-semibold">
                    {s.maxDiscount}
                    <RupiahInput
                      value={row.maxDiscount}
                      onChange={(v) => update(row.key, { maxDiscount: v })}
                      placeholder={s.maxDiscountNone}
                      className={inputClass}
                    />
                  </label>
                </div>
              ) : (
                <label className="flex flex-col gap-1 text-[13px] font-semibold">
                  {s.amount}
                  <RupiahInput
                    value={row.amount}
                    onChange={(v) => update(row.key, { amount: v })}
                    className={inputClass}
                  />
                </label>
              )}
            </li>
          ))}
        </ol>
      )}
      {rows.length < MAX_DISCOUNT_TIERS && (
        <button
          type="button"
          onClick={() =>
            onChange([
              ...rows,
              {
                key: newKey(),
                minSubtotal: '',
                type: 'percent',
                percent: '',
                maxDiscount: '',
                amount: '',
              },
            ])
          }
          className="app-btn-outline gap-1.5"
        >
          <Plus size={14} />
          {s.addTier}
        </button>
      )}
    </div>
  )
}
