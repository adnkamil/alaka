import { useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useQuery, useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { Link, createFileRoute, useRouter } from '@tanstack/react-router'
import {
  ChevronRight,
  Copy,
  CreditCard,
  Globe,
  KeyRound,
  LogOut,
  Mail,
  MessageCircle,
  PencilLine,
  ShieldCheck,
  Store,
  Upload,
  Wallet,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import ChangePasswordModal from '../../components/ChangePasswordModal'
import PartnerLogo from '../../components/PartnerLogo'
import { usePartnerI18n, usePartnerT } from '../../components/PartnerI18n'
import InfoTip from '../../components/ui/InfoTip'
import Toast from '../../components/ui/Toast'
import { blobToDataUrl, fileToAvatarBlob } from '../../lib/avatar-image'
import { logoutPartner } from '../../lib/partner-functions'
import {
  changeOwnPartnerPassword,
  updateOwnPartnerLogo,
  updateOwnPartnerProfile,
} from '../../lib/partner-profile-functions'
import {
  BANK_ACCOUNT_NAME_MAX,
  BANK_NAME_MAX,
  PARTNER_NAME_MAX,
  normalizePartnerBankAccount,
  normalizePartnerProfile,
} from '../../lib/partner-profile-rules'
import { currentPartnerQuery } from '../../lib/queries'
import { fetchPartnerCreditOverview } from '../../lib/partner-credit-functions'
import { formatRupiah } from '../../lib/partner-product-rules'
import {
  PARTNER_LOCALES,
  PARTNER_LOCALE_LABELS,
} from '../../lib/partner-locale'

export const Route = createFileRoute('/partner/profil')({
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(currentPartnerQuery),
  component: PartnerProfilePage,
})

const soft = { color: 'var(--app-text-soft)' }

function PartnerProfilePage() {
  const { data: partner } = useSuspenseQuery(currentPartnerQuery)
  const t = usePartnerT()
  // Layout `/partner` sudah memastikan partner ada; ini cuma penyempit tipe.
  if (!partner) return null

  return (
    <main className="pm-wide flex flex-col gap-4 px-5 pt-4 lg:gap-5">
      <header>
        <h1 className="pm-display text-[22px] leading-tight lg:text-[26px]">
          {t.profile.title}
        </h1>
        <nav
          aria-label={t.shell.breadcrumb}
          className="mt-1 hidden items-center gap-2 text-[13px] lg:flex"
          style={soft}
        >
          <Link to="/partner" className="no-underline" style={{ color: 'inherit' }}>
            {t.shell.nav.dashboard}
          </Link>
          <span aria-hidden>/</span>
          <span aria-current="page">{t.profile.title}</span>
        </nav>
      </header>

      <div className="flex flex-col gap-4 lg:grid lg:max-w-[1100px] lg:grid-cols-[340px_minmax(0,1fr)] lg:items-start lg:gap-5">
        <div className="flex flex-col gap-4 lg:gap-5">
          <LogoCard name={partner.name} logoUrl={partner.logoUrl} />
          <CreditBalanceCard />
          <LanguageCard />
        </div>
        <ProfileForm
          initial={{
            name: partner.name,
            waNumber: partner.waNumber ?? '',
            bankName: partner.bankName ?? '',
            bankAccountNumber: partner.bankAccountNumber ?? '',
            bankAccountName: partner.bankAccountName ?? '',
          }}
          account={<AccountCard email={partner.email} />}
        />
      </div>

      {/* Di desktop tombol Keluar sudah ada di topbar. */}
      <div className="lg:hidden">
        <LogoutButton />
      </div>
    </main>
  )
}

/** Judul kartu: ikon aksen, judul, dan (opsional) penjelasan dalam tooltip. */
function CardTitle({
  icon: Icon,
  title,
  hint,
}: {
  icon: LucideIcon
  title: string
  hint?: string
}) {
  return (
    <div className="flex items-center gap-2.5">
      <Icon size={20} aria-hidden style={{ color: 'var(--app-accent)' }} />
      <h2 className="text-[15px] font-bold">{title}</h2>
      {hint && (
        <span className="-ml-1.5">
          <InfoTip label={title}>{hint}</InfoTip>
        </span>
      )}
    </div>
  )
}

/** Input dengan ikon/tombol di sisi kanan. */
function FieldWithTrail({
  label,
  trail,
  children,
  className = '',
}: {
  label: (id: string) => ReactNode
  trail: ReactNode
  children: (id: string) => ReactNode
  className?: string
}) {
  const id = useId()
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      {label(id)}
      <div className="relative">
        {children(id)}
        <span className="absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center">
          {trail}
        </span>
      </div>
    </div>
  )
}

function FieldLabel({ htmlFor, children }: { htmlFor: string; children: ReactNode }) {
  return (
    <label htmlFor={htmlFor} className="text-xs font-medium" style={soft}>
      {children}
    </label>
  )
}

function TrailIcon({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span className="flex h-9 w-9 items-center justify-center" style={soft}>
      <Icon size={18} aria-hidden />
    </span>
  )
}

/** Pilihan bahasa Partner Portal; disimpan di cookie (lihat partner-locale). */
function LanguageCard() {
  const { t, locale, setLocale } = usePartnerI18n()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function choose(next: (typeof PARTNER_LOCALES)[number]) {
    if (next === locale) return
    setError(null)
    setBusy(true)
    try {
      await setLocale(next)
    } catch {
      setError(t.shell.languageSaveFailed)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="app-card flex flex-col gap-4 p-5">
      <CardTitle icon={Globe} title={t.shell.language} hint={t.shell.languageHint} />
      <div
        role="group"
        aria-label={t.shell.language}
        className="grid grid-cols-2 gap-1 rounded-xl border p-1"
        style={{ borderColor: 'var(--app-border)', background: 'var(--pm-tint)' }}
      >
        {PARTNER_LOCALES.map((option) => {
          const active = option === locale
          return (
            <button
              key={option}
              type="button"
              lang={option}
              aria-pressed={active}
              disabled={busy}
              onClick={() => void choose(option)}
              className="min-h-[40px] rounded-lg px-3 text-sm disabled:opacity-60"
              style={{
                background: active ? 'var(--app-accent)' : 'transparent',
                color: active ? 'var(--app-on-solid)' : 'var(--app-text)',
                fontWeight: active ? 700 : 500,
              }}
            >
              {PARTNER_LOCALE_LABELS[option]}
            </button>
          )
        })}
      </div>
      {error && (
        <p className="text-xs" style={{ color: 'var(--app-danger)' }}>
          {error}
        </p>
      )}
    </section>
  )
}

/** Keluar dari Partner Portal (sebelumnya ada di header global partner). */
function LogoutButton() {
  const queryClient = useQueryClient()
  const router = useRouter()
  const t = usePartnerT()

  async function handleLogout() {
    await logoutPartner()
    queryClient.clear()
    await router.navigate({ to: '/login' })
  }

  return (
    <button
      type="button"
      onClick={handleLogout}
      className="app-btn-outline w-full"
      style={{ color: 'var(--app-accent)' }}
    >
      <LogOut size={16} />
      {t.profile.logout}
    </button>
  )
}

type ProfileValues = {
  name: string
  waNumber: string
  bankName: string
  bankAccountNumber: string
  bankAccountName: string
}

/**
 * Kolom kanan: Data partner, Akun & keamanan, Rekening, lalu tombol simpan.
 * Kartu akun punya modal ber-`<form>` sendiri, jadi tidak boleh berada di
 * dalam `<form>` ini; input dihubungkan lewat atribut `form`.
 */
function ProfileForm({
  initial,
  account,
}: {
  initial: ProfileValues
  account: ReactNode
}) {
  const queryClient = useQueryClient()
  const router = useRouter()
  const formId = useId()
  const [saved, setSaved] = useState(initial)
  const [values, setValues] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const { t, translateError, errorMessage } = usePartnerI18n()

  const dirty = (Object.keys(values) as Array<keyof ProfileValues>).some(
    (k) => values[k] !== saved[k],
  )
  const set = (key: keyof ProfileValues) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setValues((v) => ({ ...v, [key]: e.target.value }))

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)

    const checked = normalizePartnerProfile({
      name: values.name,
      waNumber: values.waNumber,
    })
    if (!checked.ok) {
      setError(translateError(checked.error))
      return
    }
    const bank = normalizePartnerBankAccount(values)
    if (!bank.ok) {
      setError(translateError(bank.error))
      return
    }

    setSaving(true)
    try {
      await updateOwnPartnerProfile({ data: values })
      // Nama baru tampil di header (konteks route) dan di etalase jastiper.
      await queryClient.invalidateQueries({ queryKey: ['current-partner'] })
      await queryClient.invalidateQueries({ queryKey: ['calendar-event'] })
      await router.invalidate()
      const next = {
        name: checked.value.name,
        waNumber: checked.value.waNumber ?? '',
        bankName: bank.value.bankName ?? '',
        bankAccountNumber: bank.value.bankAccountNumber ?? '',
        bankAccountName: bank.value.bankAccountName ?? '',
      }
      setSaved(next)
      setValues(next)
      setNotice(t.profile.profileSaved)
    } catch (err) {
      setError(errorMessage(err, t.profile.profileSaveFailed))
    } finally {
      setSaving(false)
    }
  }

  async function copyAccountNumber() {
    try {
      await navigator.clipboard.writeText(values.bankAccountNumber)
      setNotice(t.profile.accountNumberCopied)
    } catch {
      // Clipboard ditolak browser; nomor tetap bisa disalin manual.
    }
  }

  return (
    <div className="flex flex-col gap-4 lg:gap-5">
      <section className="app-card flex flex-col gap-4 p-5">
        <CardTitle
          icon={Store}
          title={t.profile.partnerData}
          hint={`${t.profile.partnerDataHint} ${t.profile.partnerNameHint}`}
        />
        <div className="flex flex-col gap-4 lg:grid lg:grid-cols-2">
          <FieldWithTrail
            label={(id) => <FieldLabel htmlFor={id}>{t.profile.partnerName}</FieldLabel>}
            trail={<TrailIcon icon={PencilLine} />}
          >
            {(id) => (
              <input
                id={id}
                form={formId}
                required
                maxLength={PARTNER_NAME_MAX}
                value={values.name}
                onChange={set('name')}
                className="app-input pr-11"
              />
            )}
          </FieldWithTrail>
          <FieldWithTrail
            label={(id) => <FieldLabel htmlFor={id}>{t.profile.whatsapp}</FieldLabel>}
            trail={<TrailIcon icon={MessageCircle} />}
          >
            {(id) => (
              <input
                id={id}
                form={formId}
                type="tel"
                inputMode="tel"
                value={values.waNumber}
                onChange={set('waNumber')}
                className="app-input pr-11"
                placeholder="08xxxxxxxxxx"
              />
            )}
          </FieldWithTrail>
        </div>
      </section>

      {account}

      <section className="app-card flex flex-col gap-4 p-5">
        <CardTitle
          icon={CreditCard}
          title={t.profile.bankSection}
          hint={t.profile.bankSectionHint}
        />
        <div className="flex flex-col gap-4 lg:grid lg:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <FieldLabel htmlFor={`${formId}-bank`}>{t.profile.bankName}</FieldLabel>
            <input
              id={`${formId}-bank`}
              form={formId}
              maxLength={BANK_NAME_MAX}
              value={values.bankName}
              onChange={set('bankName')}
              className="app-input"
              placeholder={t.profile.bankNamePlaceholder}
            />
          </div>
          <FieldWithTrail
            label={(id) => (
              <FieldLabel htmlFor={id}>{t.profile.bankAccountNumber}</FieldLabel>
            )}
            trail={
              values.bankAccountNumber && (
                <button
                  type="button"
                  onClick={() => void copyAccountNumber()}
                  aria-label={t.profile.copyAccountNumber}
                  title={t.profile.copyAccountNumber}
                  className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-[var(--pm-tint)]"
                  style={soft}
                >
                  <Copy size={17} aria-hidden />
                </button>
              )
            }
          >
            {(id) => (
              <input
                id={id}
                form={formId}
                inputMode="numeric"
                value={values.bankAccountNumber}
                onChange={set('bankAccountNumber')}
                className="app-input pr-11"
                placeholder={t.profile.bankAccountNumberPlaceholder}
              />
            )}
          </FieldWithTrail>
          <div className="flex flex-col gap-1.5 lg:col-span-2">
            <FieldLabel htmlFor={`${formId}-holder`}>
              {t.profile.bankAccountName}
            </FieldLabel>
            <input
              id={`${formId}-holder`}
              form={formId}
              maxLength={BANK_ACCOUNT_NAME_MAX}
              value={values.bankAccountName}
              onChange={set('bankAccountName')}
              className="app-input"
              placeholder={t.profile.bankAccountNamePlaceholder}
            />
          </div>
        </div>
      </section>

      <form
        id={formId}
        onSubmit={handleSubmit}
        className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-end"
      >
        {error && (
          <p className="text-sm lg:mr-auto" style={{ color: 'var(--app-danger)' }}>
            {error}
          </p>
        )}
        <button type="submit" disabled={saving} className="app-btn-primary lg:px-8">
          {saving ? t.common.saving : t.common.saveChanges}
        </button>
        <button
          type="button"
          disabled={saving || !dirty}
          onClick={() => {
            setValues(saved)
            setError(null)
          }}
          className="min-h-[44px] rounded-xl px-4 text-sm font-semibold hover:bg-[var(--pm-tint)] disabled:opacity-50"
          style={{ color: 'var(--app-accent)' }}
        >
          {t.common.cancel}
        </button>
      </form>
      {notice && <Toast message={notice} onClose={() => setNotice(null)} />}
    </div>
  )
}

/** Saldo kredit; tautan ke /partner/saldo untuk top up dan riwayat. */
function CreditBalanceCard() {
  const t = usePartnerT()
  const { data } = useQuery({
    queryKey: ['partner-credit'],
    queryFn: () => fetchPartnerCreditOverview(),
  })
  const balance = data ? Number(data.balance) : null
  return (
    <section className="app-card flex flex-col gap-3 p-5">
      <CardTitle icon={Wallet} title={t.profile.credit} hint={t.profile.creditHint} />
      <p
        className="pm-num text-[26px] font-bold leading-tight"
        style={{
          color: balance !== null && balance < 0 ? 'var(--app-danger)' : 'var(--app-text)',
        }}
      >
        {balance === null ? '…' : formatRupiah(balance)}
      </p>
      <div className="border-t" style={{ borderColor: 'var(--app-border)' }} />
      <Link
        to="/partner/saldo"
        className="flex items-center justify-between text-sm font-medium no-underline"
        style={{ color: 'inherit' }}
      >
        {t.profile.creditDetail}
        <ChevronRight size={18} style={{ color: 'var(--app-text-mute)' }} />
      </Link>
    </section>
  )
}

function AccountCard({ email }: { email: string }) {
  const [changing, setChanging] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const { t, errorMessage } = usePartnerI18n()

  async function handleChangePassword(value: {
    currentPassword: string
    newPassword: string
  }) {
    try {
      await changeOwnPartnerPassword({ data: value })
    } catch (err) {
      throw new Error(errorMessage(err, t.profile.changePasswordFailed))
    }
    setChanging(false)
    setNotice(t.profile.passwordChanged)
  }

  return (
    <section className="app-card flex flex-col gap-4 p-5">
      <CardTitle icon={ShieldCheck} title={t.profile.accountSecurity} />

      <div className="flex items-center gap-3">
        <Mail size={20} aria-hidden className="shrink-0" style={soft} />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium" style={soft}>
            {t.profile.loginEmail}
          </p>
          <p className="truncate text-sm font-medium">{email}</p>
        </div>
        <InfoTip label={t.profile.loginEmail}>{t.profile.loginEmailHint}</InfoTip>
      </div>

      <div className="border-t" style={{ borderColor: 'var(--app-border)' }} />

      <div className="flex items-center gap-3">
        <KeyRound size={20} aria-hidden className="shrink-0" style={soft} />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium" style={soft}>
            {t.profile.password}
          </p>
          <p className="text-sm font-bold tracking-[0.2em]" aria-hidden>
            ••••••••
          </p>
        </div>
        <button
          type="button"
          onClick={() => setChanging(true)}
          className="shrink-0 rounded-lg px-2 py-1.5 text-sm font-semibold hover:bg-[var(--pm-tint)]"
          style={{ color: 'var(--app-accent)' }}
        >
          {t.profile.passwordHint}
        </button>
      </div>

      {changing && (
        <ChangePasswordModal
          title={t.profile.changePassword}
          submitLabel={t.profile.changePassword}
          text={t.profile.passwordModal}
          onClose={() => setChanging(false)}
          onSubmit={handleChangePassword}
        />
      )}
      {notice && <Toast message={notice} onClose={() => setNotice(null)} />}
    </section>
  )
}

function LogoCard({ name, logoUrl }: { name: string; logoUrl: string | null }) {
  const queryClient = useQueryClient()
  const router = useRouter()
  const fileInput = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const { t, errorMessage } = usePartnerI18n()

  async function refresh() {
    // Logo baru tampil di header (konteks route) dan di etalase jastiper.
    await queryClient.invalidateQueries({ queryKey: ['current-partner'] })
    await queryClient.invalidateQueries({ queryKey: ['calendar-event'] })
    await router.invalidate()
  }

  async function handlePick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    // Reset supaya memilih berkas yang sama dua kali tetap memicu onChange.
    e.target.value = ''
    if (!file) return
    setError(null)
    setBusy(true)
    try {
      const blob = await fileToAvatarBlob(file)
      await updateOwnPartnerLogo({
        data: { action: 'replace', dataUrl: await blobToDataUrl(blob) },
      })
      await refresh()
      setNotice(t.profile.logoSaved)
    } catch (err) {
      setError(errorMessage(err, t.profile.logoProcessFailed))
    } finally {
      setBusy(false)
    }
  }

  async function handleRemove() {
    setError(null)
    setBusy(true)
    try {
      await updateOwnPartnerLogo({ data: { action: 'remove' } })
      await refresh()
      setNotice(t.profile.logoRemoved)
    } catch (err) {
      setError(errorMessage(err, t.profile.logoRemoveFailed))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="app-card flex flex-col items-center gap-3 p-6 text-center">
      <div
        className="rounded-full p-1.5"
        style={{ background: 'var(--app-accent-soft)' }}
      >
        <PartnerLogo name={name} logoUrl={logoUrl} size={112} shape="circle" />
      </div>
      <div className="flex flex-col items-center">
        <div className="flex items-center">
          {/* Penyeimbang ikon info supaya judul tepat di tengah. */}
          <span className="w-7" aria-hidden />
          <h2 className="text-[15px] font-bold">{t.profile.logo}</h2>
          <InfoTip label={t.profile.logo}>{t.profile.logoHint}</InfoTip>
        </div>
        <p className="max-w-full truncate text-[13px]" style={soft}>
          {name}
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => fileInput.current?.click()}
          className="flex min-h-[40px] items-center gap-2 rounded-xl border px-4 text-[13px] font-semibold hover:bg-[var(--app-accent-soft)] disabled:opacity-60"
          style={{ borderColor: 'var(--app-accent)', color: 'var(--app-accent)' }}
        >
          <Upload size={15} aria-hidden />
          {busy
            ? t.common.processing
            : logoUrl
              ? t.profile.logoChange
              : t.profile.logoUpload}
        </button>
        {logoUrl && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleRemove()}
            className="min-h-[40px] rounded-xl px-3 text-[13px] font-semibold hover:bg-[var(--app-danger-soft)] disabled:opacity-50"
            style={{ color: 'var(--app-danger)' }}
          >
            {t.common.delete}
          </button>
        )}
      </div>
      {error && (
        <p className="text-xs" style={{ color: 'var(--app-danger)' }}>
          {error}
        </p>
      )}
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handlePick}
      />
      {notice && <Toast message={notice} onClose={() => setNotice(null)} />}
    </section>
  )
}
