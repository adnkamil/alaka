import { useEffect, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useBackToClose } from '../lib/back-to-close'
import { JOIN_REQUEST_MESSAGE_MAX } from '../lib/join-code'

type Props = {
  eventName: string
  organizerName: string | null
  hasWaNumber: boolean
  canEditWaNumber: boolean
  onConfirm: (message: string) => Promise<void>
  onClose: () => void
}

/**
 * Bottom sheet "Minta bergabung" untuk event partner, bagi jastiper yang
 * belum punya kode. Partner melihat nama brand, nomor WA, umur akun, dan
 * riwayat event partnernya, lalu menyetujui atau menolak.
 */
export default function RequestJoinSheet({
  eventName,
  organizerName,
  hasWaNumber,
  canEditWaNumber,
  onConfirm,
  onClose,
}: Props) {
  const [message, setMessage] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useBackToClose(true, onClose)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmitting) onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose, isSubmitting])

  async function handleConfirm() {
    setError(null)
    setIsSubmitting(true)
    try {
      await onConfirm(message.trim())
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengirim permintaan')
      setIsSubmitting(false)
    }
  }

  const organizer = organizerName ?? 'Partner'

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <div
        className="absolute inset-0 bg-black/50"
        onClick={() => {
          if (!isSubmitting) onClose()
        }}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Minta bergabung"
        className="relative w-full max-w-lg rounded-t-3xl px-5 pt-3"
        style={{
          background: 'var(--app-bg)',
          color: 'var(--app-text)',
          paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))',
        }}
      >
        <div
          className="mx-auto mb-4 h-1 w-10 rounded-full"
          style={{ background: 'var(--app-border)' }}
        />

        <h2 className="text-lg font-bold">Minta bergabung</h2>
        <p className="mt-2 text-sm" style={{ color: 'var(--app-text-soft)' }}>
          {organizer} akan melihat nama brand, nomor WhatsApp, dan riwayat
          eventmu di ALAKA, lalu memutuskan apakah kamu bisa ikut{' '}
          <strong style={{ color: 'var(--app-text)' }}>{eventName}</strong>.
        </p>

        <label className="mt-4 flex flex-col gap-1.5 text-sm font-medium">
          Pesan untuk partner (opsional)
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            disabled={isSubmitting}
            maxLength={JOIN_REQUEST_MESSAGE_MAX}
            rows={3}
            placeholder="Mis. Halo kak, saya jastip dari Bandung"
            className="app-input min-h-[88px] resize-none py-2.5"
          />
        </label>

        {!hasWaNumber && (
          <p
            role="alert"
            className="mt-4 rounded-xl px-3 py-2.5 text-sm"
            style={{
              background: 'var(--app-danger-soft)',
              color: 'var(--app-danger)',
            }}
          >
            {canEditWaNumber ? (
              <>
                Isi nomor WhatsApp brand dulu supaya partner bisa menghubungimu.{' '}
                <Link to="/profil" className="font-semibold underline">
                  Buka Profil
                </Link>
              </>
            ) : (
              'Nomor WhatsApp brand belum diisi. Minta pemilik brand mengisinya di Profil.'
            )}
          </p>
        )}

        {error && (
          <p className="mt-3 text-sm" style={{ color: 'var(--app-danger)' }}>
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={() => void handleConfirm()}
          disabled={isSubmitting || !hasWaNumber}
          className="app-btn-primary mt-5 h-12 w-full disabled:opacity-50"
        >
          {isSubmitting ? 'Mengirim...' : 'Kirim permintaan'}
        </button>
        <button
          type="button"
          onClick={onClose}
          disabled={isSubmitting}
          className="mt-2 h-12 w-full text-sm font-semibold disabled:opacity-50"
          style={{ color: 'var(--app-text)' }}
        >
          Batal
        </button>
      </div>
    </div>
  )
}
