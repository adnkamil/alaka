import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Copy, RefreshCw } from 'lucide-react'
import {
  fetchPartnerJoinCode,
  regeneratePartnerJoinCode,
} from '../lib/partner-join-functions'
import { joinCodePath } from '../lib/join-code'
import { usePartnerI18n } from './PartnerI18n'
import ConfirmModal from './ui/ConfirmModal'
import Toast from './ui/Toast'

export const partnerJoinCodeQueryKey = (id: string) => ['partner-join-code', id]

/**
 * Baris "Kode gabung" di daftar Info event partner (dipasang sebagai anak
 * `EventInfoList`, jadi bentuknya `<div><dt/><dd/></div>`). Tombol salin
 * menyalin link `/gabung/<kode>` untuk dibagikan di grup WA; kodenya ikut
 * terisi otomatis saat link dibuka. Tombol putar membuat kode baru.
 */
export default function PartnerJoinCodeRow({ eventId }: { eventId: string }) {
  const { t, errorMessage } = usePartnerI18n()
  const j = t.eventDetail.join
  const queryClient = useQueryClient()
  const { data } = useQuery({
    queryKey: partnerJoinCodeQueryKey(eventId),
    queryFn: () => fetchPartnerJoinCode({ data: { id: eventId } }),
  })
  const [copied, setCopied] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  const code = data?.code ?? null

  async function copyLink() {
    if (!code) return
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}${joinCodePath(code)}`,
      )
      setCopied(true)
      setNotice(j.linkCopied)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // Clipboard ditolak browser: kodenya tetap terlihat dan bisa dipilih.
    }
  }

  async function regenerate() {
    setBusy(true)
    try {
      const next = await regeneratePartnerJoinCode({ data: { id: eventId } })
      queryClient.setQueryData(partnerJoinCodeQueryKey(eventId), next)
      setConfirm(false)
      setNotice(j.regenerated)
    } catch (err) {
      setNotice(errorMessage(err, j.regenerate))
    } finally {
      setBusy(false)
    }
  }

  const iconButton =
    'flex size-7 items-center justify-center rounded-full disabled:opacity-50'

  return (
    <div
      className="flex items-center justify-between gap-3 border-t py-2.5"
      style={{ borderColor: 'var(--app-border)' }}
    >
      <dt style={{ color: 'var(--app-text-soft)' }}>{j.codeTitle}</dt>
      <dd className="flex items-center gap-1">
        <span className="pm-num mr-1 select-all font-mono font-bold tracking-wider">
          {code ?? '········'}
        </span>
        <button
          type="button"
          disabled={!code}
          onClick={() => void copyLink()}
          aria-label={j.copyLink}
          title={j.copyLink}
          className={iconButton}
          style={{
            background: 'var(--app-accent-soft)',
            color: 'var(--app-accent)',
          }}
        >
          {copied ? <Check size={14} /> : <Copy size={14} />}
        </button>
        <button
          type="button"
          disabled={!code || busy}
          onClick={() => setConfirm(true)}
          aria-label={j.regenerate}
          title={j.regenerate}
          className={iconButton}
          style={{ color: 'var(--app-text-soft)' }}
        >
          <RefreshCw size={14} />
        </button>

        <ConfirmModal
          open={confirm}
          title={j.regenerateTitle}
          content={j.regenerateBody}
          okText={j.regenerate}
          cancelText={t.common.cancel}
          loading={busy}
          onOk={regenerate}
          onCancel={() => setConfirm(false)}
        />
        {notice && <Toast message={notice} onClose={() => setNotice(null)} />}
      </dd>
    </div>
  )
}
