import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, ChevronRight, UserPlus, X } from 'lucide-react'
import {
  decidePartnerJoinRequest,
  fetchPartnerJoinRequests,
} from '../lib/partner-join-functions'
import { accountAge } from '../lib/join-code'
import type { PendingJoinRequest } from '../lib/join-code-queries'
import { useBackToClose } from '../lib/back-to-close'
import { formatPhoneNumber } from '../lib/format'
import { partnerEventParticipantsQuery } from '../lib/queries'
import { usePartnerI18n } from './PartnerI18n'
import ConfirmModal from './ui/ConfirmModal'
import Toast from './ui/Toast'

/**
 * Permintaan bergabung event partner. Di halaman cukup satu baris
 * pemberitahuan ("2 jastiper minta bergabung · Tinjau"); daftarnya dibuka di
 * modal. Tidak tampil kalau tidak ada permintaan.
 */
export default function PartnerJoinRequests({ eventId }: { eventId: string }) {
  const { t } = usePartnerI18n()
  const j = t.eventDetail.join
  const { data: requests = [] } = useQuery({
    queryKey: ['partner-join-requests', eventId],
    queryFn: () => fetchPartnerJoinRequests({ data: { id: eventId } }),
    refetchInterval: 30_000,
  })
  const [open, setOpen] = useState(false)
  // Di sini, bukan di modal: modal tertutup sendiri setelah permintaan
  // terakhir diputuskan, tapi pesannya tetap perlu tampil.
  const [notice, setNotice] = useState<string | null>(null)

  const toast = notice && (
    <Toast message={notice} onClose={() => setNotice(null)} />
  )
  if (requests.length === 0) return toast

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="app-card pa-focus flex w-full items-center gap-3 px-4 py-3 text-left"
      >
        <span className="app-icon-tile h-9 w-9 shrink-0">
          <UserPlus size={17} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold">
            {j.bannerTitle(requests.length)}
          </span>
          <span
            className="block truncate text-xs"
            style={{ color: 'var(--app-text-soft)' }}
          >
            {j.bannerHint}
          </span>
        </span>
        <span
          className="flex shrink-0 items-center gap-0.5 text-sm font-semibold"
          style={{ color: 'var(--app-accent)' }}
        >
          {j.review}
          <ChevronRight size={16} />
        </span>
      </button>

      {open && (
        <JoinRequestsModal
          eventId={eventId}
          requests={requests}
          onNotice={setNotice}
          onClose={() => setOpen(false)}
        />
      )}
      {toast}
    </>
  )
}

function JoinRequestsModal({
  eventId,
  requests,
  onNotice,
  onClose,
}: {
  eventId: string
  requests: Array<PendingJoinRequest>
  onNotice: (message: string) => void
  onClose: () => void
}) {
  const { t, intlLocale, errorMessage } = usePartnerI18n()
  const j = t.eventDetail.join
  const queryClient = useQueryClient()
  const queryKey = ['partner-join-requests', eventId]
  const [busyId, setBusyId] = useState<string | null>(null)
  const [rejecting, setRejecting] = useState<PendingJoinRequest | null>(null)

  useBackToClose(true, onClose)

  const relative = new Intl.RelativeTimeFormat(intlLocale, { numeric: 'auto' })
  const nameOf = (r: PendingJoinRequest) =>
    r.brandName?.trim() || t.eventDetail.noName

  async function decide(request: PendingJoinRequest, approve: boolean) {
    setBusyId(request.id)
    try {
      await decidePartnerJoinRequest({
        data: { requestId: request.id, approve },
      })
      onNotice(
        approve ? j.approved(nameOf(request)) : j.rejected(nameOf(request)),
      )
      setRejecting(null)
      if (requests.length === 1) onClose()
      await Promise.all([
        queryClient.invalidateQueries({ queryKey }),
        approve
          ? queryClient.invalidateQueries({
              queryKey: partnerEventParticipantsQuery(eventId).queryKey,
            })
          : null,
      ])
    } catch (err) {
      onNotice(errorMessage(err, approve ? j.approve : j.reject))
      // Mungkin sudah diputuskan di perangkat lain: muat ulang daftarnya.
      await queryClient.invalidateQueries({ queryKey })
    } finally {
      setBusyId(null)
    }
  }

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
        aria-labelledby="join-requests-title"
        className="relative z-10 flex max-h-[85vh] w-full max-w-[520px] flex-col rounded-2xl border shadow-2xl"
        style={{
          background: 'var(--app-card)',
          borderColor: 'var(--app-border)',
          color: 'var(--app-text)',
        }}
      >
        <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-5">
          <div>
            <h3
              id="join-requests-title"
              className="text-base font-bold leading-tight"
            >
              {j.requestsTitle} ({requests.length})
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

        <ul className="overflow-y-auto px-5 pb-3">
          {requests.map((r) => {
            const name = nameOf(r)
            const age = accountAge(new Date(r.brandCreatedAt), new Date())
            const isNew = age.unit === 'day'
            const disabled = busyId !== null
            return (
              <li
                key={r.id}
                className="flex items-start gap-3 border-t py-3"
                style={{ borderColor: 'var(--app-border)' }}
              >
                <span
                  aria-hidden
                  className="flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-bold"
                  style={{
                    background: 'var(--pm-tint)',
                    color: 'var(--pm-gold)',
                  }}
                >
                  {name.charAt(0).toUpperCase()}
                </span>

                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold">
                    <span className="truncate">{name}</span>
                    {isNew && (
                      <span
                        className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                        style={{
                          background: 'var(--app-danger-soft)',
                          color: 'var(--app-danger)',
                        }}
                      >
                        {j.newAccount}
                      </span>
                    )}
                  </p>
                  <p
                    className="pm-num mt-0.5 text-xs"
                    style={{ color: 'var(--app-text-soft)' }}
                  >
                    {r.waNumber ? `${formatPhoneNumber(r.waNumber)} · ` : ''}
                    {j.joinedAlaka(
                      relative.format(-age.value, age.unit),
                    )} · {j.partnerEventsMeta(r.partnerEventCount)}
                  </p>
                  {r.message && (
                    <p
                      className="mt-1 line-clamp-2 break-words text-xs italic"
                      style={{ color: 'var(--app-text)' }}
                      title={r.message}
                    >
                      “{r.message}”
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => setRejecting(r)}
                    aria-label={`${j.reject}: ${name}`}
                    title={j.reject}
                    className="flex size-9 items-center justify-center rounded-full border disabled:opacity-50"
                    style={{
                      borderColor: 'var(--app-border)',
                      color: 'var(--app-danger)',
                    }}
                  >
                    <X size={16} />
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => void decide(r, true)}
                    aria-label={`${j.approve}: ${name}`}
                    title={j.approve}
                    className="flex size-9 items-center justify-center rounded-full disabled:opacity-50"
                    style={{
                      background: 'var(--app-accent)',
                      color: 'var(--app-on-solid)',
                    }}
                  >
                    <Check size={16} />
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      </div>

      <ConfirmModal
        open={rejecting !== null}
        title={j.rejectTitle}
        content={rejecting ? j.rejectBody(nameOf(rejecting)) : undefined}
        okText={j.reject}
        cancelText={t.common.cancel}
        danger
        loading={rejecting !== null && busyId === rejecting.id}
        onOk={() => (rejecting ? decide(rejecting, false) : undefined)}
        onCancel={() => setRejecting(null)}
      />
    </div>
  )
}
