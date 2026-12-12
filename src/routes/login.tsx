import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { Eye, EyeOff, ShoppingBag, Store } from 'lucide-react'
import { z } from 'zod'
import { loginUser } from '../lib/auth-functions'
import { TRIAL_DAYS } from '../lib/subscription'
import { Logo } from '../components/LandingPage'

const searchSchema = z.object({
  error: z.string().optional(),
})

export const Route = createFileRoute('/login')({
  validateSearch: searchSchema,
  component: LoginPage,
})

const GOOGLE_ERROR_MESSAGES: Record<string, string> = {
  google: 'Gagal masuk dengan Google. Coba lagi ya.',
  google_state: 'Sesi login Google kedaluwarsa. Coba lagi.',
  google_config: 'Login Google belum dikonfigurasi di server.',
  google_partner:
    'Akun partner masuk dengan email dan kata sandi, bukan lewat Google.',
}

function LoginPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { error: googleError } = Route.useSearch()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setIsSubmitting(true)
    try {
      const result = await loginUser({ data: { email, password } })
      // Buang cache sesi/akun sebelumnya (guard `_app` membaca 'current-user').
      queryClient.clear()
      await navigate({
        to: result.isPartner ? '/partner' : result.isAdmin ? '/admin' : '/',
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div
      className="min-h-dvh lg:grid lg:grid-cols-2 lg:gap-6 lg:p-6"
      style={{ background: 'var(--app-card)', color: 'var(--app-text)' }}
    >
      <BrandPanel />

      <main className="flex min-h-dvh flex-col px-6 py-10 lg:min-h-0 lg:py-6">
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center">
          <div className="mb-8 flex flex-col items-center text-center">
            <Logo size={40} />
            <h1 className="mt-6 text-3xl font-bold tracking-tight">
              Masuk ke akun kamu
            </h1>
          </div>

          <form className="flex flex-col gap-5" onSubmit={handleSubmit}>
            <label className="flex flex-col gap-2 text-base font-semibold">
              Email
              <input
                type="email"
                placeholder="nama@email.com"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="app-input py-3.5 text-base font-normal"
              />
            </label>

            <label className="flex flex-col gap-2 text-base font-semibold">
              Kata sandi
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Kata sandi"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="app-input py-3.5 pr-12 text-base font-normal"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute inset-y-0 right-1 flex w-10 items-center justify-center"
                  style={{ color: 'var(--app-text-mute)' }}
                  aria-label={
                    showPassword
                      ? 'Sembunyikan kata sandi'
                      : 'Tampilkan kata sandi'
                  }
                >
                  {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                </button>
              </div>
            </label>

            <div className="flex items-center justify-between text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                />
                Ingat saya
              </label>
              <Link
                to="/lupa-sandi"
                className="font-semibold"
                style={{ color: 'var(--app-accent)' }}
              >
                Lupa kata sandi?
              </Link>
            </div>

            {error && (
              <p className="text-sm" style={{ color: 'var(--app-danger)' }}>
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="app-btn-primary mt-1 py-3.5 text-base"
            >
              {isSubmitting ? 'Memproses...' : 'Masuk'}
            </button>
          </form>

          <div className="my-5 flex items-center gap-3">
            <div
              className="h-px flex-1"
              style={{ background: 'var(--app-border)' }}
            />
            <span className="text-xs" style={{ color: 'var(--app-text-mute)' }}>
              atau
            </span>
            <div
              className="h-px flex-1"
              style={{ background: 'var(--app-border)' }}
            />
          </div>

          {googleError && GOOGLE_ERROR_MESSAGES[googleError] && (
            <p
              className="mb-3 text-center text-sm"
              style={{ color: 'var(--app-danger)' }}
            >
              {GOOGLE_ERROR_MESSAGES[googleError]}
            </p>
          )}

          <button
            type="button"
            onClick={() => {
              window.open('/api/auth/google', '_blank')
            }}
            className="app-btn-outline py-3.5"
          >
            Lanjutkan dengan Google
          </button>

          <Link
            to="/register"
            className="mt-8 self-center text-base font-bold underline underline-offset-4"
            style={{ color: 'var(--app-accent)' }}
          >
            Daftar akun
          </Link>

          <p
            className="mt-6 flex items-start justify-center gap-2 text-center text-sm"
            style={{ color: 'var(--app-text-soft)' }}
          >
            <Store
              size={16}
              className="mt-0.5 shrink-0"
              style={{ color: 'var(--app-accent)' }}
            />
            <span>
              <strong style={{ color: 'var(--app-text)' }}>Partner?</strong>{' '}
              Akun dibuat oleh admin ALAKA. Hubungi admin untuk didaftarkan.
            </span>
          </p>
        </div>

        <nav
          className="mt-10 flex items-center justify-center gap-6 text-sm font-semibold"
          style={{ color: 'var(--app-text-soft)' }}
        >
          <Link to="/">Beranda</Link>
          <Link to="/for-partner">Untuk partner</Link>
        </nav>
      </main>
    </div>
  )
}

/* ── Panel brand (desktop saja) ────────────────────────────────────── */

const onSolid = 'var(--app-on-solid)'
const onSolidSoft = 'color-mix(in oklab, var(--app-on-solid) 78%, transparent)'
const onSolidFaint = 'color-mix(in oklab, var(--app-on-solid) 7%, transparent)'

/* Isi panel digambar di kanvas tetap 40em × 54em (desain 640 × 864 px).
   Ukuran 1em diambil dari ukuran panel (container query units), jadi saat
   browser di-zoom atau jendela diubah, seluruh isi menyusut/membesar
   bersama seperti gambar, tidak terpotong atau saling menimpa. */
const CANVAS_EM = { w: 40, h: 54 }

function BrandPanel() {
  return (
    <aside
      className="relative hidden items-center justify-center overflow-hidden rounded-[2rem] lg:sticky lg:top-6 lg:flex lg:h-[calc(100dvh-3rem)]"
      style={{
        background: 'var(--app-accent)',
        color: onSolid,
        containerType: 'size',
      }}
    >
      {/* Ornamen latar: dua lengkung di tepi dan pita vertikal tipis. */}
      <span
        aria-hidden
        className="absolute -left-[8%] top-[18%] h-[62%] w-[16%] rounded-t-full"
        style={{ background: onSolidFaint }}
      />
      <span
        aria-hidden
        className="absolute -right-[8%] top-[18%] h-[62%] w-[16%] rounded-t-full"
        style={{ background: onSolidFaint }}
      />
      <span
        aria-hidden
        className="absolute inset-y-0 left-[42%] w-[16%]"
        style={{ background: onSolidFaint }}
      />

      <div
        className="relative flex shrink-0 flex-col items-center text-center"
        style={{
          fontSize: `min(100cqw / ${CANVAS_EM.w}, 100cqh / ${CANVAS_EM.h})`,
          width: `${CANVAS_EM.w}em`,
          height: `${CANVAS_EM.h}em`,
          padding: '3.5em 2.5em 3em',
        }}
      >
        <h2 className="text-[2.75em] font-bold leading-[1.15] tracking-tight">
          Kelola jastip kamu dalam satu dasbor
        </h2>
        <p
          className="mt-[1em] text-[1.125em] leading-normal"
          style={{ color: onSolidSoft }}
        >
          Catat pesanan, kirim invoice ke WhatsApp, dan ikut event brand,
          semuanya di satu tempat.
        </p>

        <div className="flex w-full flex-1 items-center justify-center">
          <DashboardMockup />
        </div>

        <dl className="grid w-[28em] grid-cols-2">
          <div>
            <dt className="text-[1.125em]" style={{ color: onSolidSoft }}>
              Trial gratis
            </dt>
            <dd className="mt-[0.15em] text-[2.25em] font-bold leading-tight">
              {TRIAL_DAYS} hari
            </dd>
            <dd className="text-[1.125em]">Semua fitur Pro</dd>
          </div>
          <div>
            <dt className="text-[1.125em]" style={{ color: onSolidSoft }}>
              Mulai dari
            </dt>
            <dd className="mt-[0.15em] text-[2.25em] font-bold leading-tight">
              Rp0
            </dd>
            <dd className="text-[1.125em]">Tanpa biaya awal</dd>
          </div>
        </dl>
      </div>
    </aside>
  )
}

const card: React.CSSProperties = {
  background: 'var(--app-card)',
  color: 'var(--app-text)',
  boxShadow: '0 0.75em 2em rgba(0, 0, 0, 0.18)',
}

const BARS = [38, 52, 46, 70, 88, 64, 42, 30, 24, 18]

/** Ilustrasi dasbor dari elemen HTML; angka di dalamnya contoh. Semua ukuran
 *  dalam em supaya ikut skala kanvas panel. */
function DashboardMockup() {
  return (
    <div aria-hidden className="relative h-[21em] w-[35em] text-left">
      {/* Kartu pesanan (kiri) */}
      <div
        className="absolute left-0 top-[26%] w-[31%] rounded-[0.5em] p-[0.9em]"
        style={card}
      >
        <div className="mb-[0.6em] flex items-center gap-[0.5em]">
          <span className="app-icon-tile h-[1.75em] w-[1.75em] rounded-[0.5em]">
            <ShoppingBag size="0.9em" />
          </span>
          <p className="text-[0.75em] font-bold">Bazar Akhir Tahun</p>
        </div>
        {[
          ['Sinta', 'Rp 485.000'],
          ['Rina', 'Rp 312.000'],
          ['Dewi', 'Rp 760.000'],
        ].map(([name, total]) => (
          <div
            key={name}
            className="flex justify-between border-t py-[0.5em]"
            style={{ borderColor: 'var(--app-border)' }}
          >
            <span className="text-[0.6875em]">{name}</span>
            <span className="text-[0.6875em] font-semibold">{total}</span>
          </div>
        ))}
      </div>

      {/* Tumpukan kartu angka (tengah atas) */}
      <div className="absolute left-[30%] top-0 flex w-[32%] flex-col gap-[0.5em]">
        {[
          ['Total pesanan', 'Rp 2.450.000'],
          ['Jumlah pesanan', '48'],
          ['Belum dibayar', 'Rp 760.000'],
        ].map(([label, value]) => (
          <div
            key={label}
            className="flex flex-col rounded-[0.5em] px-[0.75em] py-[0.6em]"
            style={card}
          >
            <span className="text-[0.6875em] font-semibold">{label}</span>
            <span
              className="text-[0.5625em]"
              style={{ color: 'var(--app-text-mute)' }}
            >
              Bulan ini
            </span>
            <span className="mt-[0.1em] text-[0.875em] font-bold">{value}</span>
          </div>
        ))}
      </div>

      {/* Invoice (kanan) */}
      <div
        className="absolute right-0 top-[6%] w-[34%] rounded-[0.2em] p-[1em]"
        style={card}
      >
        <p className="text-right text-[0.6875em] font-bold tracking-wide">
          INVOICE
        </p>
        <p
          className="text-right text-[0.5em]"
          style={{ color: 'var(--app-text-mute)' }}
        >
          #INV-0012
        </p>
        <div className="mt-[0.75em] flex flex-col gap-[0.4em]">
          {[80, 64, 72, 50, 90, 60].map((w, i) => (
            <span
              key={i}
              className="h-[0.375em] rounded-full"
              style={{ width: `${w}%`, background: 'var(--app-border)' }}
            />
          ))}
        </div>
        <div
          className="mt-[1em] flex justify-between border-t pt-[0.5em]"
          style={{ borderColor: 'var(--app-border)' }}
        >
          <span className="text-[0.625em] font-bold">Total</span>
          <span className="text-[0.625em] font-bold">Rp 485.000</span>
        </div>
      </div>

      {/* Grafik batang (bawah tengah) */}
      <div
        className="absolute bottom-0 left-[50%] w-[38%] rounded-[0.5em] p-[0.75em]"
        style={card}
      >
        <p className="text-[0.6875em] font-semibold">Uang masuk</p>
        <p
          className="text-[0.5625em]"
          style={{ color: 'var(--app-text-mute)' }}
        >
          10 hari terakhir
        </p>
        <div className="mt-[0.75em] flex h-[5.5em] items-end gap-[0.35em]">
          {BARS.map((h, i) => (
            <span
              key={i}
              className="flex flex-1 flex-col overflow-hidden rounded-t-[0.15em]"
              style={{ height: `${h}%` }}
            >
              <span
                className="flex-[2]"
                style={{ background: 'var(--app-accent)' }}
              />
              <span
                className="flex-[3]"
                style={{ background: 'var(--app-warning-mark, #c98a1e)' }}
              />
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}
