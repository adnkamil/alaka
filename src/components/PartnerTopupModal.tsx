import { useState } from 'react'
import { Wallet, X } from 'lucide-react'
import { PARTNER_TOPUP_AMOUNTS } from '../lib/partner-credit'
import type { PartnerTopupAmount } from '../lib/partner-credit'
import { useBackToClose } from '../lib/back-to-close'
import { formatRupiah } from '../lib/partner-product-rules'
import { usePartnerI18n } from './PartnerI18n'

interface PartnerTopupModalProps {
  onClose: () => void
  /** Dipanggil dengan nominal terpilih; parent membuka popup Midtrans. */
  onPay: (amount: PartnerTopupAmount) => void
}

/**
 * Pilih nominal top up saldo kredit partner. Pembayarannya lewat popup
 * Midtrans Snap yang dibuka parent setelah modal ini ditutup.
 */
export default function PartnerTopupModal({ onClose, onPay }: PartnerTopupModalProps) {
  const { t } = usePartnerI18n()
  const cr = t.credit
  const [amount, setAmount] = useState<PartnerTopupAmount>(PARTNER_TOPUP_AMOUNTS[0])

  useBackToClose(true, onClose)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="partner-topup-title"
        className="relative z-10 max-h-[90vh] w-full max-w-[390px] overflow-y-auto rounded-2xl border p-5 shadow-2xl"
        style={{
          background: 'var(--app-card)',
          borderColor: 'var(--app-border)',
          color: 'var(--app-text)',
        }}
      >
        <div className="mb-4 flex items-start justify-between">
          <div className="flex items-center gap-3">
            <span className="app-icon-tile h-10 w-10">
              <Wallet size={18} />
            </span>
            <h3 id="partner-topup-title" className="text-base font-bold leading-tight">
              {cr.modalTitle}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1 hover:opacity-75"
            style={{ color: 'var(--app-text-mute)' }}
            aria-label={t.common.close}
          >
            <X size={18} />
          </button>
        </div>

        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            onPay(amount)
          }}
        >
          <fieldset>
            <legend className="mb-2 text-sm font-medium">{cr.amount}</legend>
            <div className="grid grid-cols-2 gap-2">
              {PARTNER_TOPUP_AMOUNTS.map((n) => {
                const active = n === amount
                return (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setAmount(n)}
                    className="pm-num rounded-xl border px-3 py-2.5 text-sm font-semibold"
                    style={{
                      borderColor: active ? 'var(--app-accent)' : 'var(--app-border)',
                      background: active ? 'var(--app-accent-soft)' : 'transparent',
                      color: active ? 'var(--app-accent)' : 'var(--app-text)',
                    }}
                  >
                    {formatRupiah(n)}
                  </button>
                )
              })}
            </div>
          </fieldset>

          <p className="text-xs" style={{ color: 'var(--app-text-soft)' }}>
            {cr.payNote}
          </p>

          <div className="mt-1 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2 text-xs font-semibold"
              style={{
                border: '1px solid var(--app-border)',
                background: 'transparent',
                color: 'var(--app-text-soft)',
              }}
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              className="pm-num rounded-xl px-4 py-2 text-xs font-semibold text-[var(--app-on-solid)] shadow-sm hover:opacity-90"
              style={{ background: 'var(--app-accent)' }}
            >
              {cr.pay(formatRupiah(amount))}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
