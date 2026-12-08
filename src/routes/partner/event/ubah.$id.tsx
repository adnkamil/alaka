import { useState } from 'react'
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import { ArrowLeft } from 'lucide-react'
import PartnerEventForm from '../../../components/PartnerEventForm'
import { usePartnerT } from '../../../components/PartnerI18n'
import type {
  PartnerEventFormValue,
  PartnerEventSlotValue,
} from '../../../components/PartnerEventForm'
import { toWibLocal } from '../../../lib/event-slot'
import { updateOwnPartnerEvent } from '../../../lib/partner-event-functions'
import { getPartnerDiscountTiers } from '../../../lib/partner-discount-functions'
import { getPartnerSlotWindow } from '../../../lib/partner-slot-functions'
import { partnerEventQuery } from '../../../lib/queries'

/** Kunci sama dengan kartu Diskon di halaman event, jadi cache-nya dipakai bersama. */
const discountTiersQuery = (calendarEventId: string) => ({
  queryKey: ['partner-discount-tiers', calendarEventId],
  queryFn: () => getPartnerDiscountTiers({ data: { calendarEventId } }),
})

const slotWindowQuery = (calendarEventId: string) => ({
  queryKey: ['partner-slot-window', calendarEventId],
  queryFn: () => getPartnerSlotWindow({ data: { calendarEventId } }),
})

export const Route = createFileRoute('/partner/event/ubah/$id')({
  loader: ({ context, params }) =>
    Promise.all([
      context.queryClient.ensureQueryData(partnerEventQuery(params.id)),
      context.queryClient.ensureQueryData(discountTiersQuery(params.id)),
      context.queryClient.ensureQueryData(slotWindowQuery(params.id)),
    ]),
  component: EditPartnerEventPage,
})

function EditPartnerEventPage() {
  const { id } = Route.useParams()
  const { data: event } = useSuspenseQuery(partnerEventQuery(id))
  const { data: discountTiers } = useSuspenseQuery(discountTiersQuery(id))
  const { data: slotWindow } = useSuspenseQuery(slotWindowQuery(id))
  // Dikunci menurut jam buka yang tersimpan, sama dengan pemeriksaan server.
  const [minPurchaseLocked] = useState(
    () =>
      slotWindow.opensAt !== null &&
      new Date(slotWindow.opensAt).getTime() <= Date.now(),
  )
  const queryClient = useQueryClient()
  const navigate = Route.useNavigate()
  const t = usePartnerT()

  async function handleSubmit(
    value: PartnerEventFormValue,
    _productIds: Array<string>,
    slot?: PartnerEventSlotValue,
  ) {
    const { exhibitors: _exhibitors, ...fields } = value
    // `withSlot` selalu aktif di form ini, jadi slot selalu terisi.
    if (!slot) throw new Error('Isian slot tidak ada')
    await updateOwnPartnerEvent({ data: { id, ...fields, slot } })
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['partner-events'] }),
      queryClient.invalidateQueries({ queryKey: ['partner-event', id] }),
      queryClient.invalidateQueries({
        queryKey: ['partner-discount-tiers', id],
      }),
      queryClient.invalidateQueries({ queryKey: ['partner-slot-window', id] }),
      queryClient.invalidateQueries({ queryKey: ['partner-slot-queue', id] }),
      queryClient.invalidateQueries({ queryKey: ['calendar-events'] }),
    ])
    await navigate({ to: '/partner/event/$id', params: { id } })
  }

  return (
    <main className="pm-wide flex flex-col gap-4 px-5 pt-4">
      <header className="flex items-center gap-3 lg:hidden">
        <Link
          to="/partner/event/$id"
          params={{ id }}
          aria-label={t.common.back}
          className="-ml-1 flex size-8 items-center justify-center"
          style={{ color: 'var(--app-text)' }}
        >
          <ArrowLeft size={22} />
        </Link>
        <h1 className="pm-display text-[22px] leading-tight">
          {t.event.editTitle}
        </h1>
      </header>

      <PartnerEventForm
        title={t.event.editTitle}
        breadcrumb={t.event.editCrumb}
        cancelEventId={id}
        currentBannerSrc={event.bannerSrc}
        submitLabel={t.common.saveChanges}
        withSlot
        initialSlot={{
          opensAt: slotWindow.opensAt
            ? toWibLocal(new Date(slotWindow.opensAt))
            : '',
          closesAt: slotWindow.closesAt
            ? toWibLocal(new Date(slotWindow.closesAt))
            : '',
          minPurchase: slotWindow.minPurchase,
        }}
        minPurchaseLocked={minPurchaseLocked}
        initialValue={{
          name: event.name,
          location: event.location,
          eventDate: event.eventDate,
          endDate: event.endDate,
          isOnline: event.isOnline,
          description: event.description ?? '',
          catalogUrl: event.catalogUrl ?? '',
          discountTiers,
        }}
        onSubmit={handleSubmit}
      />
    </main>
  )
}
