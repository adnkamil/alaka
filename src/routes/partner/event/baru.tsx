import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { Link, createFileRoute } from '@tanstack/react-router'
import { ArrowLeft } from 'lucide-react'
import PartnerEventForm from '../../../components/PartnerEventForm'
import { usePartnerT } from '../../../components/PartnerI18n'
import type {
  PartnerEventFormValue,
  PartnerEventSlotValue,
} from '../../../components/PartnerEventForm'
import { createPartnerEvent } from '../../../lib/partner-event-functions'
import { setPartnerEventProducts } from '../../../lib/partner-event-product-functions'
import { partnerProductsQuery } from '../../../lib/queries'
import { todayIsoDateInAppTimeZone } from '../../../lib/timezone'

export const Route = createFileRoute('/partner/event/baru')({
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(partnerProductsQuery),
  component: NewPartnerEventPage,
})

function NewPartnerEventPage() {
  const queryClient = useQueryClient()
  const navigate = Route.useNavigate()
  const { data: products } = useSuspenseQuery(partnerProductsQuery)
  const t = usePartnerT()

  async function handleSubmit(
    value: PartnerEventFormValue,
    productIds: Array<string>,
    slot?: PartnerEventSlotValue,
  ) {
    // `exhibitors` tidak dikirim: diisi server dengan nama partner.
    const { exhibitors: _exhibitors, banner, ...fields } = value
    const { id } = await createPartnerEvent({
      data: {
        ...fields,
        // Event baru belum punya banner, jadi hanya "upload" yang relevan.
        banner: banner?.type === 'upload' ? banner : undefined,
        slot,
      },
    })
    // Produk event dipilih di form, jadi disimpan setelah event terbuat.
    if (productIds.length > 0) {
      await setPartnerEventProducts({ data: { id, productIds } })
    }
    // Cache jastiper ikut dibuang supaya event baru langsung terlihat di sana.
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['partner-events'] }),
      queryClient.invalidateQueries({
        queryKey: ['partner-event-products', id],
      }),
      queryClient.invalidateQueries({ queryKey: ['calendar-events'] }),
    ])
    await navigate({ to: '/partner/event/$id', params: { id } })
  }

  return (
    <main className="pm-wide flex flex-col gap-4 px-5 pt-4">
      <header className="flex items-center gap-3 lg:hidden">
        <Link
          to="/partner/event"
          aria-label={t.common.back}
          className="-ml-1 flex size-8 items-center justify-center"
          style={{ color: 'var(--app-text)' }}
        >
          <ArrowLeft size={22} />
        </Link>
        <h1 className="pm-display text-[22px] leading-tight">
          {t.event.createTitle}
        </h1>
      </header>

      <PartnerEventForm
        title={t.event.createTitle}
        breadcrumb={t.event.createCrumb}
        submitLabel={t.event.createSubmit}
        products={products}
        withSlot
        initialValue={{
          name: '',
          location: '',
          eventDate: todayIsoDateInAppTimeZone(),
          endDate: null,
          isOnline: false,
          description: '',
          catalogUrl: '',
          discountTiers: [],
        }}
        onSubmit={handleSubmit}
      />
    </main>
  )
}
