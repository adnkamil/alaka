import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  RotateCw,
  X,
} from 'lucide-react'
import type { AutoStockCheck } from '../lib/use-auto-stock-check'
import { usePartnerT } from './PartnerI18n'

const buttonStyle = { minHeight: 40, fontSize: 13 } as const

/**
 * Tombol cek stok otomatis untuk toolbar tab "Menunggu dicek": status singkat
 * di kiri (progres, terhenti, gagal, selesai), tombol di kanan.
 */
export default function AutoStockCheckActions({
  check,
}: {
  check: AutoStockCheck
}) {
  const t = usePartnerT()
  const rv = t.review
  const percent =
    check.total > 0 ? Math.round((check.processed / check.total) * 100) : 0

  let statusNode: React.ReactNode = null
  if (check.busy) {
    statusNode = (
      <span className="flex items-center gap-2">
        <Loader2 size={15} className="animate-spin" style={{ color: 'var(--app-accent)' }} aria-hidden />
        <span className="pm-num whitespace-nowrap">
          {check.stopping ? rv.stopping : rv.checkingShort(check.processed, check.total)}
        </span>
        <span
          className="h-1.5 w-20 overflow-hidden rounded-full"
          style={{ background: 'var(--app-border)' }}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
        >
          <span
            className="block h-full rounded-full transition-all duration-500"
            style={{ width: `${percent}%`, background: 'var(--app-accent)' }}
          />
        </span>
      </span>
    )
  } else if (check.error) {
    statusNode = (
      <span
        className="flex min-w-0 items-center gap-1.5"
        style={{ color: 'var(--app-danger)' }}
        title={check.error}
      >
        <AlertTriangle size={15} className="shrink-0" aria-hidden />
        <span className="truncate">{check.error}</span>
      </span>
    )
  } else if (check.interrupted) {
    statusNode = (
      <span className="flex items-center gap-1.5" style={{ color: 'var(--app-warning)' }}>
        <AlertTriangle size={15} className="shrink-0" aria-hidden />
        <span className="pm-num whitespace-nowrap">
          {rv.interruptedShort(check.processed, check.total)}
        </span>
      </span>
    )
  } else if (check.finishedCount !== null && check.pending === 0) {
    statusNode = (
      <span className="flex items-center gap-1.5" style={{ color: 'var(--app-success)' }}>
        <CheckCircle2 size={15} className="shrink-0" aria-hidden />
        <span className="whitespace-nowrap">{rv.doneHint(check.finishedCount)}</span>
        <button
          type="button"
          onClick={check.dismiss}
          aria-label={t.common.close}
          className="grid size-7 place-items-center rounded-md hover:opacity-75"
          style={{ color: 'var(--app-text-soft)' }}
        >
          <X size={14} />
        </button>
      </span>
    )
  }

  return (
    <div className="flex w-full min-w-0 flex-wrap items-center justify-end gap-x-3 gap-y-2 sm:w-auto">
      <div role="status" aria-live="polite" className="min-w-0 text-[13px]">
        {statusNode}
      </div>
      {check.busy ? (
        <button
          type="button"
          className="app-btn-outline flex-1 whitespace-nowrap disabled:opacity-50 sm:flex-none"
          style={buttonStyle}
          disabled={check.stopping}
          onClick={() => void check.stop()}
        >
          {rv.stop}
        </button>
      ) : (
        <button
          type="button"
          className="app-btn-primary flex-1 gap-1.5 whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
          style={buttonStyle}
          disabled={check.pending === 0}
          onClick={() => void check.start()}
        >
          {check.error || check.interrupted ? (
            <>
              <RotateCw size={15} />
              {check.error ? rv.retry : rv.resume}
            </>
          ) : (
            rv.startAuto
          )}
        </button>
      )}
    </div>
  )
}
