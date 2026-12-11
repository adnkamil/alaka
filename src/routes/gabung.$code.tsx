import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { CalendarDays, LinkIcon } from 'lucide-react'
import { resolveJoinCode } from '../lib/calendar-events-functions'
import { savePendingJoinCode } from '../lib/pending-join'
import { currentUserQuery } from '../lib/queries'

/**
 * Link gabung event partner yang dibagikan di grup WA: `/gabung/<kode>`.
 * Sudah login: langsung ke detail event dengan kode terisi. Belum login: kode
 * disimpan di perangkat, lalu setelah masuk/daftar jastiper dibawa ke sini
 * lagi (lihat `_app.tsx`).
 */
export const Route = createFileRoute('/gabung/$code')({
  component: JoinByCodePage,
})

type PageState =
  { kind: 'loading' } | { kind: 'login' } | { kind: 'invalid'; message: string }

function JoinByCodePage() {
  const { code } = Route.useParams()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [state, setState] = useState<PageState>({ kind: 'loading' })

  useEffect(() => {
    let cancelled = false
    // Lewat fungsi: lint tidak melihat `cancelled` berubah di cleanup.
    const isCancelled = () => cancelled
    async function run() {
      const user = await queryClient.ensureQueryData(currentUserQuery)
      if (isCancelled()) return
      if (!user) {
        queryClient.removeQueries({ queryKey: currentUserQuery.queryKey })
        savePendingJoinCode(code)
        setState({ kind: 'login' })
        return
      }
      try {
        const resolved = await resolveJoinCode({ data: { code } })
        if (isCancelled()) return
        await navigate({
          to: '/kalender/$eventId',
          params: { eventId: resolved.calendarEventId },
          search: { kode: resolved.code },
          replace: true,
        })
      } catch (err) {
        if (isCancelled()) return
        setState({
          kind: 'invalid',
          message:
            err instanceof Error ? err.message : 'Link ini tidak bisa dipakai.',
        })
      }
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [code, queryClient, navigate])

  return (
    <main className="app-shell mx-auto flex min-h-screen max-w-sm flex-col justify-center px-6 py-10 text-center">
      {state.kind === 'loading' && (
        <p className="text-sm" style={{ color: 'var(--app-text-soft)' }}>
          Membuka event...
        </p>
      )}

      {state.kind === 'login' && (
        <>
          <span className="app-icon-tile mx-auto mb-4 h-14 w-14">
            <CalendarDays size={26} />
          </span>
          <h1 className="mb-2 text-2xl font-bold">Kamu diundang ke event</h1>
          <p className="mb-6 text-sm" style={{ color: 'var(--app-text-soft)' }}>
            Masuk atau daftar akun jastiper ALAKA dulu. Setelah itu kamu
            langsung dibawa ke event ini.
          </p>
          <div className="flex flex-col gap-2">
            <Link to="/login" className="app-btn-primary h-12">
              Masuk
            </Link>
            <Link to="/register" className="app-btn-outline h-12">
              Daftar
            </Link>
          </div>
        </>
      )}

      {state.kind === 'invalid' && (
        <>
          <span className="app-icon-tile mx-auto mb-4 h-14 w-14">
            <LinkIcon size={26} />
          </span>
          <h1 className="mb-2 text-2xl font-bold">Link tidak bisa dipakai</h1>
          <p className="mb-6 text-sm" style={{ color: 'var(--app-text-soft)' }}>
            {state.message}
          </p>
          <Link to="/kalender" className="app-btn-outline h-12">
            Lihat event lain
          </Link>
        </>
      )}
    </main>
  )
}
