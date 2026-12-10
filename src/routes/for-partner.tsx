import { createFileRoute } from '@tanstack/react-router'
import PartnerLandingPage from '../components/PartnerLandingPage'

export const Route = createFileRoute('/for-partner')({
  head: () => ({
    meta: [
      { title: 'Program Partner ALAKA' },
      {
        name: 'description',
        content:
          'Hadirkan produk brand atau event kamu ke jaringan jastiper ALAKA: katalog, harga paket, dan rekap packing otomatis.',
      },
    ],
  }),
  component: PartnerLandingPage,
})
