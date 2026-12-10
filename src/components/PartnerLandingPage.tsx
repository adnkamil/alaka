import { useId, useState } from 'react'
import { Link } from '@tanstack/react-router'
import {
  ArrowRight,
  BadgePercent,
  CalendarDays,
  Check,
  CheckCircle2,
  ClipboardList,
  MapPin,
  MessageCircle,
  Package,
  Store,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { buildWhatsAppLink } from '../lib/format'
import { formatRupiah } from '../lib/partner-product-rules'
import {
  SampleNote,
  SectionHeading,
  ShowcaseRow,
  SiteFooter,
  SiteHeader,
  mockCard,
} from './LandingPage'

/**
 * Halaman promosi `/for-partner`: dipakai untuk pitching ke calon partner
 * (brand / penyelenggara event). Publik, tanpa login. Bahasa visual dan
 * komponen bersama dengan landing jastiper (`LandingPage.tsx`, `design.md`).
 *
 * Semua klaim fitur mengacu ke Partner Portal di `prd.md` 4.21. Tidak ada
 * angka pengguna di halaman ini; mockup berisi data contoh.
 */

/**
 * Nomor WhatsApp tim ALAKA untuk calon partner (format lokal, mis.
 * `08123456789`). Kosong = tombol "Hubungi kami" disembunyikan.
 */
const PARTNER_CONTACT_WA = '085128038341' as string
const PARTNER_CONTACT_MESSAGE =
  'Halo ALAKA, saya tertarik menjadi partner. Boleh tahu lebih lanjut?'

/** Syarat komersial partner (ditampilkan di banner, manfaat, dan FAQ). */
const ADMIN_FEE_PERCENT = 1
const PROMO_FREE_QUOTA = 100_000_000
const PROMO_LABEL = 'Rp100 juta'

const NAV = [
  { href: '#manfaat', label: 'Manfaat' },
  { href: '#fitur', label: 'Fitur' },
  { href: '#dashboard', label: 'Dashboard' },
  { href: '#cara-kerja', label: 'Cara kerja' },
  { href: '#faq', label: 'FAQ' },
]

const BENEFITS: Array<{
  icon: LucideIcon
  title: string
  body: string
}> = [
  {
    icon: Users,
    title: 'Jaringan jastiper siap pakai',
    body: 'Event kamu tampil di kalender ALAKA dan bisa diikuti jastiper dengan satu tombol.',
  },
  {
    icon: Store,
    title: 'Katalog rapi, satu sumber',
    body: 'Produk, varian, foto, dan harga disusun sekali. Jastiper tidak lagi bertanya lewat chat satu per satu.',
  },
  {
    icon: Package,
    title: 'Harga paket otomatis',
    body: 'Atur paket seperti 3 pcs Rp100.000. Jastiper memilihnya langsung saat mencatat pesanan.',
  },
  {
    icon: ClipboardList,
    title: 'Rekap packing otomatis',
    body: 'Jumlah pesanan dijumlah per produk, ukuran, dan variasi. Tidak perlu rekap manual dari banyak chat.',
  },
  {
    icon: MessageCircle,
    title: 'Kontak jastiper langsung',
    body: 'Lihat brand yang ikut event beserta nomor WhatsApp mereka.',
  },
  {
    icon: Wallet,
    title: `Biaya admin hanya ${ADMIN_FEE_PERCENT}%`,
    body: `Dipotong per penjualan produk, tanpa biaya langganan. Gratis untuk transaksi ${PROMO_LABEL} pertama.`,
  },
]

const STEPS = [
  {
    title: 'Terima undangan',
    body: 'Tim ALAKA membuat akun partner dan mengirim undangan ke email kamu. Kamu tinggal membuat kata sandi.',
  },
  {
    title: 'Isi katalog dan paket',
    body: 'Tambah produk beserta varian dan harga, lalu atur aturan paket.',
  },
  {
    title: 'Buat event',
    body: 'Isi nama, tanggal, lokasi, banner, dan pilih sampai 6 produk unggulan.',
  },
  {
    title: 'Pantau dan siapkan',
    body: 'Lihat jastiper yang bergabung dan pakai rekap packing untuk menyiapkan pesanan.',
  },
]

const FAQ = [
  {
    q: 'Berapa biaya untuk partner?',
    a: `Tidak ada biaya langganan. ALAKA mengenakan biaya admin ${ADMIN_FEE_PERCENT}% dari setiap penjualan produk. Selama promo, transaksi ${PROMO_LABEL} pertama bebas biaya admin.`,
  },
  {
    q: 'Bagaimana cara mendapat akun?',
    a: 'Akun partner dibuat oleh tim ALAKA, tidak ada daftar mandiri. Kamu menerima undangan lewat email dan membuat kata sandi sendiri.',
  },
  {
    q: 'Data apa dari jastiper yang bisa saya lihat?',
    a: 'Nama brand, nomor WhatsApp, dan jumlah pesanan untuk produk kamu di event yang diikuti. Rekap menampilkan qty per produk dan per jastiper.',
  },
  {
    q: 'Apakah katalog PDF harus diunggah ke ALAKA?',
    a: 'Tidak. Cukup tempel link katalog (misalnya Google Drive) di event. Produk yang dipesan tetap lewat katalog produk di ALAKA.',
  },
]

function contactHref(): string | null {
  return PARTNER_CONTACT_WA
    ? buildWhatsAppLink(PARTNER_CONTACT_WA, PARTNER_CONTACT_MESSAGE)
    : null
}

export default function PartnerLandingPage() {
  const contact = contactHref()

  return (
    <div
      className="lp min-h-screen overflow-x-clip"
      style={{ background: 'var(--app-card)', color: 'var(--app-text)' }}
    >
      <SiteHeader
        navLinks={NAV}
        actions={
          <>
            <Link to="/login" className="lp-btn lp-btn-sm lp-btn-outline">
              Masuk partner
            </Link>
            {contact && (
              <a
                href={contact}
                target="_blank"
                rel="noreferrer"
                className="lp-btn lp-btn-sm lp-btn-primary"
              >
                Hubungi kami
              </a>
            )}
          </>
        }
      />

      <main>
        <PromoBanner />

        {/* ── Hero ───────────────────────────────────────────── */}
        <section className="relative">
          <div
            aria-hidden
            className="lp-capsule -right-24 top-6 h-32 w-[26rem] rotate-[-28deg] sm:h-40 sm:w-[34rem]"
            style={{ background: 'var(--app-accent-soft)' }}
          />
          <div className="relative mx-auto grid max-w-[1100px] items-center gap-14 px-4 pb-24 pt-10 sm:pt-14 lg:grid-cols-2 lg:gap-12 lg:pb-32 lg:pt-20">
            <div>
              <p
                className="mb-3 text-sm font-bold uppercase tracking-[0.1em]"
                style={{ color: 'var(--app-accent-strong)' }}
              >
                Program partner ALAKA
              </p>
              <h1 className="mb-5 text-[2rem] font-extrabold leading-[1.2] tracking-[-0.01em] text-balance md:text-[2.5rem]">
                Hadirkan produk brand kamu ke{' '}
                <span style={{ color: 'var(--app-accent)' }}>
                  jaringan jastiper
                </span>
                .
              </h1>
              <p
                className="mb-8 max-w-lg text-base leading-relaxed"
                style={{ color: 'var(--app-text-soft)' }}
              >
                Pamerkan katalog, buat event di kalender, dan terima pesanan
                dari jastiper dengan harga paket yang sudah kamu tetapkan. Rekap
                pesanan tersusun otomatis.
              </p>
              <div className="flex flex-col gap-3 sm:flex-row">
                {contact ? (
                  <a
                    href={contact}
                    target="_blank"
                    rel="noreferrer"
                    className="lp-btn lp-btn-primary lp-btn-glow"
                  >
                    Hubungi kami
                    <ArrowRight size={18} aria-hidden />
                  </a>
                ) : (
                  <a
                    href="#cara-kerja"
                    className="lp-btn lp-btn-primary lp-btn-glow"
                  >
                    Lihat cara kerja
                    <ArrowRight size={18} aria-hidden />
                  </a>
                )}
                <a href="#fitur" className="lp-btn lp-btn-outline">
                  Lihat fitur
                </a>
              </div>
              <ul
                className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm"
                style={{ color: 'var(--app-text-soft)' }}
              >
                {[
                  `Bebas biaya admin ${PROMO_LABEL} pertama`,
                  'Tanpa biaya langganan',
                ].map((t) => (
                  <li key={t} className="flex items-center gap-1.5">
                    <CheckCircle2
                      size={16}
                      aria-hidden
                      style={{ color: 'var(--app-accent)' }}
                    />
                    {t}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <PartnerEventMockup />
              <SampleNote className="mt-10 text-center lg:text-left" />
            </div>
          </div>
        </section>

        {/* ── Manfaat ────────────────────────────────────────── */}
        <section
          id="manfaat"
          className="scroll-mt-20 py-[60px] lg:py-24"
          style={{ background: 'var(--app-bg)' }}
        >
          <div className="mx-auto max-w-[1100px] px-4">
            <SectionHeading
              eyebrow="Manfaat"
              title="Lebih sedikit chat, lebih banyak pesanan yang rapi"
              body="ALAKA menghubungkan kamu dengan jastiper dan merapikan alur pesanan dari katalog sampai packing."
            />
            <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:gap-10">
              {BENEFITS.map((b) => {
                const Icon = b.icon
                return (
                  <li
                    key={b.title}
                    className="lp-card lp-card-hover flex flex-col p-6 sm:p-8"
                  >
                    <div className="mb-5 flex items-center gap-5">
                      <Icon
                        size={52}
                        strokeWidth={1.25}
                        aria-hidden
                        className="flex-shrink-0"
                        style={{ color: 'var(--app-accent)' }}
                      />
                      <h3 className="text-xl font-bold leading-snug text-balance">
                        {b.title}
                      </h3>
                    </div>
                    <p
                      className="text-base leading-relaxed"
                      style={{ color: 'var(--app-text-soft)' }}
                    >
                      {b.body}
                    </p>
                  </li>
                )
              })}
            </ul>
          </div>
        </section>

        {/* ── Fitur ──────────────────────────────────────────── */}
        <section id="fitur" className="scroll-mt-20 py-[60px] lg:py-24">
          <div className="mx-auto flex max-w-[1100px] flex-col gap-[60px] px-4 lg:gap-24">
            <ShowcaseRow
              eyebrow="Katalog dan paket"
              title="Susun produk, varian, dan harga paket sekali saja"
              body="Unggah produk lengkap dengan foto, ukuran, dan variasi. Buat aturan paket seperti 3 pcs Rp100.000, lalu jastiper tinggal memilihnya saat mencatat pesanan."
              points={[
                'Varian ukuran dan variasi dengan harga sendiri',
                'Aturan paket mix-and-match',
                'Produk bisa dinonaktifkan tanpa dihapus',
              ]}
              visual={<PartnerCatalogMockup />}
            />
            <ShowcaseRow
              reverse
              eyebrow="Event di kalender"
              title="Event kamu tampil ke semua jastiper"
              body="Buat event dengan banner, lokasi, tanggal, dan link katalog. Pilih sampai 6 produk unggulan, lalu lihat siapa saja yang bergabung."
              points={[
                'Online atau offline',
                'Daftar jastiper beserta WhatsApp',
                'Buka kembali atau akhiri event kapan saja',
              ]}
              visual={<PartnerEventMockup compact />}
            />
            <ShowcaseRow
              eyebrow="Rekap pesanan"
              title="Tahu persis apa yang harus disiapkan"
              body="Rekap packing menjumlahkan pesanan per produk, ukuran, dan variasi, lengkap dengan rincian tiap jastiper."
              points={[
                'Daftar packing otomatis',
                'Rincian qty per jastiper',
                'Filter satuan atau per paket',
              ]}
              visual={<PartnerPicklistMockup />}
            />
          </div>
        </section>

        {/* ── Dashboard ──────────────────────────────────────── */}
        <section
          id="dashboard"
          className="scroll-mt-20 py-[60px] lg:py-24"
          style={{ background: 'var(--app-bg)' }}
        >
          <div className="mx-auto max-w-[1100px] px-4">
            <SectionHeading
              eyebrow="Dashboard"
              title="Pantau penjualan dari satu layar"
              body="Penjualan, pesanan, jastiper paling aktif, produk terlaris, sampai sisa kuota promo biaya admin."
            />
            <PartnerDashboardMockup />
            <SampleNote className="mt-6 text-center" />
          </div>
        </section>

        {/* ── Cara kerja ─────────────────────────────────────── */}
        <section id="cara-kerja" className="scroll-mt-20 py-[60px] lg:py-24">
          <div className="mx-auto max-w-[1100px] px-4">
            <SectionHeading
              eyebrow="Cara kerja"
              title="Empat langkah dari undangan sampai packing"
            />
            <ol className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((s, i) => (
                <li key={s.title} className="lp-card p-6">
                  <span
                    className="mb-4 flex h-10 w-10 items-center justify-center rounded-full text-base font-extrabold"
                    style={{
                      background: 'var(--app-accent-soft)',
                      color: 'var(--app-accent-strong)',
                    }}
                  >
                    {i + 1}
                  </span>
                  <h3 className="mb-1.5 text-lg font-bold">{s.title}</h3>
                  <p
                    className="text-sm leading-relaxed"
                    style={{ color: 'var(--app-text-soft)' }}
                  >
                    {s.body}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ── FAQ ────────────────────────────────────────────── */}
        <section id="faq" className="scroll-mt-20 py-[60px] lg:py-24">
          <div className="mx-auto max-w-[760px] px-4">
            <SectionHeading
              eyebrow="FAQ"
              title="Pertanyaan yang sering muncul"
            />
            <div className="flex flex-col gap-3">
              {FAQ.map((f) => (
                <details
                  key={f.q}
                  className="lp-card group p-5 open:bg-[var(--app-bg)]"
                >
                  <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 font-bold">
                    {f.q}
                    <span
                      aria-hidden
                      className="text-xl transition-transform duration-200 group-open:rotate-45"
                      style={{ color: 'var(--app-accent)' }}
                    >
                      +
                    </span>
                  </summary>
                  <p
                    className="mt-2 text-sm leading-relaxed"
                    style={{ color: 'var(--app-text-soft)' }}
                  >
                    {f.a}
                  </p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* ── CTA penutup ────────────────────────────────────── */}
        <section className="pb-[60px] lg:pb-24">
          <div className="mx-auto max-w-[1100px] px-4">
            <div
              className="lp-onaccent relative overflow-hidden rounded-[32px] px-6 py-14 text-center sm:px-12"
              style={{
                background:
                  'linear-gradient(120deg, var(--app-accent) 0%, var(--app-accent-strong) 100%)',
                color: 'var(--lp-on-accent)',
              }}
            >
              <div
                aria-hidden
                className="lp-capsule -right-16 top-6 h-16 w-72 rotate-[-28deg]"
                style={{
                  background:
                    'color-mix(in oklab, var(--lp-on-accent) 12%, transparent)',
                }}
              />
              <div className="relative">
                <h2 className="mb-3 text-[1.625rem] font-bold leading-[1.2] md:text-[2rem]">
                  Siap jangkau lebih banyak jastiper?
                </h2>
                <p className="mx-auto mb-8 max-w-md">
                  Hubungi tim ALAKA untuk membuat akun partner. Transaksi{' '}
                  {PROMO_LABEL} pertama bebas biaya admin.
                </p>
                <div className="flex flex-col justify-center gap-3 sm:flex-row">
                  {contact && (
                    <a
                      href={contact}
                      target="_blank"
                      rel="noreferrer"
                      className="lp-btn lp-btn-light"
                    >
                      Hubungi kami
                    </a>
                  )}
                  <Link to="/login" className="lp-btn lp-btn-ghost-light">
                    Sudah punya akun? Masuk
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter
        navTitle="Halaman"
        navLinks={[...NAV, { href: '/', label: 'Untuk jastiper' }]}
        about="ALAKA menghubungkan brand dan penyelenggara event dengan jaringan jastiper, dari katalog sampai rekap packing."
      />
    </div>
  )
}

/* ── Banner promo ──────────────────────────────────────────────────── */

function PromoBanner() {
  const glass: React.CSSProperties = {
    background: 'color-mix(in oklab, #fff 16%, transparent)',
    border: '1px solid color-mix(in oklab, #fff 30%, transparent)',
    boxShadow: '0 12px 30px -12px rgba(60, 20, 10, 0.45)',
    backdropFilter: 'blur(6px)',
  }
  return (
    <section className="px-4 pt-6 sm:pt-8">
      <div
        className="relative mx-auto max-w-[1100px] overflow-hidden rounded-[32px] px-6 py-10 text-white sm:px-12 sm:py-12"
        style={{
          background:
            'linear-gradient(110deg, #a9503f 0%, #b6584b 45%, #c46a55 100%)',
        }}
      >
        {/* ── Latar dekoratif ── */}
        <div aria-hidden className="pointer-events-none absolute inset-0">
          {/* Grid tipis di sisi kanan, memudar ke kiri. */}
          <div
            className="absolute inset-y-0 right-0 w-1/2"
            style={{
              backgroundImage:
                'linear-gradient(rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.08) 1px, transparent 1px)',
              backgroundSize: '28px 28px',
              maskImage: 'linear-gradient(90deg, transparent, #000 60%)',
              WebkitMaskImage: 'linear-gradient(90deg, transparent, #000 60%)',
            }}
          />
          {/* Lengkung cahaya besar. */}
          <svg
            className="absolute -right-24 -top-24 h-[150%] w-[70%]"
            viewBox="0 0 600 600"
            fill="none"
          >
            <circle
              cx="380"
              cy="300"
              r="250"
              stroke="rgba(255,225,200,0.18)"
              strokeWidth="2"
            />
            <circle
              cx="380"
              cy="300"
              r="300"
              stroke="rgba(255,225,200,0.10)"
              strokeWidth="2"
            />
            <path
              d="M40 560 C 200 420, 420 400, 600 470"
              stroke="rgba(255,210,170,0.35)"
              strokeWidth="2"
            />
          </svg>
          {/* Sorot cahaya hangat di balik angka. */}
          <div
            className="absolute right-[8%] top-1/2 h-80 w-80 -translate-y-1/2 rounded-full blur-3xl"
            style={{ background: 'rgba(255, 196, 150, 0.35)' }}
          />
        </div>

        <div className="relative grid items-center gap-8 md:grid-cols-[1.15fr_1fr]">
          {/* ── Teks ── */}
          <div>
            <p
              className="mb-4 inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-bold uppercase tracking-[0.08em]"
              style={glass}
            >
              <BadgePercent size={16} aria-hidden />
              Promo partner baru
            </p>
            <h2 className="mb-4 text-[1.75rem] font-extrabold leading-[1.15] text-balance md:text-[2.5rem]">
              Gratis biaya admin untuk transaksi {PROMO_LABEL} pertama
            </h2>
            <p className="max-w-xl text-base leading-relaxed text-white/90">
              Setelah kuota promo terpakai, biaya admin hanya{' '}
              {ADMIN_FEE_PERCENT}% per penjualan produk. Tanpa biaya langganan,
              tanpa biaya pendaftaran.
            </p>
          </div>

          {/* ── Ilustrasi ── */}
          <div
            aria-hidden
            className="relative mx-auto h-[280px] w-full max-w-[440px]"
          >
            {/* Titik-titik */}
            <div
              className="absolute left-0 top-12 h-20 w-24"
              style={{
                backgroundImage:
                  'radial-gradient(rgba(255,255,255,0.35) 1.5px, transparent 1.5px)',
                backgroundSize: '12px 12px',
              }}
            />
            <div
              className="absolute bottom-4 left-1/3 h-10 w-28"
              style={{
                backgroundImage:
                  'radial-gradient(rgba(255,255,255,0.25) 1.5px, transparent 1.5px)',
                backgroundSize: '12px 12px',
              }}
            />

            {/* Lingkaran 0% */}
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
              <div
                className="flex h-[230px] w-[230px] items-center justify-center rounded-full"
                style={{
                  border: '2px solid rgba(255, 220, 190, 0.55)',
                  boxShadow:
                    '0 0 40px rgba(255, 200, 160, 0.45), inset 0 0 40px rgba(255, 200, 160, 0.25)',
                }}
              >
                <div
                  className="flex h-[190px] w-[190px] flex-col items-center justify-center rounded-full text-center"
                  style={{
                    background:
                      'radial-gradient(circle at 35% 30%, rgba(255,255,255,0.28), rgba(255,255,255,0.06) 70%)',
                    border: '1px solid rgba(255,255,255,0.35)',
                  }}
                >
                  <span className="text-base font-bold">Biaya admin</span>
                  <span
                    className="text-[4.5rem] font-extrabold leading-none"
                    style={{
                      color: '#fff8f2',
                      textShadow:
                        '0 2px 0 rgba(160,70,55,0.5), 0 0 24px rgba(255,210,180,0.7)',
                    }}
                  >
                    0%
                  </span>
                  <span className="mt-1 text-xs text-white/90">
                    lalu {ADMIN_FEE_PERCENT}% per penjualan
                  </span>
                </div>
              </div>
            </div>

            {/* Koin */}
            <Coin className="absolute left-[6%] top-0 h-14 w-14 rotate-[-18deg]" />
            <Coin className="absolute left-[2%] top-[44%] h-11 w-11 rotate-[14deg]" />

            {/* Kartu uang */}
            <div
              className="absolute bottom-2 left-[4%] hidden h-[84px] w-[92px] items-center justify-center rounded-2xl sm:flex"
              style={glass}
            >
              <CashStack />
            </div>

            {/* Badge Partner Growth */}
            <div
              className="absolute right-0 top-0 hidden items-center gap-2 rounded-2xl px-3 py-2 sm:flex"
              style={glass}
            >
              <span
                className="flex h-9 w-9 items-center justify-center rounded-full"
                style={{ background: '#fff1e6', color: '#b6584b' }}
              >
                <BadgePercent size={20} />
              </span>
              <span className="text-sm font-semibold leading-tight">
                Partner
                <br />
                Growth
              </span>
            </div>

            {/* HP dengan grafik naik */}
            <div
              className="absolute bottom-0 right-[2%] hidden h-[120px] w-[66px] rotate-[-8deg] rounded-[14px] p-1.5 sm:block"
              style={{
                background: '#2b2b33',
                boxShadow: '0 14px 30px -10px rgba(40, 10, 5, 0.6)',
              }}
            >
              <div className="flex h-full flex-col gap-1 rounded-[10px] bg-white p-1.5">
                <div className="flex h-10 items-end gap-[3px]">
                  {[30, 45, 40, 62, 80, 100].map((h, k) => (
                    <span
                      key={k}
                      className="flex-1 rounded-t-[2px]"
                      style={{ height: `${h}%`, background: '#e0a83e' }}
                    />
                  ))}
                </div>
                {['#22c55e', '#b6584b', '#e0a83e'].map((c) => (
                  <div key={c} className="flex items-center gap-1">
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ background: c }}
                    />
                    <span className="h-1 flex-1 rounded-full bg-gray-200" />
                  </div>
                ))}
              </div>
            </div>

            {/* Panah naik & centang */}
            <TrendingUp
              size={30}
              strokeWidth={2.5}
              className="absolute bottom-24 right-[-2%] hidden sm:block"
              style={{ color: '#f6c56f' }}
            />
            <Check
              size={26}
              strokeWidth={3}
              className="absolute right-[6%] top-[38%] hidden sm:block"
              style={{ color: '#f6c56f' }}
            />

            {/* Kilau */}
            <Sparkle className="absolute left-[30%] top-1 h-6 w-6" />
            <Sparkle className="absolute right-[24%] top-[-6px] h-4 w-4" />
            <Sparkle className="absolute bottom-[30%] left-[22%] h-4 w-4" />
          </div>
        </div>
      </div>
    </section>
  )
}

function Coin({ className = '' }: { className?: string }) {
  const gid = useId()
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffe08a" />
          <stop offset="1" stopColor="#d99a2b" />
        </linearGradient>
      </defs>
      <ellipse cx="24" cy="27" rx="20" ry="18" fill="#b9791d" />
      <circle cx="24" cy="23" r="20" fill={`url(#${gid})`} />
      <circle
        cx="24"
        cy="23"
        r="15"
        fill="none"
        stroke="#c98a24"
        strokeWidth="2"
      />
      <text
        x="24"
        y="28"
        textAnchor="middle"
        fontSize="13"
        fontWeight="800"
        fill="#9a6414"
        fontFamily="Figtree, sans-serif"
      >
        Rp
      </text>
    </svg>
  )
}

function CashStack() {
  return (
    <svg viewBox="0 0 80 64" className="h-14 w-16" aria-hidden>
      {[0, 7, 14].map((y) => (
        <g key={y} transform={`translate(4 ${22 - y})`}>
          <rect
            width="56"
            height="28"
            rx="4"
            fill="#5fae6b"
            stroke="#3e8a4b"
            strokeWidth="1.5"
          />
          <circle cx="28" cy="14" r="7" fill="#8fd39a" />
          <rect
            x="22"
            y="0"
            width="7"
            height="28"
            fill="#e9d9a8"
            opacity="0.9"
          />
        </g>
      ))}
      <ellipse cx="66" cy="56" rx="11" ry="5" fill="#c98a24" />
      <ellipse cx="66" cy="52" rx="11" ry="5" fill="#e6b54a" />
      <ellipse cx="66" cy="48" rx="11" ry="5" fill="#ffd875" />
    </svg>
  )
}

function Sparkle({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path
        d="M12 0 C13 8 16 11 24 12 C16 13 13 16 12 24 C11 16 8 13 0 12 C8 11 11 8 12 0 Z"
        fill="#ffe3b8"
      />
    </svg>
  )
}

/* ── Mockup dashboard (data fiktif) ────────────────────────────────── */

/** Penjualan mingguan 12 minggu terakhir (rupiah). Jumlahnya = PROMO_USED. */
const WEEKLY_SALES = [
  { week: '23 Sep', value: 2_100_000 },
  { week: '30 Sep', value: 3_400_000 },
  { week: '7 Okt', value: 4_800_000 },
  { week: '14 Okt', value: 5_200_000 },
  { week: '21 Okt', value: 6_900_000 },
  { week: '28 Okt', value: 7_400_000 },
  { week: '4 Nov', value: 6_100_000 },
  { week: '11 Nov', value: 8_800_000 },
  { week: '18 Nov', value: 9_600_000 },
  { week: '25 Nov', value: 10_250_000 },
  { week: '2 Des', value: 11_300_000 },
  { week: '9 Des', value: 10_700_000 },
]
const PROMO_USED = WEEKLY_SALES.reduce((a, w) => a + w.value, 0)
const LAST_30_SALES = WEEKLY_SALES.slice(-4).reduce((a, w) => a + w.value, 0)

const TOP_PRODUCTS = [
  { name: 'Tas Kanvas Harian', qty: 214 },
  { name: 'Paket Hemat 3 pcs', qty: 156 },
  { name: 'Pouch Serbaguna', qty: 121 },
  { name: 'Totebag Motif', qty: 88 },
  { name: 'Dompet Lipat', qty: 63 },
]
const LAST_30_ORDERS = TOP_PRODUCTS.reduce((a, p) => a + p.qty, 0)

const TOP_JASTIPERS = [
  { name: 'Toko Sari', orders: 96, sales: 6_240_000 },
  { name: 'Kita Titip', orders: 81, sales: 5_310_000 },
  { name: 'Jastip Bandung Hemat', orders: 74, sales: 4_870_000 },
  { name: 'Belanja Bareng', orders: 62, sales: 4_020_000 },
  { name: 'Titip Yuk', orders: 55, sales: 3_580_000 },
]

const EVENTS: Array<{
  name: string
  date: string
  status: 'Berjalan' | 'Mendatang' | 'Selesai'
  joined: number
}> = [
  {
    name: 'Bazar Akhir Pekan',
    date: '12–14 Des',
    status: 'Berjalan',
    joined: 24,
  },
  {
    name: 'Pameran Kriya Desember',
    date: '20 Des',
    status: 'Mendatang',
    joined: 17,
  },
  {
    name: 'PO Spesial Akhir Tahun',
    date: '27 Des',
    status: 'Mendatang',
    joined: 9,
  },
  { name: 'Pop-up Mall Kota', date: '30 Nov', status: 'Selesai', joined: 31 },
]

function jt(value: number) {
  return `Rp${(value / 1_000_000).toLocaleString('id-ID', {
    maximumFractionDigits: 1,
  })} jt`
}

function PartnerDashboardMockup() {
  const promoLeft = PROMO_FREE_QUOTA - PROMO_USED
  const promoPct = Math.round((PROMO_USED / PROMO_FREE_QUOTA) * 100)
  const kpis = [
    {
      label: 'Penjualan 30 hari',
      value: formatRupiah(LAST_30_SALES),
      delta: '+18% dari 30 hari sebelumnya',
    },
    {
      label: 'Pesanan 30 hari',
      value: LAST_30_ORDERS.toLocaleString('id-ID'),
      delta: '+96 pesanan',
    },
    { label: 'Jastiper aktif', value: '87', delta: '+12 minggu ini' },
    {
      label: 'Rata-rata per pesanan',
      value: formatRupiah(Math.round(LAST_30_SALES / LAST_30_ORDERS)),
      delta: 'Termasuk paket',
    },
  ]

  return (
    <div
      className="rounded-[24px] border p-4 sm:p-6"
      style={mockCard}
      role="group"
      aria-label="Contoh dashboard partner dengan data fiktif"
    >
      {/* Bilah atas ala aplikasi */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-lg font-bold">Beranda partner</p>
          <p className="text-xs" style={{ color: 'var(--app-text-soft)' }}>
            Contoh: Kriya Nusantara · data per 9 Des
          </p>
        </div>
        <span
          className="rounded-full border px-3 py-1 text-xs font-semibold"
          style={{ borderColor: 'var(--app-border)' }}
        >
          12 minggu terakhir
        </span>
      </div>

      {/* KPI */}
      <dl className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {kpis.map((k) => (
          <div
            key={k.label}
            className="rounded-2xl border p-4"
            style={{ borderColor: 'var(--app-border)' }}
          >
            <dt className="text-xs" style={{ color: 'var(--app-text-soft)' }}>
              {k.label}
            </dt>
            <dd className="mt-1 text-lg font-extrabold sm:text-xl">
              {k.value}
            </dd>
            <dd
              className="mt-0.5 text-xs"
              style={{ color: 'var(--app-text-soft)' }}
            >
              {k.delta}
            </dd>
          </div>
        ))}
      </dl>

      <div className="mb-5 grid gap-5 lg:grid-cols-3">
        {/* Grafik penjualan mingguan */}
        <div
          className="rounded-2xl border p-4 lg:col-span-2"
          style={{ borderColor: 'var(--app-border)' }}
        >
          <p className="font-bold">Penjualan per minggu</p>
          <p className="mb-4 text-xs" style={{ color: 'var(--app-text-soft)' }}>
            Total 12 minggu {formatRupiah(PROMO_USED)}
          </p>
          <WeeklySalesChart />
        </div>

        {/* Kuota promo */}
        <div
          className="flex flex-col rounded-2xl border p-4"
          style={{ borderColor: 'var(--app-border)' }}
        >
          <p className="font-bold">Kuota bebas biaya admin</p>
          <p className="mb-4 text-xs" style={{ color: 'var(--app-text-soft)' }}>
            Promo {PROMO_LABEL} pertama
          </p>
          <p className="text-3xl font-extrabold">{promoPct}%</p>
          <p className="mb-3 text-sm" style={{ color: 'var(--app-text-soft)' }}>
            terpakai
          </p>
          <div
            className="mb-3 h-3 overflow-hidden rounded-full"
            style={{ background: 'var(--app-accent-soft)' }}
            role="meter"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={promoPct}
            aria-label="Kuota promo terpakai"
          >
            <div
              className="h-full rounded-full"
              style={{
                width: `${promoPct}%`,
                background: 'var(--app-accent-strong)',
              }}
            />
          </div>
          <dl className="mt-auto grid gap-2 text-sm">
            <div className="flex justify-between gap-3">
              <dt style={{ color: 'var(--app-text-soft)' }}>Terpakai</dt>
              <dd className="font-semibold">{formatRupiah(PROMO_USED)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt style={{ color: 'var(--app-text-soft)' }}>Sisa</dt>
              <dd className="font-semibold">{formatRupiah(promoLeft)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt style={{ color: 'var(--app-text-soft)' }}>
                Biaya admin dihemat
              </dt>
              <dd className="font-semibold">
                {formatRupiah((PROMO_USED * ADMIN_FEE_PERCENT) / 100)}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Produk terlaris */}
        <div
          className="rounded-2xl border p-4"
          style={{ borderColor: 'var(--app-border)' }}
        >
          <p className="font-bold">Produk terlaris</p>
          <p className="mb-4 text-xs" style={{ color: 'var(--app-text-soft)' }}>
            Qty terjual, 30 hari
          </p>
          <ul className="flex flex-col gap-3">
            {TOP_PRODUCTS.map((p) => (
              <li key={p.name} className="text-sm">
                <div className="mb-1 flex justify-between gap-3">
                  <span>{p.name}</span>
                  <span className="font-semibold">{p.qty} pcs</span>
                </div>
                <div
                  className="h-2 rounded-full"
                  style={{
                    width: `${(p.qty / TOP_PRODUCTS[0].qty) * 100}%`,
                    background: 'var(--app-accent)',
                  }}
                />
              </li>
            ))}
          </ul>
        </div>

        {/* Jastiper teraktif */}
        <div
          className="rounded-2xl border p-4"
          style={{ borderColor: 'var(--app-border)' }}
        >
          <p className="font-bold">Jastiper teraktif</p>
          <p className="mb-3 text-xs" style={{ color: 'var(--app-text-soft)' }}>
            30 hari terakhir
          </p>
          <table className="w-full text-sm">
            <thead>
              <tr style={{ color: 'var(--app-text-soft)' }}>
                <th className="pb-2 text-left text-xs font-semibold">
                  Jastiper
                </th>
                <th className="pb-2 text-right text-xs font-semibold">
                  Pesanan
                </th>
                <th className="pb-2 text-right text-xs font-semibold">
                  Penjualan
                </th>
              </tr>
            </thead>
            <tbody>
              {TOP_JASTIPERS.map((j) => (
                <tr
                  key={j.name}
                  className="border-t"
                  style={{ borderColor: 'var(--app-border)' }}
                >
                  <td className="py-2 pr-2">{j.name}</td>
                  <td className="py-2 text-right">{j.orders}</td>
                  <td className="py-2 text-right font-semibold">
                    {jt(j.sales)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Event */}
      <div
        className="mt-5 rounded-2xl border p-4"
        style={{ borderColor: 'var(--app-border)' }}
      >
        <p className="mb-3 font-bold">Event kamu</p>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {EVENTS.map((e) => (
            <li
              key={e.name}
              className="rounded-xl p-3 text-sm"
              style={{ background: 'var(--app-bg)' }}
            >
              <p className="font-semibold">{e.name}</p>
              <p
                className="mb-2 text-xs"
                style={{ color: 'var(--app-text-soft)' }}
              >
                {e.date} · {e.joined} jastiper
              </p>
              <EventStatus status={e.status} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

const EVENT_STATUS_STYLE: Record<
  'Berjalan' | 'Mendatang' | 'Selesai',
  { dot: string }
> = {
  Berjalan: { dot: 'var(--app-success)' },
  Mendatang: { dot: 'var(--app-accent)' },
  Selesai: { dot: 'var(--app-text-soft)' },
}

function EventStatus({
  status,
}: {
  status: 'Berjalan' | 'Mendatang' | 'Selesai'
}) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
      <span
        aria-hidden
        className="h-2 w-2 rounded-full"
        style={{ background: EVENT_STATUS_STYLE[status].dot }}
      />
      {status}
    </span>
  )
}

/** Batang satu seri (satu warna, tanpa legenda), tooltip saat hover/fokus. */
function WeeklySalesChart() {
  const [active, setActive] = useState<number | null>(null)
  const max = Math.max(...WEEKLY_SALES.map((w) => w.value))
  const shown = active ?? WEEKLY_SALES.length - 1
  return (
    <div>
      <p className="mb-2 h-5 text-sm" aria-live="polite">
        <span style={{ color: 'var(--app-text-soft)' }}>
          Minggu {WEEKLY_SALES[shown].week}:{' '}
        </span>
        <b>{formatRupiah(WEEKLY_SALES[shown].value)}</b>
      </p>
      <div
        className="relative flex h-44 items-end gap-[2px] border-b"
        style={{ borderColor: 'var(--app-border)' }}
        onMouseLeave={() => setActive(null)}
      >
        {/* Garis bantu tipis */}
        {[0.5, 1].map((f) => (
          <div
            key={f}
            aria-hidden
            className="pointer-events-none absolute inset-x-0 border-t border-dashed"
            style={{ bottom: `${f * 100}%`, borderColor: 'var(--app-border)' }}
          />
        ))}
        {WEEKLY_SALES.map((w, i) => (
          <button
            key={w.week}
            type="button"
            className="relative flex h-full flex-1 items-end justify-center !min-h-0 bg-transparent p-0"
            onMouseEnter={() => setActive(i)}
            onFocus={() => setActive(i)}
            onBlur={() => setActive(null)}
            aria-label={`Minggu ${w.week}: ${formatRupiah(w.value)}`}
          >
            <span
              className="block w-full max-w-7 rounded-t-[4px] transition-opacity duration-150"
              style={{
                height: `${(w.value / max) * 100}%`,
                background: 'var(--app-accent)',
                opacity: active === null || active === i ? 1 : 0.45,
              }}
            />
          </button>
        ))}
      </div>
      <div
        className="mt-2 flex justify-between text-[11px]"
        style={{ color: 'var(--app-text-soft)' }}
      >
        <span>{WEEKLY_SALES[0].week}</span>
        <span>{WEEKLY_SALES[5].week}</span>
        <span>{WEEKLY_SALES[WEEKLY_SALES.length - 1].week}</span>
      </div>
    </div>
  )
}

/* ── Mockup (ilustrasi dari elemen HTML, isinya contoh) ────────────── */

function PartnerEventMockup({ compact = false }: { compact?: boolean }) {
  return (
    <div aria-hidden className="rounded-[20px] border p-6" style={mockCard}>
      <div className="mb-4 flex items-center gap-3">
        <span className="app-icon-tile h-9 w-9 rounded-xl">
          <CalendarDays size={18} />
        </span>
        <div>
          <p className="font-bold">Bazar Akhir Pekan</p>
          <p
            className="flex items-center gap-1 text-xs"
            style={{ color: 'var(--app-text-soft)' }}
          >
            <MapPin size={12} />
            Offline · Bandung · 14 Des
          </p>
        </div>
      </div>
      <div className="mb-4 grid grid-cols-2 gap-3 text-sm">
        {[
          { v: '12', l: 'Jastiper bergabung' },
          { v: '54', l: 'Pesanan masuk' },
        ].map((s) => (
          <div
            key={s.l}
            className="rounded-xl px-4 py-3"
            style={{ background: 'var(--app-accent-soft)' }}
          >
            <p
              className="text-xl font-extrabold"
              style={{ color: 'var(--app-accent-strong)' }}
            >
              {s.v}
            </p>
            <p className="text-xs" style={{ color: 'var(--app-text-soft)' }}>
              {s.l}
            </p>
          </div>
        ))}
      </div>
      {!compact && (
        <div
          className="rounded-xl border px-4 py-3 text-sm"
          style={{ borderColor: 'var(--app-border)' }}
        >
          <p className="font-semibold">Jastiper terbaru</p>
          <p style={{ color: 'var(--app-text-soft)' }}>Toko Sari · hari ini</p>
          <p style={{ color: 'var(--app-text-soft)' }}>Kita Titip · kemarin</p>
        </div>
      )}
    </div>
  )
}

function PartnerCatalogMockup() {
  return (
    <div aria-hidden className="rounded-[20px] border p-6" style={mockCard}>
      <div className="mb-4 flex items-center gap-3">
        <span className="app-icon-tile h-9 w-9 rounded-xl">
          <Package size={18} />
        </span>
        <div>
          <p className="font-bold">Tas Kanvas Harian</p>
          <p className="text-xs" style={{ color: 'var(--app-text-soft)' }}>
            Ukuran S, M, L · 3 variasi
          </p>
        </div>
      </div>
      <div className="mb-5 flex flex-wrap gap-2">
        {['S', 'M', 'L', 'Hitam', 'Krem', 'Sage'].map((v) => (
          <span
            key={v}
            className="rounded-full px-3 py-1 text-xs font-semibold"
            style={{
              background: 'var(--app-accent-soft)',
              color: 'var(--app-accent-strong)',
            }}
          >
            {v}
          </span>
        ))}
      </div>
      <div
        className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border px-4 py-3 text-sm"
        style={{ borderColor: 'var(--app-border)' }}
      >
        <span>Paket Hemat · 3 pcs</span>
        <span className="font-bold">{formatRupiah(100000)}</span>
      </div>
    </div>
  )
}

function PartnerPicklistMockup() {
  const rows = [
    { name: 'Tas Kanvas · M · Hitam', qty: 24, jastiper: 5 },
    { name: 'Tas Kanvas · L · Krem', qty: 18, jastiper: 4 },
    { name: 'Paket Hemat 3 pcs', qty: 12, jastiper: 3 },
  ]
  return (
    <div aria-hidden className="rounded-[20px] border p-6" style={mockCard}>
      <p className="mb-4 font-bold">Rekap: Bazar Akhir Pekan</p>
      <div
        className="overflow-hidden rounded-xl border"
        style={{ borderColor: 'var(--app-border)' }}
      >
        {rows.map((r, i) => (
          <div
            key={r.name}
            className={`flex items-center justify-between gap-3 px-4 py-3 text-sm ${i > 0 ? 'border-t' : ''}`}
            style={{ borderColor: 'var(--app-border)' }}
          >
            <div>
              <p className="font-semibold">{r.name}</p>
              <p className="text-xs" style={{ color: 'var(--app-text-soft)' }}>
                {r.jastiper} jastiper
              </p>
            </div>
            <span
              className="font-extrabold"
              style={{ color: 'var(--app-accent-strong)' }}
            >
              {r.qty} pcs
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
