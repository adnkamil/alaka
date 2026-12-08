import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { validateDiscountTiers } from '../lib/invoice-discount'
import {
  getPartnerDiscountTiers,
  setPartnerDiscountTiers,
} from '../lib/partner-discount-functions'
import DiscountTiersEditor, {
  draftsToTiers,
  tiersToDrafts,
} from './DiscountTiersEditor'
import type { TierDraft } from './DiscountTiersEditor'
import { usePartnerI18n } from './PartnerI18n'

/**
 * Jenjang diskon tagihan per event. Bebas diubah kapan saja; hanya berlaku
 * untuk tagihan yang dibuat sesudahnya.
 */
export default function PartnerDiscountSection({
  calendarEventId,
}: {
  calendarEventId: string
}) {
  const queryClient = useQueryClient()
  const { t, translateError, errorMessage } = usePartnerI18n()
  const s = t.eventDetail.discount
  const { data: saved } = useQuery({
    queryKey: ['partner-discount-tiers', calendarEventId],
    queryFn: () => getPartnerDiscountTiers({ data: { calendarEventId } }),
  })
  const [rows, setRows] = useState<Array<TierDraft>>([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{
    text: string
    error: boolean
    index: number | null
  } | null>(null)

  useEffect(() => {
    if (saved) setRows(tiersToDrafts(saved))
  }, [saved])

  async function save() {
    const tiers = draftsToTiers(rows)
    const problem = validateDiscountTiers(tiers)
    if (problem) {
      setMessage({
        text: translateError(problem.message),
        error: true,
        index: problem.index,
      })
      return
    }
    setBusy(true)
    setMessage(null)
    try {
      const next = await setPartnerDiscountTiers({
        data: { calendarEventId, tiers },
      })
      queryClient.setQueryData(
        ['partner-discount-tiers', calendarEventId],
        next,
      )
      setMessage({ text: s.saved, error: false, index: null })
    } catch (err) {
      setMessage({
        text: errorMessage(err, t.common.saveFailed),
        error: true,
        index: null,
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="app-card flex flex-col gap-4 p-5">
      <div>
        <p
          className="text-[11px] font-bold uppercase tracking-wide"
          style={{ color: 'var(--pm-gold)' }}
        >
          {s.title}
        </p>
        <p
          className="mt-1 text-[13px]"
          style={{ color: 'var(--app-text-soft)' }}
        >
          {s.intro}
        </p>
      </div>

      <DiscountTiersEditor
        rows={rows}
        onChange={(next) => {
          setMessage(null)
          setRows(next)
        }}
        errorIndex={message?.error ? message.index : null}
      />

      <button
        type="button"
        disabled={busy}
        onClick={() => void save()}
        className="app-btn-primary disabled:opacity-50"
      >
        {s.save}
      </button>
      {message && (
        <p
          role={message.error ? 'alert' : 'status'}
          className="text-[13px]"
          style={{
            color: message.error ? 'var(--app-danger)' : 'var(--app-success)',
          }}
        >
          {message.text}
        </p>
      )}
    </section>
  )
}
