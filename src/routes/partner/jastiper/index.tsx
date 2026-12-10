import { createFileRoute } from '@tanstack/react-router'
import PartnerJastiperList from '../../../components/PartnerJastiperList'
import { usePartnerT } from '../../../components/PartnerI18n'

export const Route = createFileRoute('/partner/jastiper/')({
  component: PartnerJastipersPage,
})

/** Menu Jastiper: semua jastiper yang pernah ikut event partner. */
function PartnerJastipersPage() {
  const t = usePartnerT()
  return (
    <main className="pm-wide flex flex-col gap-4 px-5 pb-8 pt-4 lg:gap-5">
      <header>
        <h1 className="pm-display text-[22px] leading-tight lg:text-[26px]">
          {t.jastiper.title}
        </h1>
        <p
          className="mt-1 text-[13px]"
          style={{ color: 'var(--app-text-soft)' }}
        >
          {t.jastiper.subtitle}
        </p>
      </header>
      <PartnerJastiperList />
    </main>
  )
}
