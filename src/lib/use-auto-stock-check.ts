import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  getAutoStockCheckStatus,
  runAutoStockCheckStep,
  startAutoStockCheck,
  stopAutoStockCheck,
} from './stock-check-functions'
import { usePartnerT } from '../components/PartnerI18n'

/**
 * Cek stok otomatis untuk satu event. Browser memanggil satu putaran
 * pengecekan berulang sampai selesai, jadi hook ini dipasang di halaman event
 * (bukan di tab), supaya pengecekan tetap jalan saat partner pindah tab.
 */
export function useAutoStockCheck(calendarEventId: string) {
  const queryClient = useQueryClient()
  const rv = usePartnerT().review
  const stockKey = ['auto-stock-check', calendarEventId]

  const stockQuery = useQuery({
    queryKey: stockKey,
    queryFn: () => getAutoStockCheckStatus({ data: { calendarEventId } }),
    refetchInterval: (q) =>
      q.state.data?.run?.status === 'running' ? 2_000 : false,
  })

  const [looping, setLooping] = useState(false)
  const [stopping, setStopping] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** Jumlah pengajuan yang baru selesai dicek di sesi ini, untuk pesan sukses. */
  const [finishedCount, setFinishedCount] = useState<number | null>(null)
  const stock = stockQuery.data
  const status = stock?.run?.status ?? null
  const stale = stock?.isStale ?? false
  // Run yang macet (heartbeat basi) tidak dihitung sedang jalan.
  const busy = looping || (status === 'running' && !stale)
  const pending = stock?.pendingCount ?? 0

  useEffect(() => {
    if (!busy) setStopping(false)
  }, [busy])

  const dismiss = () => {
    setFinishedCount(null)
    setError(null)
  }
  // Pesan sukses hilang sendiri setelah beberapa detik.
  useEffect(() => {
    if (finishedCount === null || pending > 0 || error) return
    const timer = setTimeout(dismiss, 6_000)
    return () => clearTimeout(timer)
  }, [finishedCount, pending, error])

  // Segarkan daftar & jumlah per tab di halaman event supaya baris langsung
  // pindah tab tanpa menunggu polling.
  const refreshSubmissions = () =>
    Promise.all(
      [
        'partner-submissions',
        'partner-submit-list',
        'partner-event-revenue',
        'partner-jastiper-detail',
      ].map((key) =>
        queryClient.invalidateQueries({ queryKey: [key, calendarEventId] }),
      ),
    )

  async function start() {
    setLooping(true)
    setError(null)
    setFinishedCount(null)
    try {
      queryClient.setQueryData(
        stockKey,
        await startAutoStockCheck({ data: { calendarEventId } }),
      )
      // Setiap putaran berhenti sendiri sebelum batas waktu. Ulangi sampai
      // selesai, dihentikan partner, atau gagal.
      for (;;) {
        const next = await runAutoStockCheckStep({ data: { calendarEventId } })
        queryClient.setQueryData(stockKey, next)
        void refreshSubmissions()
        if (next.run?.status !== 'running') {
          if (next.run?.status === 'done') setFinishedCount(next.run.total)
          break
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : rv.stoppedByError)
    } finally {
      setLooping(false)
      void queryClient.invalidateQueries({ queryKey: stockKey })
      void refreshSubmissions()
    }
  }

  async function stop() {
    setStopping(true)
    try {
      queryClient.setQueryData(
        stockKey,
        await stopAutoStockCheck({ data: { calendarEventId } }),
      )
    } catch (err) {
      setStopping(false)
      setError(err instanceof Error ? err.message : rv.stopFailed)
    }
  }

  return {
    busy,
    stopping,
    /** Berhenti di tengah (dijeda, atau macet) dan masih ada yang menunggu. */
    interrupted: !busy && (status === 'paused' || stale) && pending > 0,
    processed: stock?.run?.processed ?? 0,
    total: stock?.run?.total ?? 0,
    pending,
    error,
    finishedCount,
    start,
    stop,
    dismiss,
  }
}

export type AutoStockCheck = ReturnType<typeof useAutoStockCheck>
