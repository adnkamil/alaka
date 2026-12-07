import { Link } from '@tanstack/react-router'
import { Package, TriangleAlert, Users } from 'lucide-react'
import { usePartnerT } from './PartnerI18n'

/** Banner shown when the event has no products picked yet. */
export function NoProductsAlert({ eventId }: { eventId: string }) {
  const d = usePartnerT().eventDetail
  return (
    <div
      role="status"
      className="flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:gap-4"
      style={{
        background: 'var(--app-warning-soft)',
        borderColor: 'color-mix(in oklab, var(--app-warning) 35%, transparent)',
      }}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <TriangleAlert
          size={20}
          aria-hidden
          className="mt-0.5 shrink-0"
          style={{ color: 'var(--app-warning)' }}
        />
        <div className="min-w-0">
          <p className="text-sm font-bold" style={{ color: 'var(--app-text)' }}>
            {d.noProductsTitle}
          </p>
          <p className="mt-0.5 text-[13px] leading-relaxed" style={{ color: 'var(--app-text-soft)' }}>
            {d.noProductsBody}
          </p>
        </div>
      </div>
      <Link
        to="/partner/event/produk/$id"
        params={{ id: eventId }}
        className="app-btn-primary shrink-0 gap-1.5 no-underline"
        style={{ minHeight: 40, fontSize: 13 }}
      >
        <Package size={15} />
        {d.addProducts}
      </Link>
    </div>
  )
}

/** Empty state for the jastiper list before anyone joins. */
export function NoJastiperState({
  eventId,
  hasProducts,
}: {
  eventId: string
  hasProducts: boolean
}) {
  const d = usePartnerT().eventDetail
  return (
    <div
      className="flex flex-col items-center rounded-2xl border border-dashed px-6 py-12 text-center"
      style={{ borderColor: 'var(--app-border)' }}
    >
      <div
        className="flex size-14 items-center justify-center rounded-full"
        style={{ background: 'var(--pm-tint)', color: 'var(--pm-gold)' }}
      >
        <Users size={26} aria-hidden />
      </div>
      <p className="pm-display mt-4 text-lg">{d.noJastiperTitle}</p>
      <p
        className="mt-1.5 max-w-sm text-[13px] leading-relaxed"
        style={{ color: 'var(--app-text-soft)' }}
      >
        {hasProducts ? d.noJastiperBody : d.noJastiperNeedsProducts}
      </p>
      {!hasProducts && (
        <Link
          to="/partner/event/produk/$id"
          params={{ id: eventId }}
          className="app-btn-outline mt-5 gap-1.5 no-underline"
          style={{ minHeight: 40, fontSize: 13 }}
        >
          <Package size={15} />
          {d.addProducts}
        </Link>
      )}
    </div>
  )
}
