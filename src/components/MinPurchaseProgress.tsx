import { useEffect, useRef } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getSubmitPreview } from '../lib/event-slot-functions'
import { formatRupiah } from '../lib/partner-product-rules'

/**
 * Progres minimal pembelian untuk submit pertama di event beralur slot.
 * Angkanya dari `getSubmitPreview`, sama dengan halaman Cek pesanan dan
 * pemeriksaan server saat submit. Tidak tampil kalau event tanpa minimal,
 * sudah pernah submit, atau slot sudah ditutup.
 *
 * `refreshKey`: ubah nilainya (mis. `dataUpdatedAt` data pesanan) supaya
 * total dihitung ulang setelah pesanan berubah.
 */
export default function MinPurchaseProgress({
  eventId,
  refreshKey,
  className = '',
}: {
  eventId: string
  refreshKey?: number
  className?: string
}) {
  const queryClient = useQueryClient()
  const { data: preview } = useQuery({
    queryKey: ['submit-preview', eventId],
    queryFn: () => getSubmitPreview({ data: { eventId } }),
    refetchInterval: 30_000,
  })

  const firstKey = useRef(refreshKey)
  useEffect(() => {
    if (refreshKey === firstKey.current) return
    firstKey.current = refreshKey
    void queryClient.invalidateQueries({
      queryKey: ['submit-preview', eventId],
    })
  }, [refreshKey, eventId, queryClient])

  if (
    !preview ||
    preview.minPurchase === null ||
    !preview.isFirstSubmit ||
    preview.phase === 'ditutup'
  ) {
    return null
  }

  const { minPurchase, total, shortfall } = preview
  const met = shortfall === 0
  const unpricedPcs = preview.unpriced.reduce((sum, row) => sum + row.qty, 0)

  return (
    <section className={`app-card p-4 ${className}`}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm" style={{ color: 'var(--app-text-soft)' }}>
          Minimal pembelian
        </span>
        <span className="text-sm font-semibold tabular-nums">
          {formatRupiah(total)} / {formatRupiah(minPurchase)}
        </span>
      </div>
      <div
        className="mt-2 h-2 overflow-hidden rounded-full"
        style={{ background: 'var(--app-border)' }}
        role="progressbar"
        aria-label="Minimal pembelian"
        aria-valuemin={0}
        aria-valuemax={minPurchase}
        aria-valuenow={Math.min(total, minPurchase)}
      >
        <div
          className="h-full rounded-full"
          style={{
            width: `${Math.min(100, (total / minPurchase) * 100)}%`,
            background: met ? 'var(--app-success)' : 'var(--app-warning)',
          }}
        />
      </div>
      <p className="mt-1.5 text-xs" style={{ color: 'var(--app-text-soft)' }}>
        {met
          ? 'Sudah memenuhi minimal untuk submit pertama.'
          : `Kurang ${formatRupiah(shortfall)} lagi sebelum bisa submit.`}{' '}
        Dihitung dari harga partner, paket dihitung sebagai paket.
      </p>
      {unpricedPcs > 0 && (
        <p className="mt-1.5 text-xs" style={{ color: 'var(--app-warning)' }}>
          {unpricedPcs} pcs tidak ada di katalog partner dan tidak ikut
          dihitung.
        </p>
      )}
    </section>
  )
}
