import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Info } from 'lucide-react'

interface InfoTipProps {
  /** Nama untuk pembaca layar, mis. judul section yang dijelaskan. */
  label: string
  children: ReactNode
}

/**
 * Ikon info kecil di samping judul. Klik untuk membuka penjelasan,
 * klik di luar atau tekan Escape untuk menutup.
 */
export default function InfoTip({ label, children }: InfoTipProps) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLSpanElement>(null)
  const panelId = useId()

  useEffect(() => {
    if (!open) return
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <span ref={rootRef} className="relative inline-flex align-middle">
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors hover:bg-[var(--app-border)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--app-accent)]"
        style={{ color: open ? 'var(--app-accent)' : 'var(--app-text-soft)' }}
      >
        <Info size={16} aria-hidden />
      </button>
      {open && (
        <span
          id={panelId}
          role="note"
          className="absolute left-0 top-full z-30 mt-1.5 block w-[min(20rem,calc(100vw-3rem))] rounded-xl border p-3 text-xs font-normal leading-relaxed shadow-lg"
          style={{
            borderColor: 'var(--app-border)',
            background: 'var(--app-card)',
            color: 'var(--app-text)',
          }}
        >
          {children}
        </span>
      )}
    </span>
  )
}
