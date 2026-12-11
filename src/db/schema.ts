import { relations, sql } from 'drizzle-orm'
import {
  bigint,
  boolean,
  check,
  date,
  decimal,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core'
import type { AnyPgColumn } from 'drizzle-orm/pg-core'
import type { EventBooth } from '../lib/event-booth'
import type { FrozenPoolRule } from '../lib/submission-pricing'
import type { DiscountTier } from '../lib/invoice-discount'
import {
  PRO_DURATION_DAYS,
  PRO_PLAN_CODE,
  TRIAL_DAYS,
} from '../lib/subscription'

export const paymentStatusEnum = pgEnum('payment_status', [
  'unpaid',
  'dp',
  'paid',
  'shipped',
])

/**
 * Status per baris (satuan maupun komponen paket) pada alur submit bertahap.
 * Null = belum disubmit (masih bisa diubah). Setelah disubmit, qty dan hapus
 * terkunci; yang tetap bisa diubah hanya harga jual dan fee.
 */
export const submitStatusEnum = pgEnum('submit_status', [
  'pengajuan',
  'disetujui',
  'disanggah',
  'dibatalkan',
])

export const paymentMethodTypeEnum = pgEnum('payment_method_type', [
  'bank',
  'wallet',
  'qris',
])

// Status pengajuan/pembelian langganan (histori pembayaran manual).
// - pending  : user sudah kirim bukti transfer, menunggu verifikasi admin
// - active   : sudah diverifikasi, masa PRO berjalan (lihat started_at/ends_at)
// - expired  : masa PRO-nya sudah lewat (di-set saat pembersihan/servis manual;
//              akses sendiri dihitung dari ends_at, bukan dari status ini)
// - rejected : ditolak admin, boleh kirim pengajuan baru
export const subscriptionStatusEnum = pgEnum('subscription_status', [
  'pending',
  'active',
  'expired',
  'rejected',
])

/**
 * Peran akun di dalam brand-nya. Tiap brand punya TEPAT SATU `owner` (dijaga
 * unique index di `users`); sisanya `admin` (batas jumlahnya diatur di kode,
 * lihat `lib/team-rules.ts`).
 */
export const brandRoleEnum = pgEnum('brand_role', ['owner', 'admin'])

export const brandInvitationStatusEnum = pgEnum('brand_invitation_status', [
  'pending',
  'accepted',
  'revoked',
  'expired',
])

// BRANDS
// Satu brand = satu "toko" jastip: pemilik semua data bisnis (event, customer,
// aturan fee, metode bayar, langganan) dan identitas brand (nama, foto, template
// pesan, masa trial). Tabel `users` nantinya cuma berisi akun orangnya.
//
// Kolom brand lama di `users` (brand_name, avatar_updated_at,
// wa_message_template, trial_*) sudah dibuang (migrasi 0020): sumber
// kebenarannya sekarang hanya tabel ini.
//
// `brands.id` adalah UUID milik brand sendiri, TIDAK sama dengan id user mana
// pun. Kode harus selalu memakai `brand.id` / `session.brandId` untuk apa pun
// yang milik brand (termasuk key foto di Netlify Blobs), jangan `user.id`.
export const brands = pgTable(
  'brands',
  {
    id: uuid().primaryKey().defaultRandom(),
    name: varchar(),
    /** Penanda foto brand (null = belum ada) + cache-buster `?v=`; file di Blobs. */
    avatarUpdatedAt: timestamp('avatar_updated_at', { withTimezone: true }),
    waMessageTemplate: text('wa_message_template'),
    /**
     * Nomor WhatsApp jastiper (format lokal, mis. `0853...`). Wajib terisi
     * sebelum brand bisa "Ikut Event" kalender; ditampilkan di tabel peserta
     * event untuk admin ALAKA dan (nanti) Partner Portal. Null = belum diisi.
     */
    waNumber: varchar('wa_number'),
    /** Awal & akhir masa trial.  */
    trialStartedAt: timestamp('trial_started_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    trialEndsAt: timestamp('trial_ends_at', { withTimezone: true })
      .notNull()
      .default(sql`now() + interval '${sql.raw(String(TRIAL_DAYS))} days'`),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      'brands_trial_period_order',
      sql`${table.trialEndsAt} >= ${table.trialStartedAt}`,
    ),
  ],
)

// USERS & AUTH
// Tabel ini murni akun orangnya. Identitas brand, masa trial, dan langganan ada
// di tabel `brands` / `subscriptions`; status akses dihitung di
// `src/lib/subscription.ts`.
export const users = pgTable(
  'users',
  {
    id: uuid().primaryKey().defaultRandom(),
    name: varchar().notNull(),
    email: varchar().notNull().unique(),
    passwordHash: varchar('password_hash'),
    googleId: varchar('google_id').unique(),
    /**
     * Kapan email terbukti milik user (klik link verifikasi, login Google yang
     * email-nya sudah diverifikasi Google, atau berhasil atur ulang kata sandi
     * lewat link email). null = belum terverifikasi. Akun yang sudah ada
     * sebelum fitur ini di-backfill di migrasinya.
     */
    emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
    /**
     * Akses ke `/admin` (verifikasi pembayaran PRO, metrik). Default false —
     * cuma diaktifkan manual lewat DB (`pnpm db:studio`) oleh pemilik app,
     * bukan lewat UI, supaya nggak ada jalur self-service jadi admin.
     */
    isAdmin: boolean('is_admin').notNull().default(false),
    /**
     * Brand tempat akun ini bergabung (satu akun = satu brand). RESTRICT: brand
     * tidak bisa dihapus selama masih ada akun di dalamnya — hapus akunnya dulu.
     */
    brandId: uuid('brand_id')
      .notNull()
      .references(() => brands.id, { onDelete: 'restrict' }),
    /**
     * Peran di brand. Default `owner`: akun yang mendaftar sendiri adalah
     * pemilik brand barunya. `admin` hanya lewat undangan (`brand_invitations`).
     */
    brandRole: brandRoleEnum('brand_role').notNull().default('owner'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('users_brand_idx').on(table.brandId),
    // Satu brand = satu pemilik. Tukar pemilik: turunkan yang lama jadi `admin`
    // dulu, baru naikkan yang baru (dalam satu transaksi).
    uniqueIndex('users_one_owner_per_brand')
      .on(table.brandId)
      .where(sql`${table.brandRole} = 'owner'`),
  ],
)

// UNDANGAN ADMIN BRAND
// Pemilik mengundang lewat email. Yang disimpan cuma hash token (sha256), bukan
// token mentahnya — sama polanya dengan reset sandi & verifikasi email. Undangan
// hanya untuk email yang BELUM punya akun: penerima mendaftar lewat tautan
// undangan dan langsung jadi admin brand ini (bukan owner brand baru).
export const brandInvitations = pgTable(
  'brand_invitations',
  {
    id: uuid().primaryKey().defaultRandom(),
    brandId: uuid('brand_id')
      .notNull()
      .references(() => brands.id, { onDelete: 'cascade' }),
    /** Selalu huruf kecil (dijaga di kode dan oleh check di bawah). */
    email: varchar().notNull(),
    /** Peran yang diberikan saat diterima. Tidak boleh `owner`. */
    role: brandRoleEnum().notNull().default('admin'),
    tokenHash: varchar('token_hash').notNull().unique(),
    status: brandInvitationStatusEnum().notNull().default('pending'),
    /** Pengundang & penerima: dikosongkan kalau akunnya dihapus. */
    invitedBy: uuid('invited_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    acceptedBy: uuid('accepted_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (table) => [
    index('brand_invitations_brand_status_idx').on(table.brandId, table.status),
    // Satu undangan pending per email per brand. Undangan pending yang sudah
    // lewat masa berlaku diubah ke `expired` dulu sebelum mengundang ulang.
    uniqueIndex('brand_invitations_pending_email_unique')
      .on(table.brandId, table.email)
      .where(sql`${table.status} = 'pending'`),
    check(
      'brand_invitations_email_lowercase',
      sql`${table.email} = lower(${table.email})`,
    ),
    check('brand_invitations_role_not_owner', sql`${table.role} <> 'owner'`),
  ],
)

export const sessions = pgTable(
  'sessions',
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    // Hash sha256 dari token cookie (`lib/session-token.ts`), bukan token mentah.
    token: varchar().notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index('sessions_expires_idx').on(table.expiresAt)],
)

// Percobaan login GAGAL, dipakai untuk membatasi tebak-tebak kata sandi
// (`lib/login-throttle.ts`). `key` = "email:<email>" atau "ip:<alamat>". Baris
// lama dihapus otomatis saat ada kegagalan baru.
export const loginAttempts = pgTable(
  'login_attempts',
  {
    id: uuid().primaryKey().defaultRandom(),
    key: varchar().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index('login_attempts_key_created_idx').on(table.key, table.createdAt)],
)

// PASSWORD RESET
// Yang disimpan cuma hash token (sha256), bukan token mentahnya — sama pola
// dengan password_hash: kalau DB bocor, token-nya tetap nggak bisa dipakai.
// Token sekali pakai (used_at) dan punya masa berlaku (expires_at).
export const passwordResetTokens = pgTable('password_reset_tokens', {
  id: uuid().primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: varchar('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  // Diisi kalau token sudah dipakai buat ganti kata sandi, ATAU dihanguskan
  // karena user minta link baru (yang berlaku cuma token terbaru).
  usedAt: timestamp('used_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})

// Token verifikasi email. Polanya sama dengan password_reset_tokens: yang
// disimpan cuma hash-nya, sekali pakai (used_at), dan punya masa berlaku.
export const emailVerificationTokens = pgTable('email_verification_tokens', {
  id: uuid().primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: varchar('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})

// FEE RULES (Manajemen Fee)
export const feeRules = pgTable(
  'fee_rules',
  {
    id: uuid().primaryKey().defaultRandom(),
    /** "Dibuat oleh". Boleh kosong: data milik brand, bukan akun pembuatnya. */
    userId: uuid('user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    brandId: uuid('brand_id')
      .notNull()
      .references(() => brands.id, { onDelete: 'cascade' }),
    name: varchar().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index('fee_rules_brand_idx').on(table.brandId)],
)

// Overlap between tiers of the same fee_rule is validated in the application/server layer.
export const feeTiers = pgTable('fee_tiers', {
  id: uuid().primaryKey().defaultRandom(),
  feeRuleId: uuid('fee_rule_id')
    .notNull()
    .references(() => feeRules.id, { onDelete: 'cascade' }),
  minPrice: decimal('min_price', { precision: 12, scale: 2 }).notNull(),
  maxPrice: decimal('max_price', { precision: 12, scale: 2 }).notNull(),
  feeAmount: decimal('fee_amount', { precision: 12, scale: 2 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})

// CUSTOMERS (untuk autocomplete Nama Pelanggan saat tambah pesanan)
export const customers = pgTable(
  'customers',
  {
    id: uuid().primaryKey().defaultRandom(),
    /** "Dibuat oleh". Boleh kosong: data milik brand, bukan akun pembuatnya. */
    userId: uuid('user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    brandId: uuid('brand_id')
      .notNull()
      .references(() => brands.id, { onDelete: 'cascade' }),
    name: varchar().notNull(),
    phone: varchar(),
    /** Alamat customer (opsional), diisi manual di Profil → Customer. */
    address: text('address'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => [index('customers_brand_idx').on(table.brandId)],
)

// PAYMENT METHODS (Profil → Pembayaran): bank, e-wallet, atau QRIS.
// Satu user bisa punya banyak metode; yang tampil di invoice/tagih cuma yang
// is_active = true. QRIS disimpan sebagai gambar (data URL base64), bank/wallet
// pakai provider + nomor rekening/akun.
export const paymentMethods = pgTable(
  'payment_methods',
  {
    id: uuid().primaryKey().defaultRandom(),
    /** "Dibuat oleh". Boleh kosong: data milik brand, bukan akun pembuatnya. */
    userId: uuid('user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    brandId: uuid('brand_id')
      .notNull()
      .references(() => brands.id, { onDelete: 'cascade' }),
    type: paymentMethodTypeEnum('type').notNull(),
    provider: varchar().notNull(), // "BCA", "GoPay", "QRIS"
    accountNumber: varchar('account_number'), // no. rekening / no. HP wallet
    accountName: varchar('account_name'), // atas nama (opsional)
    qrisImage: text('qris_image'), // data URL base64 (image/png|jpeg|webp)
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index('payment_methods_brand_idx').on(table.brandId)],
)

// SUBSCRIPTIONS (histori langganan PRO) — pembayaran manual, diverifikasi admin.
// Satu baris = satu pengajuan/pembelian. Karena histori, barisnya TIDAK
// ditimpa: perpanjangan bikin baris baru, dan status lamanya jadi `expired`.
// Info pembayaran ikut disimpan di sini (nominal, metode, nama pengirim,
// referensi, bukti transfer) supaya audit bisa dicek tanpa tabel lain.
export const subscriptions = pgTable(
  'subscriptions',
  {
    id: uuid().primaryKey().defaultRandom(),
    /** Siapa yang mengajukan. Boleh kosong: langganan milik brand. */
    userId: uuid('user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    brandId: uuid('brand_id')
      .notNull()
      .references(() => brands.id, { onDelete: 'cascade' }),
    /** Kode paket — lihat PRO_PLAN_CODE. */
    planCode: varchar('plan_code').notNull().default(PRO_PLAN_CODE),
    status: subscriptionStatusEnum().notNull().default('pending'),
    /** Durasi yang dibeli, disimpan sebagai snapshot (30 hari = PRO_DURATION_DAYS). */
    durationDays: integer('duration_days').notNull().default(PRO_DURATION_DAYS),
    /** Diisi saat status jadi `active`: awal & akhir masa PRO. */
    startedAt: timestamp('started_at', { withTimezone: true }),
    endsAt: timestamp('ends_at', { withTimezone: true }),
    // --- Info pembayaran (diisi user saat mengajukan) ---
    amount: decimal({ precision: 12, scale: 2 }).notNull().default('0'),
    /** Cara bayar yang dipakai user: bank, e-wallet, atau QRIS. */
    paymentMethod: paymentMethodTypeEnum('payment_method'),
    /** Nama bank/e-wallet-nya, mis. "BCA", "GoPay". */
    paymentProvider: varchar('payment_provider'),
    /** Nama di rekening pengirim, buat dicocokkan admin. */
    paymentSenderName: varchar('payment_sender_name'),
    /** No. referensi/berita transfer atau 4 digit terakhir, opsional. */
    paymentReference: varchar('payment_reference'),
    /**
     * Bukti transfer LAMA sebagai data URL base64. Pengajuan baru TIDAK mengisi
     * kolom ini: filenya di Netlify Blobs (store `payment-proofs`, key = id
     * baris ini) dan `paymentProofStored` = true. Kolom ini dipertahankan supaya
     * bukti lama tetap terbaca.
     */
    paymentProofImage: text('payment_proof_image'),
    /** true = bukti transfer ada di Blobs (lihat `src/lib/storage.ts`). */
    paymentProofStored: boolean('payment_proof_stored')
      .notNull()
      .default(false),
    /** Catatan dari user, mis. "transfer dari rekening istri". */
    paymentNote: text('payment_note'),
    /** Tanggal user mengaku transfer (manual) / Midtrans melaporkan lunas. */
    paidAt: timestamp('paid_at', { withTimezone: true }),
    // --- Pembayaran Midtrans (null untuk pengajuan manual lama) ---
    /** order_id Midtrans (`PRO-<id>`). Terisi = diverifikasi otomatis, bukan admin. */
    externalId: varchar('external_id'),
    /** Token Snap untuk melanjutkan pembayaran yang belum selesai. */
    snapToken: varchar('snap_token'),
    /** Batas waktu pembayaran Snap; lewat dari ini baris pending dianggap kedaluwarsa. */
    paymentExpiresAt: timestamp('payment_expires_at', { withTimezone: true }),
    // --- Hasil verifikasi manual admin (diisi di fase admin) ---
    reviewedBy: uuid('reviewed_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    reviewNote: text('review_note'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('subscriptions_user_created_idx').on(table.userId, table.createdAt),
    index('subscriptions_brand_created_idx').on(table.brandId, table.createdAt),
    index('subscriptions_status_idx').on(table.status),
    uniqueIndex('subscriptions_external_id_unique').on(table.externalId),
    // Maksimal satu pengajuan `pending` per BRAND (semua anggota brand berbagi
    // satu langganan). Yang per-user di bawah dibiarkan sampai tahap contract.
    uniqueIndex('subscriptions_pending_per_brand_unique')
      .on(table.brandId)
      .where(sql`${table.status} = 'pending'`),
    // Maksimal satu pengajuan `pending` per user: cegah kirim bukti transfer
    // dobel sebelum yang lama diproses admin.
    uniqueIndex('subscriptions_pending_per_user_unique')
      .on(table.userId)
      .where(sql`${table.status} = 'pending'`),
    check('subscriptions_amount_non_negative', sql`${table.amount} >= 0`),
    check(
      'subscriptions_period_order',
      sql`${table.startedAt} is null or ${table.endsAt} is null or ${table.endsAt} >= ${table.startedAt}`,
    ),
  ],
)

// EVENTS
export const events = pgTable(
  'events',
  {
    id: uuid().primaryKey().defaultRandom(),
    /** "Dibuat oleh". Boleh kosong: data milik brand, bukan akun pembuatnya. */
    userId: uuid('user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    brandId: uuid('brand_id')
      .notNull()
      .references(() => brands.id, { onDelete: 'cascade' }),
    feeRuleId: uuid('fee_rule_id').references(() => feeRules.id, {
      onDelete: 'set null',
    }),
    /**
     * Event kalender yang diikuti brand ini lewat tombol "Ikut Event". Null =
     * event buatan sendiri. SET NULL: kalau admin menghapus event kalender,
     * event belanja jastiper tetap utuh, hanya tautannya yang putus.
     */
    calendarEventId: uuid('calendar_event_id').references(
      () => calendarEvents.id,
      { onDelete: 'set null' },
    ),
    name: varchar().notNull(),
    description: text(),
    eventDate: timestamp('event_date', {
      mode: 'date',
      withTimezone: true,
    }).notNull(),
    /**
     * Event nonaktif = event yang sudah selesai/ditutup: disembunyikan dari daftar
     * "Event aktif" di beranda dan tidak bisa ditambah pesanan baru, tapi semua
     * data pesanan/tagihannya tetap utuh dan bisa diaktifkan lagi kapan saja.
     * Diatur dari menu ⋮ di halaman Detail Event.
     */
    isActive: boolean('is_active').notNull().default(true),
    /**
     * Kalau aktif, invoice/tagihan ke pelanggan tidak menampilkan rincian fee:
     * daftar barang cukup menampilkan qty + harga nett (harga asli + fee) per
     * unit, tanpa memecah "harga + fee". Total tagihan tetap sama, hanya cara
     * menampilkannya yang berubah. Diatur dari menu ⋮ di halaman Detail Event.
     */
    hideFee: boolean('hide_fee').notNull().default(false),
    /**
     * Alur slot event partner. Diisi server saat jastiper menekan "Submit
     * orderan ke partner" (jam server, bukan jam perangkat). Non-null = semua
     * pesanan terkunci. Urutan antrean = urutan `submitted_at` per event
     * kalender (lihat `event-slot-queries.ts`).
     */
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('events_brand_idx').on(table.brandId),
    index('events_calendar_event_idx').on(table.calendarEventId),
    // Satu brand hanya boleh ikut satu kali di tiap event kalender. Dijaga di
    // DB (bukan cuma di kode) supaya dobel klik / dua perangkat tidak bikin
    // event belanja ganda.
    uniqueIndex('events_brand_calendar_event_unique')
      .on(table.brandId, table.calendarEventId)
      .where(sql`${table.calendarEventId} is not null`),
  ],
)

// ORDERS & ITEMS
export const orders = pgTable('orders', {
  id: uuid().primaryKey().defaultRandom(),
  eventId: uuid('event_id')
    .notNull()
    .references(() => events.id, { onDelete: 'cascade' }),
  customerName: varchar('customer_name').notNull(),
  customerPhone: varchar('customer_phone'),
  paymentStatus: paymentStatusEnum('payment_status')
    .notNull()
    .default('unpaid'),
  /** Nominal yang sudah dibayar pelanggan (untuk DP). 0 = belum bayar. */
  paidAmount: decimal('paid_amount', { precision: 12, scale: 2 })
    .notNull()
    .default('0'),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})

/**
 * Satu kali jastiper menekan "Submit" untuk sebuah event. Submit pertama =
 * submit_no 1, berikutnya 2, 3, dst. Pengganti barang yang disanggah tidak
 * membuat submit baru: barangnya masuk ke submit yang sama (lihat `reopened_at`).
 * Dipakai untuk kolom "submit ke" di halaman detil event partner.
 */
export const eventSubmissions = pgTable(
  'event_submissions',
  {
    id: uuid().primaryKey().defaultRandom(),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    submitNo: integer('submit_no').notNull(),
    submittedAt: timestamp('submitted_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    /**
     * Urutan antrean global, dipakai pengecekan stok otomatis. Diberikan oleh
     * database saat submit masuk, jadi tidak bergantung pada jam server.
     */
    queueSeq: bigint('queue_seq', { mode: 'number' })
      .notNull()
      .generatedAlwaysAsIdentity(),
    /** Null = belum dicek (menunggu). Terisi saat pengecekan selesai (centang). */
    stockCheckedAt: timestamp('stock_checked_at', { withTimezone: true }),
    /**
     * Terisi saat jastiper mengirim pengganti untuk barang yang disanggah di
     * submit ini: pengganti masuk ke submit yang sama, `stock_checked_at`
     * dikosongkan (kembali menunggu dicek), dan submit didahulukan di antrean.
     * Dikosongkan lagi saat partner selesai mengecek.
     */
    reopenedAt: timestamp('reopened_at', { withTimezone: true }),
    /**
     * Total estimasi saat submit ditekan (setelah dipaketkan menurut aturan
     * partner saat itu), dipakai analitik minimal pembelian. Null = event tanpa
     * partner, atau submit dibuat sebelum kolom ini ada.
     */
    submittedTotal: decimal('submitted_total', { precision: 14, scale: 2 }),
    /**
     * Aturan paket partner saat submit ditekan (dibekukan). Pemaketan submit
     * ini, dari cek sampai tagihan, memakai aturan ini, bukan aturan terbaru.
     * Null = submit lama sebelum harga dibekukan: memakai aturan terbaru.
     */
    pricingRules: jsonb('pricing_rules').$type<Array<FrozenPoolRule>>(),
  },
  (table) => [
    uniqueIndex('event_submissions_event_no_unique').on(
      table.eventId,
      table.submitNo,
    ),
    uniqueIndex('event_submissions_queue_seq_unique').on(table.queueSeq),
    check('event_submissions_no_pos', sql`${table.submitNo} > 0`),
  ],
)

/**
 * Harga varian partner saat submit ditekan (dibekukan), satu baris per varian
 * di submit itu. Pengganti yang dikirim belakangan menambah variannya di sini
 * dengan harga saat pengganti dikirim; varian yang sudah ada tidak berubah.
 * Produk dan ukuran ikut disimpan untuk mencocokkan aturan paket.
 */
export const submissionPrices = pgTable(
  'submission_prices',
  {
    submissionId: uuid('submission_id')
      .notNull()
      .references(() => eventSubmissions.id, { onDelete: 'cascade' }),
    partnerVariantId: uuid('partner_variant_id').notNull(),
    partnerProductId: uuid('partner_product_id').notNull(),
    size: varchar(),
    price: decimal({ precision: 12, scale: 2 }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.submissionId, table.partnerVariantId] })],
)

/**
 * Satu kali tombol "cek stok otomatis" ditekan untuk satu event. Menyimpan
 * posisi pengecekan supaya bisa dilanjutkan kalau proses berhenti di tengah.
 * Hanya boleh ada satu run "running" per event (lihat index partial di bawah).
 */
export const stockCheckRuns = pgTable(
  'stock_check_runs',
  {
    id: uuid().primaryKey().defaultRandom(),
    /** Event kalender partner. Satu tombol mengecek semua submit di dalamnya. */
    calendarEventId: uuid('calendar_event_id')
      .notNull()
      .references(() => calendarEvents.id, { onDelete: 'cascade' }),
    status: varchar().notNull().default('running'),
    /** Batas atas antrean saat tombol ditekan. Submit baru tidak ikut. */
    upperSeq: bigint('upper_seq', { mode: 'number' }).notNull(),
    /** Nomor antrean terakhir yang sudah selesai diproses. */
    lastSeq: bigint('last_seq', { mode: 'number' }).notNull().default(0),
    totalCount: integer('total_count').notNull().default(0),
    processedCount: integer('processed_count').notNull().default(0),
    /** Submit yang sedang dicek saat ini, untuk spinner. */
    currentSubmissionId: uuid('current_submission_id').references(
      () => eventSubmissions.id,
      { onDelete: 'set null' },
    ),
    /** Diperbarui proses selama berjalan. Kalau lama diam, proses dianggap mati. */
    heartbeatAt: timestamp('heartbeat_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    startedAt: timestamp('started_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('stock_check_runs_one_running')
      .on(table.calendarEventId)
      .where(sql`${table.status} = 'running'`),
    check(
      'stock_check_runs_status_valid',
      sql`${table.status} in ('running', 'paused', 'done', 'failed')`,
    ),
    check('stock_check_runs_seq_nonneg', sql`${table.lastSeq} >= 0`),
  ],
)

// Fee is stored per-item (not recalculated) so past transactions stay
// unchanged if fee_tiers are edited/removed later. `fee` berlaku PER UNIT:
// total baris = (original_price + fee) * qty.
export const items = pgTable('items', {
  id: uuid().primaryKey().defaultRandom(),
  orderId: uuid('order_id')
    .notNull()
    .references(() => orders.id, { onDelete: 'cascade' }),
  name: varchar().notNull(),
  originalPrice: decimal('original_price', {
    precision: 12,
    scale: 2,
  }).notNull(),
  fee: decimal({ precision: 12, scale: 2 }).notNull(),
  qty: integer().notNull().default(1),
  /** Submit tempat baris satuan ini diajukan. Null = belum disubmit. */
  submissionId: uuid('submission_id').references(() => eventSubmissions.id, {
    onDelete: 'set null',
  }),
  /** Status baris satuan. Null = belum disubmit. Harus selaras dengan submission_id. */
  submitStatus: submitStatusEnum('submit_status'),
  // Checklist belanja (live shopping): true = barang sudah didapat/dibeli di toko.
  obtained: boolean().notNull().default(false),
  // Bundling (paket). `is_bundle` = true untuk bundle baru; bundle lama yang
  // namanya digabung " + " tetap false dan tidak punya item_components.
  isBundle: boolean('is_bundle').notNull().default(false),
  // Diisi hanya untuk barang dari produk partner.
  partnerVariantId: uuid('partner_variant_id').references(
    () => partnerVariants.id,
    { onDelete: 'set null' },
  ),
  // Diisi kalau baris ini memakai paket. Di-set null kalau aturan dihapus.
  partnerRuleId: uuid('partner_rule_id').references(
    () => partnerPricingRules.id,
    { onDelete: 'set null' },
  ),
  // HPP per unit baris ini (harga paket untuk bundle, harga varian untuk satuan).
  // Disimpan sebagai snapshot supaya tidak berubah saat aturan diubah/dihapus.
  hpp: decimal({ precision: 12, scale: 2 }),
  // Snapshot aturan paket, supaya paket tetap bisa ditampilkan setelah aturan dihapus.
  ruleName: varchar('rule_name'),
  ruleMinQty: integer('rule_min_qty'),
  /**
   * Alur pengganti: baris disanggah yang digantikan barang ini. Satu dari dua
   * kolom terisi: barang satuan disanggah, atau komponen paket disanggah.
   * Pengganti selalu dikirim sebagai barang satuan; tautannya ikut pindah saat
   * barang dipaketkan (FIFO) atau paketnya dibongkar.
   */
  replacesItemId: uuid('replaces_item_id'),
  replacesComponentId: uuid('replaces_component_id').references(
    (): AnyPgColumn => itemComponents.id,
    { onDelete: 'set null' },
  ),
  /**
   * Untuk baris disanggah: jastiper (atau partner lewat "tagih apa adanya")
   * memutuskan barang ini tidak diganti.
   */
  replacementWaivedAt: timestamp('replacement_waived_at', {
    withTimezone: true,
  }),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
}, (table) => [
  check(
    'items_submit_pair',
    sql`(${table.submitStatus} is null) = (${table.submissionId} is null)`,
  ),
  // Daftar submit, tagihan, dan riwayat membaca barang per submit.
  index('items_submission_idx').on(table.submissionId),
  foreignKey({
    columns: [table.replacesItemId],
    foreignColumns: [table.id],
    name: 'items_replaces_fk',
  }).onDelete('set null'),
  index('items_replaces_idx').on(table.replacesItemId),
  index('items_replaces_component_idx').on(table.replacesComponentId),
])

// Isi sebuah bundle, satu baris per barang. Total pcs = items.qty * qty di sini.
// Nama, ukuran, dan variasi disimpan sebagai snapshot.
export const itemComponents = pgTable(
  'item_components',
  {
    id: uuid().primaryKey().defaultRandom(),
    itemId: uuid('item_id')
      .notNull()
      .references(() => items.id, { onDelete: 'cascade' }),
    partnerVariantId: uuid('partner_variant_id').references(
      () => partnerVariants.id,
      { onDelete: 'set null' },
    ),
    productName: varchar('product_name').notNull(),
    size: varchar(),
    variation: varchar(),
    qty: integer().notNull().default(1),
    /** Submit tempat komponen ini diajukan. Null = belum disubmit. */
    submissionId: uuid('submission_id').references(
      () => eventSubmissions.id,
      { onDelete: 'set null' },
    ),
    /** Status komponen. Null = belum disubmit. Harus selaras dengan submission_id. */
    submitStatus: submitStatusEnum('submit_status'),
    // Waktu asli item satuan masuk. Dipakai FIFO saat komponen kembali ke satuan.
    addedAt: timestamp('added_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    /**
     * Tautan pengganti, sama dengan kolom bernama sama di `items`. Pengganti
     * selalu dikirim sebagai barang satuan; setelah disetujui, barang itu bisa
     * dipaketkan (FIFO) atau dibongkar lagi, dan tautannya ikut pindah.
     */
    replacesItemId: uuid('replaces_item_id').references(
      (): AnyPgColumn => items.id,
      { onDelete: 'set null' },
    ),
    replacesComponentId: uuid('replaces_component_id'),
    /**
     * Untuk komponen disanggah: diputuskan tidak diganti (oleh jastiper, atau
     * partner lewat "tagih apa adanya"). Pcs lain di paket ditagih apa adanya.
     */
    replacementWaivedAt: timestamp('replacement_waived_at', {
      withTimezone: true,
    }),
  },
  (table) => [
    index('item_components_item_idx').on(table.itemId),
    index('item_components_variant_idx').on(table.partnerVariantId),
    index('item_components_submission_idx').on(table.submissionId),
    foreignKey({
      columns: [table.replacesComponentId],
      foreignColumns: [table.id],
      name: 'item_components_replaces_fk',
    }).onDelete('set null'),
    index('item_components_replaces_idx').on(table.replacesComponentId),
    index('item_components_replaces_item_idx').on(table.replacesItemId),
    check('item_components_qty_pos', sql`${table.qty} > 0`),
    check(
      'item_components_submit_pair',
      sql`(${table.submitStatus} is null) = (${table.submissionId} is null)`,
    ),
  ],
)

/**
 * Riwayat perpindahan status per pcs, supaya jastiper dan partner bisa
 * menelusuri kenapa sebuah baris berubah (disetujui -> kembali ke satuan,
 * disanggah, dll). Tidak dihapus walau baris asalnya sudah berubah.
 */
export const itemStatusLogs = pgTable(
  'item_status_logs',
  {
    id: uuid().primaryKey().defaultRandom(),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    itemId: uuid('item_id').references(() => items.id, {
      onDelete: 'set null',
    }),
    componentId: uuid('component_id').references(() => itemComponents.id, {
      onDelete: 'set null',
    }),
    submissionId: uuid('submission_id').references(
      () => eventSubmissions.id,
      { onDelete: 'set null' },
    ),
    fromStatus: submitStatusEnum('from_status'),
    toStatus: submitStatusEnum('to_status'),
    qty: integer().notNull(),
    /** Teks alasan singkat, mis. "tidak tersedia dari partner". */
    note: text(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('item_status_logs_event_idx').on(table.eventId),
    index('item_status_logs_item_idx').on(table.itemId),
    index('item_status_logs_component_idx').on(table.componentId),
    check('item_status_logs_qty_nonneg', sql`${table.qty} >= 0`),
  ],
)

// ACTIVITY LOGS
export const activityLogs = pgTable('activity_logs', {
  id: uuid().primaryKey().defaultRandom(),
  /** "Dibuat oleh". Boleh kosong: data milik brand, bukan akun pembuatnya. */
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  brandId: uuid('brand_id')
    .notNull()
    .references(() => brands.id, { onDelete: 'cascade' }),
  action: varchar().notNull(),
  entityType: varchar('entity_type').notNull(),
  entityId: uuid('entity_id').notNull(),
  metadata: jsonb(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})

// RELATIONS

export const usersRelations = relations(users, ({ many }) => ({
  sessions: many(sessions),
  passwordResetTokens: many(passwordResetTokens),
  emailVerificationTokens: many(emailVerificationTokens),
  feeRules: many(feeRules),
  events: many(events),
  activityLogs: many(activityLogs),
  customers: many(customers),
  paymentMethods: many(paymentMethods),
  subscriptions: many(subscriptions),
}))

// Histori langganan milik user. Admin yang memverifikasi (`reviewedBy`) sengaja
// tidak dibuatkan relation supaya relasi user <-> subscriptions tetap satu arah
// dan tidak ambigu waktu dipakai di `db.query`.
export const subscriptionsRelations = relations(subscriptions, ({ one }) => ({
  user: one(users, {
    fields: [subscriptions.userId],
    references: [users.id],
  }),
}))

export const paymentMethodsRelations = relations(paymentMethods, ({ one }) => ({
  user: one(users, { fields: [paymentMethods.userId], references: [users.id] }),
}))

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, { fields: [sessions.userId], references: [users.id] }),
}))

export const passwordResetTokensRelations = relations(
  passwordResetTokens,
  ({ one }) => ({
    user: one(users, {
      fields: [passwordResetTokens.userId],
      references: [users.id],
    }),
  }),
)

export const feeRulesRelations = relations(feeRules, ({ one, many }) => ({
  user: one(users, { fields: [feeRules.userId], references: [users.id] }),
  tiers: many(feeTiers),
  events: many(events),
}))

export const feeTiersRelations = relations(feeTiers, ({ one }) => ({
  feeRule: one(feeRules, {
    fields: [feeTiers.feeRuleId],
    references: [feeRules.id],
  }),
}))

export const eventsRelations = relations(events, ({ one, many }) => ({
  user: one(users, { fields: [events.userId], references: [users.id] }),
  feeRule: one(feeRules, {
    fields: [events.feeRuleId],
    references: [feeRules.id],
  }),
  orders: many(orders),
}))

export const ordersRelations = relations(orders, ({ one, many }) => ({
  event: one(events, { fields: [orders.eventId], references: [events.id] }),
  items: many(items),
}))

export const itemsRelations = relations(items, ({ one, many }) => ({
  order: one(orders, { fields: [items.orderId], references: [orders.id] }),
  components: many(itemComponents),
}))

export const itemComponentsRelations = relations(itemComponents, ({ one }) => ({
  item: one(items, { fields: [itemComponents.itemId], references: [items.id] }),
}))

export const activityLogsRelations = relations(activityLogs, ({ one }) => ({
  user: one(users, { fields: [activityLogs.userId], references: [users.id] }),
}))

export const customersRelations = relations(customers, ({ one }) => ({
  user: one(users, { fields: [customers.userId], references: [users.id] }),
}))

/**
 * Event kalender: daftar acara jastip (bazar, pameran, PO, dll) yang ditampilkan
 * di tab "Event". Beda dari `events` di atas (batch belanja milik brand):
 * tabel ini GLOBAL — diinput admin ALAKA dan terlihat oleh semua brand, jadi
 * tidak punya `brand_id`. Fitur gratis (tidak dikunci PRO).
 *
 * `event_date` bertipe `date` (tanggal kalender polos, tanpa jam/zona), bukan
 * `timestamptz`: yang dibutuhkan kalender hanya "tanggal berapa", dan dengan
 * begitu tidak ada risiko tanggal bergeser sehari akibat konversi zona waktu.
 */
export const calendarEvents = pgTable(
  'calendar_event',
  {
    id: uuid().primaryKey().defaultRandom(),
    name: varchar().notNull(),
    location: varchar().notNull(),
    eventDate: date('event_date', { mode: 'string' }).notNull(),
    /**
     * Tanggal terakhir event (inklusif), format `YYYY-MM-DD`. Null = event
     * sehari (berakhir di `event_date`). Event masih dianggap berjalan sampai
     * 23.59 WIB di tanggal ini; dipakai juga sebagai rentang di kartu event.
     */
    endDate: date('end_date', { mode: 'string' }),
    /**
     * Event online (PO lewat website/chat, tanpa tempat fisik) atau offline.
     * Diatur admin lewat toggle; dipakai filter Lokasi di tab Event user.
     */
    isOnline: boolean('is_online').notNull().default(false),
    /**
     * Diisi saat admin menekan "Akhiri event". Non-null = event sudah
     * diakhiri: hilang dari daftar user walau tanggalnya belum lewat, dan
     * bisa dibuka kembali (kolom dikosongkan lagi).
     */
    endedAt: timestamp('ended_at', { withTimezone: true }),
    /** Deskripsi event di halaman detail. Boleh kosong. */
    description: text(),
    /**
     * Penanda banner, sama polanya dengan `brands.avatar_updated_at`: filenya
     * ada di Netlify Blobs (store `calendar-banners`, key = id event), kolom ini
     * cuma menandai KAPAN terakhir diganti. Null = belum ada banner. Dipakai
     * juga sebagai `?v=` di URL gambar supaya cache browser ikut ganti.
     * Diisi dari UI admin (batch berikutnya).
     */
    bannerUpdatedAt: timestamp('banner_updated_at', { withTimezone: true }),
    /**
     * Link unduh katalog lengkap untuk event partner (mis. PDF di Google
     * Drive), diisi partner di form event. Null = tidak ada katalog. Katalog
     * TIDAK diunggah ke ALAKA. Menggantikan `partners.catalog_url` (level
     * partner), yang tidak dipakai lagi.
     */
    catalogUrl: varchar('catalog_url'),
    /**
     * Alur slot (hanya event partner): waktu slot pemesanan dibuka dan ditutup,
     * diisi partner. Keduanya terisi = event memakai alur slot (submit, cek,
     * sanggah). Keduanya kosong = alur lama, order jastiper bebas diubah.
     */
    slotOpensAt: timestamp('slot_opens_at', { withTimezone: true }),
    slotClosesAt: timestamp('slot_closes_at', { withTimezone: true }),
    /**
     * Daftar booth event offline (kode booth, brand, area) untuk fitur
     * "Cari Booth" jastiper. Kosong = tombolnya tidak muncul. Sementara diisi
     * lewat `scripts/seed-event-booths.ts`.
     */
    booths: jsonb()
      .$type<EventBooth[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    /**
     * Minimal pembelian untuk submit pertama tiap jastiper, hanya berlaku di
     * event beralur slot. Null = tanpa minimal. Terkunci begitu slot dibuka.
     */
    minPurchaseAmount: decimal('min_purchase_amount', {
      precision: 14,
      scale: 2,
    }),
    /**
     * Jenjang diskon tagihan event ini (lihat `lib/invoice-discount.ts`).
     * Dihitung dari subtotal tiap tagihan saat dibuat; jastiper baru melihat
     * diskonnya di tagihan. Bebas diubah kapan saja, hanya berlaku untuk
     * tagihan baru. Kosong = tanpa diskon.
     */
    discountTiers: jsonb('discount_tiers')
      .$type<Array<DiscountTier>>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    /**
     * Brand yang dipamerkan di event ini, berupa nama bebas (mis. brand skincare
     * yang ikut bazar) — BUKAN relasi ke tabel `brands` (itu brand jastiper).
     */
    exhibitors: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** Admin ALAKA yang menginput. Boleh kosong (mis. data seed). */
    createdBy: uuid('created_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    /**
     * Partner pemilik event (dibuat lewat Partner Portal). Null = event buatan
     * admin ALAKA. SET NULL: kalau partnernya dihapus, event dan jastiper yang
     * sudah ikut tetap utuh — eventnya menjadi event milik admin.
     */
    partnerId: uuid('partner_id').references(() => partners.id, {
      onDelete: 'set null',
    }),
    /**
     * Kode gabung event partner (lihat `lib/join-code.ts`). Jastiper hanya bisa
     * ikut event partner dengan kode ini (biasanya lewat link `/gabung/<kode>`
     * yang dibagikan partner di grup WA) atau lewat permintaan bergabung yang
     * disetujui partner. Partner bisa membuat kode baru; kode lama langsung
     * mati, peserta yang sudah ikut tidak terpengaruh. Null = event admin
     * ALAKA, bebas diikuti.
     */
    joinCode: varchar('join_code'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('calendar_event_date_idx').on(table.eventDate),
    index('calendar_event_partner_idx').on(table.partnerId),
    uniqueIndex('calendar_event_join_code_unique').on(table.joinCode),
    check(
      'calendar_event_min_purchase_pos',
      sql`${table.minPurchaseAmount} > 0`,
    ),
  ],
)

export const eventJoinRequestStatusEnum = pgEnum('event_join_request_status', [
  'menunggu',
  'disetujui',
  'ditolak',
])

/**
 * Permintaan bergabung ke event partner dari jastiper yang tidak punya kode
 * gabung. Partner menyetujui (brand langsung ikut event) atau menolak. Satu
 * brand hanya bisa meminta sekali per event; yang ditolak tidak bisa meminta
 * lagi, tapi tetap bisa ikut kalau mendapat kodenya.
 */
export const eventJoinRequests = pgTable(
  'event_join_requests',
  {
    id: uuid().primaryKey().defaultRandom(),
    calendarEventId: uuid('calendar_event_id')
      .notNull()
      .references(() => calendarEvents.id, { onDelete: 'cascade' }),
    brandId: uuid('brand_id')
      .notNull()
      .references(() => brands.id, { onDelete: 'cascade' }),
    /** Akun yang menekan "Minta bergabung"; jadi pembuat event belanjanya. */
    userId: uuid('user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    /** Pesan singkat untuk partner. Boleh kosong. */
    message: text(),
    status: eventJoinRequestStatusEnum().notNull().default('menunggu'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('event_join_requests_event_brand_unique').on(
      table.calendarEventId,
      table.brandId,
    ),
    index('event_join_requests_event_status_idx').on(
      table.calendarEventId,
      table.status,
    ),
  ],
)

export const subscriptionSettings = pgTable('subscription_settings', {
  id: uuid().primaryKey().defaultRandom(),
  qrisImage: text('qris_image'), // data URL base64, sama pola dengan payment_methods.qris_image
  /**
   * Payload QRIS statis mentah (string EMVCo MPM), disimpan agar bisa dikonversi
   * ke QRIS dinamis dengan nominal `proPrice` di sisi client saat member membuka
   * modal upgrade. Nullable: admin lama yang belum upload ulang tetap jalan lewat
   * fallback qrisImage statis.
   */
  qrisString: text('qris_string'),
  /** Harga membership PRO saat ini. Di-snapshot ke subscriptions.amount tiap kali ada pengajuan baru. */
  proPrice: decimal('pro_price', { precision: 12, scale: 2 })
    .notNull()
    .default('0'),
  /**
   * Harga awal (dicoret) untuk menampilkan diskon ke member. Murni tampilan:
   * nominal yang ditransfer tetap `proPrice`. Null = tidak ada harga coret.
   */
  originalPrice: decimal('original_price', { precision: 12, scale: 2 }),
  /**
   * Biaya admin ALAKA untuk partner, dalam persen dari harga produk di tagihan
   * partner yang lunas. Di-snapshot ke `invoices.admin_fee_percent` saat fee
   * dipotong, jadi mengubahnya tidak memengaruhi tagihan yang sudah lunas.
   */
  adminFeePercent: decimal('admin_fee_percent', { precision: 5, scale: 2 })
    .notNull()
    .default('0'),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedBy: uuid('updated_by').references(() => users.id, {
    onDelete: 'set null',
  }),
}, (table) => [
  check(
    'subscription_settings_admin_fee_percent_range',
    sql`${table.adminFeePercent} >= 0 and ${table.adminFeePercent} <= 100`,
  ),
])

export const subscriptionSettingsRelations = relations(
  subscriptionSettings,
  ({ one }) => ({
    updatedByUser: one(users, {
      fields: [subscriptionSettings.updatedBy],
      references: [users.id],
    }),
  }),
)

export const emailVerificationTokensRelations = relations(
  emailVerificationTokens,
  ({ one }) => ({
    user: one(users, {
      fields: [emailVerificationTokens.userId],
      references: [users.id],
    }),
  }),
)

// PARTNER PORTAL
// Partner = brand/penyelenggara yang memamerkan produk di event kalender dan
// mengelola katalog + event-nya sendiri lewat `/partner`. Akunnya SENGAJA
// terpisah dari `users` (yang selalu terikat ke satu brand jastiper lewat
// `users.brand_id NOT NULL`): satu partner = satu login, jadi semua alur akun
// jastiper (trial, langganan, tim, data bisnis) tidak tersentuh. Login-nya
// tetap lewat halaman `/login` yang sama (lihat `loginUser`).
//
// Email partner TIDAK boleh sama dengan email di `users` — dijaga di kode
// (`partner-queries.ts`, `registerUser`, callback Google, undangan admin brand).
export const partners = pgTable(
  'partners',
  {
    id: uuid().primaryKey().defaultRandom(),
    name: varchar().notNull(),
    /** Email login. Selalu huruf kecil (dijaga check di bawah). */
    email: varchar().notNull().unique(),
    /** Null = undangan belum diterima (kata sandi belum dibuat). */
    passwordHash: varchar('password_hash'),
    /** Nomor WhatsApp partner (format lokal). Opsional. */
    waNumber: varchar('wa_number'),
    /**
     * Rekening tujuan pembayaran tagihan jastiper. Ketiganya terisi bersama
     * atau kosong bersama (dijaga aturan profil). Null = belum diisi.
     */
    bankName: varchar('bank_name'),
    bankAccountNumber: varchar('bank_account_number'),
    bankAccountName: varchar('bank_account_name'),
    /** Kapan undangan diterima & kata sandi dibuat. Null = masih "Diundang". */
    activatedAt: timestamp('activated_at', { withTimezone: true }),
    /**
     * Dinonaktifkan admin. Terisi = tidak bisa login/atur ulang/terima undangan
     * dan semua sesinya dimatikan; datanya (produk, event) tetap utuh dan bisa
     * diaktifkan lagi. Null = normal.
     */
    disabledAt: timestamp('disabled_at', { withTimezone: true }),
    /**
     * Katalog PDF partner (satu berkas per partner, tampil di halaman semua
     * event miliknya). Berkasnya di Netlify Blobs dengan key = id partner;
     * kolom ini hanya metadata. Semua null = belum ada katalog.
     */
    catalogPdfName: varchar('catalog_pdf_name'),
    catalogPdfSize: integer('catalog_pdf_size'),
    catalogPdfUpdatedAt: timestamp('catalog_pdf_updated_at', {
      withTimezone: true,
    }),
    /**
     * [TIDAK DIPAKAI LAGI — diganti `calendar_event.catalog_url`, link per
     * event; isinya sudah disalin ke event milik partner lewat migrasi 0031.]
     * Link unduh katalog yang ditempel partner (mis. dari Google Drive). Ini
     * PENGGANTI unggah PDF: kolom `catalog_pdf_*` di atas tidak dipakai lagi dan
     * dibiarkan dulu (bukan dihapus) sampai dipastikan tidak ada data yang perlu
     * dibersihkan. Null = belum ada link.
     */
    catalogUrl: varchar('catalog_url'),
    /**
     * Kapan logo terakhir diganti; null = belum ada logo. Berkasnya di Netlify
     * Blobs dengan key = id partner; nilai ini dipakai sebagai `?v=` URL logo.
     */
    logoUpdatedAt: timestamp('logo_updated_at', { withTimezone: true }),
    /**
     * Saldo kredit partner (cache dari `partner_credit_ledger`). Bertambah lewat
     * top up, berkurang saat biaya admin dipotong. Boleh negatif: negatif =
     * tunggakan biaya admin yang tertutup otomatis oleh top up berikutnya.
     * Hanya diubah bersama insert ledger di transaksi yang sama.
     */
    creditBalance: decimal('credit_balance', { precision: 14, scale: 2 })
      .notNull()
      .default('0'),
    /** Admin ALAKA yang mendaftarkan. Dikosongkan kalau akunnya dihapus. */
    createdBy: uuid('created_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    check(
      'partners_email_lowercase',
      sql`${table.email} = lower(${table.email})`,
    ),
  ],
)

// Sesi login partner (cookie terpisah dari sesi jastiper/admin).
export const partnerSessions = pgTable(
  'partner_sessions',
  {
    id: uuid().primaryKey().defaultRandom(),
    partnerId: uuid('partner_id')
      .notNull()
      .references(() => partners.id, { onDelete: 'cascade' }),
    // Hash sha256 dari token cookie (`lib/session-token.ts`), bukan token mentah.
    token: varchar().notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('partner_sessions_partner_idx').on(table.partnerId),
    index('partner_sessions_expires_idx').on(table.expiresAt),
  ],
)

// Token undangan partner: hanya hash sha256 yang disimpan (pola sama dengan
// `brand_invitations`), sekali pakai (`used_at`), punya masa berlaku. Dipakai
// juga untuk "kirim ulang undangan": token lama dihanguskan, token baru dibuat.
export const partnerInvitationTokens = pgTable(
  'partner_invitation_tokens',
  {
    id: uuid().primaryKey().defaultRandom(),
    partnerId: uuid('partner_id')
      .notNull()
      .references(() => partners.id, { onDelete: 'cascade' }),
    tokenHash: varchar('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('partner_invitation_tokens_partner_idx').on(table.partnerId),
  ],
)

// Katalog produk milik partner. Dikelola partner sendiri lewat `/partner/katalog`.
// Harga dalam rupiah (decimal 12,2 seperti kolom harga lain). Produk tidak
// dihapus, cukup dinonaktifkan (`is_active = false`): nanti produk dipakai di
// event, jadi baris yang sudah terpakai tidak boleh hilang.
export const partnerProducts = pgTable(
  'partner_products',
  {
    id: uuid().primaryKey().defaultRandom(),
    partnerId: uuid('partner_id')
      .notNull()
      .references(() => partners.id, { onDelete: 'cascade' }),
    name: varchar().notNull(),
    /** Kode/SKU buatan partner. Opsional dan tidak harus unik. */
    code: varchar(),
    /** Harga induk. Dipakai hanya kalau `has_variants` = false. */
    price: decimal('price', { precision: 12, scale: 2 }),
    /** Toggle "Buat varian". Kalau true, harga ada di tiap varian. */
    hasVariants: boolean('has_variants').notNull().default(false),
    description: text(),
    isActive: boolean('is_active').notNull().default(true),
    /** Kapan foto terakhir diganti; null = belum ada foto. Dipakai sebagai `?v=`. */
    photoUpdatedAt: timestamp('photo_updated_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('partner_products_partner_idx').on(table.partnerId),
    check('partner_products_price_nonneg', sql`${table.price} >= 0`),
    check(
      'partner_products_price_required',
      sql`${table.hasVariants} OR ${table.price} IS NOT NULL`,
    ),
  ],
)

// Produk yang dibawa partner ke satu event. Partner memilih sebagian dari
// katalognya sendiri untuk tiap event (tab "Produk" di detail event). Baris ikut
// terhapus bersama event atau produknya, jadi tidak ada tautan yatim. Harga
// selalu harga katalog — belum ada harga khusus per event.
export const partnerEventProducts = pgTable(
  'partner_event_products',
  {
    calendarEventId: uuid('calendar_event_id')
      .notNull()
      .references(() => calendarEvents.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => partnerProducts.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.calendarEventId, table.productId] }),
    index('partner_event_products_product_idx').on(table.productId),
  ],
)

// ===== Katalog varian partner =====
// Grup opsi per produk. Nama grup dikunci ke dua jenis: ukuran dan variasi.
export const partnerOptionTypeEnum = pgEnum('partner_option_type', [
  'ukuran',
  'variasi',
])

export const partnerOptionGroups = pgTable(
  'partner_option_groups',
  {
    id: uuid().primaryKey().defaultRandom(),
    partnerProductId: uuid('partner_product_id')
      .notNull()
      .references(() => partnerProducts.id, { onDelete: 'cascade' }),
    type: partnerOptionTypeEnum().notNull(),
    position: integer().notNull().default(0),
  },
  (table) => [
    uniqueIndex('partner_option_groups_product_type_uq').on(
      table.partnerProductId,
      table.type,
    ),
  ],
)

// Nilai di dalam grup, misalnya S/M/L atau Marine Cove. Nama bebas diisi partner.
// `image_url` hanya dipakai di grup variasi (foto motif).
export const partnerOptionValues = pgTable(
  'partner_option_values',
  {
    id: uuid().primaryKey().defaultRandom(),
    optionGroupId: uuid('option_group_id')
      .notNull()
      .references(() => partnerOptionGroups.id, { onDelete: 'cascade' }),
    name: varchar().notNull(),
    position: integer().notNull().default(0),
    imageUrl: varchar('image_url'),
  },
  (table) => [
    uniqueIndex('partner_option_values_group_name_uq').on(
      table.optionGroupId,
      table.name,
    ),
  ],
)

// Satu baris per kombinasi yang benar-benar dijual. Kombinasi yang tidak dijual
// tidak punya baris. Kolom stok dan pre-order disiapkan, belum dipakai.
export const partnerVariants = pgTable(
  'partner_variants',
  {
    id: uuid().primaryKey().defaultRandom(),
    partnerProductId: uuid('partner_product_id')
      .notNull()
      .references(() => partnerProducts.id, { onDelete: 'cascade' }),
    price: decimal('price', { precision: 12, scale: 2 }).notNull(),
    sku: varchar(),
    isActive: boolean('is_active').notNull().default(true),
    trackStock: boolean('track_stock').notNull().default(false),
    /**
     * Stok varian; default 0 = habis, tidak boleh negatif. Produk tanpa varian
     * menyimpan stoknya di varian Standar. Berkurang saat partner menekan
     * "Selesai dicek" (jumlah yang disetujui).
     */
    stockQty: integer('stock_qty').notNull().default(0),
    allowPreorder: boolean('allow_preorder').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('partner_variants_product_idx').on(table.partnerProductId),
    check('partner_variants_price_nonneg', sql`${table.price} >= 0`),
    check('partner_variants_stock_nonneg', sql`${table.stockQty} >= 0`),
  ],
)

// Penghubung varian ke nilainya. Setiap varian punya tepat satu nilai per grup;
// aturan ini dijaga di aplikasi.
export const partnerVariantValues = pgTable(
  'partner_variant_values',
  {
    variantId: uuid('variant_id')
      .notNull()
      .references(() => partnerVariants.id, { onDelete: 'cascade' }),
    optionValueId: uuid('option_value_id')
      .notNull()
      .references(() => partnerOptionValues.id, { onDelete: 'cascade' }),
  },
  (table) => [
    primaryKey({ columns: [table.variantId, table.optionValueId] }),
    index('partner_variant_values_option_idx').on(table.optionValueId),
  ],
)

// Aturan paket milik partner, misalnya "3 pcs Rp100.000". `bundle_price` adalah
// HPP per paket (harga beli jastiper ke partner).
export const partnerPricingRules = pgTable(
  'partner_pricing_rules',
  {
    id: uuid().primaryKey().defaultRandom(),
    partnerId: uuid('partner_id')
      .notNull()
      .references(() => partners.id, { onDelete: 'cascade' }),
    name: varchar().notNull(),
    minQty: integer('min_qty').notNull(),
    bundlePrice: decimal('bundle_price', { precision: 12, scale: 2 }).notNull(),
    isActive: boolean('is_active').notNull().default(true),
    position: integer().notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('partner_pricing_rules_partner_idx').on(table.partnerId),
    check('partner_pricing_rules_min_qty_pos', sql`${table.minQty} > 0`),
    check('partner_pricing_rules_price_nonneg', sql`${table.bundlePrice} >= 0`),
  ],
)

// Notifikasi perubahan/penghapusan aturan paket untuk jastiper yang punya
// barang dari aturan itu di event tersebut. Pesanan yang sudah tercatat tidak
// ikut berubah; ini hanya pemberitahuan (banner di halaman event jastiper).
export const partnerRuleNotices = pgTable(
  'partner_rule_notices',
  {
    id: uuid().primaryKey().defaultRandom(),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    ruleName: varchar('rule_name').notNull(),
    changeType: varchar('change_type').notNull(), // 'updated' | 'deleted'
    affectedItems: integer('affected_items').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    dismissedAt: timestamp('dismissed_at', { withTimezone: true }),
  },
  (table) => [index('partner_rule_notices_event_idx').on(table.eventId)],
)

// Produk yang masuk sebuah aturan. Satu produk hanya boleh di satu aturan,
// dijaga oleh unique pada partner_product_id.
export const partnerRuleProducts = pgTable(
  'partner_rule_products',
  {
    ruleId: uuid('rule_id')
      .notNull()
      .references(() => partnerPricingRules.id, { onDelete: 'cascade' }),
    partnerProductId: uuid('partner_product_id')
      .notNull()
      .references(() => partnerProducts.id, { onDelete: 'cascade' }),
  },
  (table) => [primaryKey({ columns: [table.ruleId, table.partnerProductId] })],
)

// Ukuran yang ikut aturan paket, per produk di aturan, dicocokkan dengan nama
// nilai ukuran pada varian produk itu (mis. "S", "XL", "40"). Dipilih eksplisit
// saat produk ditambahkan ke aturan: ukuran baru yang ditambah partner ke produk
// tidak otomatis ikut. Produk tanpa ukuran tidak punya baris di sini. Satu
// produk boleh masuk beberapa aturan selama ukurannya tidak tumpang tindih
// (dicek di server). Baris ikut terhapus saat produk dikeluarkan dari aturan.
export const partnerRuleProductSizes = pgTable(
  'partner_rule_product_sizes',
  {
    ruleId: uuid('rule_id').notNull(),
    partnerProductId: uuid('partner_product_id').notNull(),
    sizeName: varchar('size_name').notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.ruleId, table.partnerProductId, table.sizeName],
    }),
    foreignKey({
      name: 'partner_rule_product_sizes_rule_product_fk',
      columns: [table.ruleId, table.partnerProductId],
      foreignColumns: [
        partnerRuleProducts.ruleId,
        partnerRuleProducts.partnerProductId,
      ],
    }).onDelete('cascade'),
  ],
)

// Token atur ulang kata sandi PARTNER. Pola sama dengan `password_reset_tokens`
// (hanya hash sha256 yang disimpan, sekali pakai, ada masa berlaku), dipisah
// karena akun partner ada di tabel sendiri. `used_at` juga dipakai untuk
// menghanguskan token lama saat partner meminta link baru — barisnya TIDAK
// dihapus, supaya hitungan batas permintaan per jendela waktu tetap benar.
export const partnerPasswordResetTokens = pgTable(
  'partner_password_reset_tokens',
  {
    id: uuid().primaryKey().defaultRandom(),
    partnerId: uuid('partner_id')
      .notNull()
      .references(() => partners.id, { onDelete: 'cascade' }),
    tokenHash: varchar('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('partner_password_reset_tokens_partner_idx').on(table.partnerId),
  ],
)

// NOTIFIKASI JASTIPER
// Satu baris = satu notifikasi. brand_id null = broadcast ke semua brand jastiper.
// `target` menentukan ke mana notifikasi diarahkan saat diklik; `calendar_event_id`
// dipakai hanya kalau target = 'kalender' dan notifikasinya tentang satu event.
export const notifications = pgTable(
  'notifications',
  {
    id: uuid().primaryKey().defaultRandom(),
    brandId: uuid('brand_id').references(() => brands.id, {
      onDelete: 'cascade',
    }),
    kind: varchar().notNull(), // 'event_baru' | 'info_alaka' | 'status_pesanan' | 'slot_dibuka' | 'pengingat_minimal' | 'minimal_pembelian'
    title: varchar().notNull(),
    body: text(),
    target: varchar().notNull().default('none'), // 'none' | 'beranda' | 'kalender' | 'keuangan' | 'profil' | 'event'
    calendarEventId: uuid('calendar_event_id').references(
      () => calendarEvents.id,
      { onDelete: 'set null' },
    ),
    /**
     * Event belanja jastiper yang dituju kalau target = 'event' (mis. status
     * pesanan di event partner berubah). CASCADE: notifikasinya ikut hilang
     * kalau event belanjanya dihapus.
     */
    eventId: uuid('event_id').references(() => events.id, {
      onDelete: 'cascade',
    }),
    /**
     * Kunci anti-dobel untuk notifikasi yang dibuat otomatis saat app dibuka
     * (mis. `slot_dibuka:<eventId>`). Null = tanpa pengaman.
     */
    dedupKey: varchar('dedup_key'),
    /**
     * Tagihan partner yang dibuka saat notifikasi `tagihan` diklik. SET NULL:
     * kalau tagihannya hilang, klik jatuh ke halaman event (`eventId`).
     */
    invoiceId: uuid('invoice_id').references((): AnyPgColumn => invoices.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('notifications_brand_created_idx').on(table.brandId, table.createdAt),
    uniqueIndex('notifications_dedup_key_unique').on(table.dedupKey),
  ],
)

// Penanda notifikasi sudah dibaca, per user (bukan per brand).
export const notificationReads = pgTable(
  'notification_reads',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    notificationId: uuid('notification_id')
      .notNull()
      .references(() => notifications.id, { onDelete: 'cascade' }),
    readAt: timestamp('read_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.notificationId] })],
)

/**
 * Status tagihan partner ke jastiper.
 * ditagih -> menunggu_review (jastiper klaim bayar + bukti) -> lunas (partner
 * konfirmasi). Partner bisa menolak bukti: kembali ke ditagih. Dibatalkan hanya
 * dari ditagih.
 */
export const invoiceStatusEnum = pgEnum('invoice_status', [
  'ditagih',
  'dibatalkan',
  'menunggu_review',
  'lunas',
])

/**
 * Tagihan partner untuk satu jastiper di satu event partner. Satu tagihan
 * berisi satu atau lebih submit utuh. `onDelete: 'restrict'` disengaja: event
 * atau submit yang sudah ditagih tidak boleh hilang diam-diam.
 */
export const invoices = pgTable(
  'invoices',
  {
    id: uuid().primaryKey().defaultRandom(),
    /** Nomor urut global, ditampilkan sebagai "INV-000123". */
    number: bigint('number', { mode: 'number' })
      .notNull()
      .generatedAlwaysAsIdentity(),
    calendarEventId: uuid('calendar_event_id')
      .notNull()
      .references(() => calendarEvents.id, { onDelete: 'restrict' }),
    partnerId: uuid('partner_id')
      .notNull()
      .references(() => partners.id, { onDelete: 'restrict' }),
    /** Event belanja jastiper. */
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'restrict' }),
    brandId: uuid('brand_id')
      .notNull()
      .references(() => brands.id, { onDelete: 'restrict' }),
    status: invoiceStatusEnum().notNull().default('ditagih'),
    /** Total yang dibayar jastiper: subtotal dikurangi diskon. */
    totalAmount: decimal('total_amount', { precision: 14, scale: 2 }).notNull(),
    /**
     * Jumlah baris tagihan sebelum diskon. Null = tagihan dibuat sebelum fitur
     * diskon ada (subtotal = total).
     */
    subtotalAmount: decimal('subtotal_amount', { precision: 14, scale: 2 }),
    discountAmount: decimal('discount_amount', { precision: 14, scale: 2 })
      .notNull()
      .default('0'),
    /** Salinan jenjang diskon yang dipakai. Null = tanpa diskon. */
    discountTier: jsonb('discount_tier').$type<DiscountTier>(),
    totalPcs: integer('total_pcs').notNull(),
    sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    cancelReason: text('cancel_reason'),
    /** Jastiper menekan "Sudah bayar" (bersama bukti). */
    paidClaimedAt: timestamp('paid_claimed_at', { withTimezone: true }),
    /** Partner menandai lunas. */
    paidConfirmedAt: timestamp('paid_confirmed_at', { withTimezone: true }),
    /** Bukti bayar ada di Blobs (key `invoice-<id>`). */
    paymentProofStored: boolean('payment_proof_stored').notNull().default(false),
    /** Alasan partner menolak bukti terakhir; dikosongkan saat jastiper klaim lagi. */
    paymentRejectReason: text('payment_reject_reason'),
    /**
     * Snapshot biaya admin ALAKA, diisi saat tagihan ditandai lunas. Null =
     * belum lunas, atau lunas sebelum fitur biaya admin ada (tidak dipotong).
     */
    adminFeePercent: decimal('admin_fee_percent', { precision: 5, scale: 2 }),
    adminFeeAmount: decimal('admin_fee_amount', { precision: 14, scale: 2 }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('invoices_number_unique').on(table.number),
    index('invoices_calendar_event_idx').on(table.calendarEventId),
    index('invoices_brand_event_idx').on(table.brandId, table.eventId),
    check('invoices_discount_nonneg', sql`${table.discountAmount} >= 0`),
    check(
      'invoices_admin_fee_pair',
      sql`(${table.adminFeePercent} is null) = (${table.adminFeeAmount} is null)`,
    ),
  ],
)

/** Submit yang masuk satu tagihan. */
export const invoiceSubmissions = pgTable(
  'invoice_submissions',
  {
    invoiceId: uuid('invoice_id')
      .notNull()
      .references(() => invoices.id, { onDelete: 'cascade' }),
    submissionId: uuid('submission_id')
      .notNull()
      .references(() => eventSubmissions.id, { onDelete: 'restrict' }),
    amount: decimal({ precision: 14, scale: 2 }).notNull(),
    pcs: integer().notNull(),
    /** Terisi saat tagihan dibatalkan: submit bebas ditagih lagi. */
    releasedAt: timestamp('released_at', { withTimezone: true }),
  },
  (table) => [
    primaryKey({ columns: [table.invoiceId, table.submissionId] }),
    // Satu submit hanya boleh ada di satu tagihan aktif.
    uniqueIndex('invoice_submissions_active_unique')
      .on(table.submissionId)
      .where(sql`released_at is null`),
  ],
)

/**
 * Snapshot baris tagihan. Harga katalog live bisa berubah, tagihan tidak boleh
 * ikut berubah.
 */
export const invoiceLines = pgTable(
  'invoice_lines',
  {
    id: uuid().primaryKey().defaultRandom(),
    invoiceId: uuid('invoice_id')
      .notNull()
      .references(() => invoices.id, { onDelete: 'cascade' }),
    submissionId: uuid('submission_id').notNull(),
    /** 'satuan' | 'paket' */
    kind: varchar().notNull(),
    /** Nama produk (ukuran / variasi), atau nama paket beserta isinya. */
    label: text().notNull(),
    qty: integer().notNull(),
    unitPrice: decimal('unit_price', { precision: 14, scale: 2 }).notNull(),
    amount: decimal({ precision: 14, scale: 2 }).notNull(),
  },
  (table) => [index('invoice_lines_invoice_idx').on(table.invoiceId)],
)

/**
 * Harga per barang saat tagihan dibuat, untuk kolom harga di halaman cek
 * partner. `invoice_lines` menggabungkan isi paket jadi satu label, jadi
 * harganya tidak bisa dipasangkan balik ke barang; tabel ini menyimpannya per
 * barang. Tagihan lama (sebelum tabel ini ada) tidak punya baris di sini.
 */
export const invoiceLineItems = pgTable(
  'invoice_line_items',
  {
    id: uuid().primaryKey().defaultRandom(),
    invoiceId: uuid('invoice_id')
      .notNull()
      .references(() => invoices.id, { onDelete: 'cascade' }),
    submissionId: uuid('submission_id').notNull(),
    /** Id barang satuan (`items`) atau isi paket pesanan (`item_components`). */
    itemId: uuid('item_id').notNull(),
    /** 'satuan' | 'paket' */
    kind: varchar().notNull(),
    qty: integer().notNull(),
    /** Satuan: harga per pcs. Paket: harga satu paket. */
    unitPrice: decimal('unit_price', { precision: 14, scale: 2 }).notNull(),
    /** Nama aturan paket, hanya untuk paket. */
    ruleName: text('rule_name'),
    /** Jumlah pcs per paket, hanya untuk paket. */
    bundlePcs: integer('bundle_pcs'),
  },
  (table) => [index('invoice_line_items_invoice_idx').on(table.invoiceId)],
)

// ---------------------------------------------------------------------------
// SALDO KREDIT PARTNER
// Partner top up saldo lewat Midtrans (dulu QRIS manual yang diverifikasi
// admin). Saldo dipakai membayar biaya admin ALAKA yang dipotong
// saat tagihan partner lunas. Saldo tidak bisa ditarik.
// ---------------------------------------------------------------------------

/** Cara top up. `manual_qris` hanya untuk data lama; top up baru lewat `midtrans`. */
export const partnerTopupMethodEnum = pgEnum('partner_topup_method', [
  'manual_qris',
  'midtrans',
])

/**
 * - pending  : menunggu verifikasi admin (manual) / pembayaran (gateway)
 * - approved : uang diterima, saldo sudah ditambah lewat ledger
 * - rejected : ditolak admin (bukti tidak valid) / gagal di gateway
 */
export const partnerTopupStatusEnum = pgEnum('partner_topup_status', [
  'pending',
  'approved',
  'rejected',
])

/** Pengajuan top up saldo partner. Satu baris = satu pembayaran. */
export const partnerTopups = pgTable(
  'partner_topups',
  {
    id: uuid().primaryKey().defaultRandom(),
    partnerId: uuid('partner_id')
      .notNull()
      .references(() => partners.id, { onDelete: 'cascade' }),
    /** Nominal top up (salah satu `PARTNER_TOPUP_AMOUNTS`). */
    amount: decimal({ precision: 14, scale: 2 }).notNull(),
    method: partnerTopupMethodEnum().notNull().default('manual_qris'),
    status: partnerTopupStatusEnum().notNull().default('pending'),
    /** Id transaksi di payment gateway (order_id Midtrans). Null untuk manual. */
    externalId: varchar('external_id'),
    /** Token Snap untuk melanjutkan pembayaran yang belum selesai. */
    snapToken: varchar('snap_token'),
    /** Batas waktu pembayaran Snap; lewat dari ini baris pending dianggap kedaluwarsa. */
    paymentExpiresAt: timestamp('payment_expires_at', { withTimezone: true }),
    /** Bukti transfer ada di Blobs (store `payment-proofs`, key = id top up). */
    paymentProofStored: boolean('payment_proof_stored')
      .notNull()
      .default(false),
    /** Kapan partner mengaku sudah bayar (manual) / gateway melaporkan lunas. */
    paidAt: timestamp('paid_at', { withTimezone: true }),
    reviewedBy: uuid('reviewed_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    reviewNote: text('review_note'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('partner_topups_partner_created_idx').on(
      table.partnerId,
      table.createdAt,
    ),
    index('partner_topups_status_idx').on(table.status),
    uniqueIndex('partner_topups_external_id_unique').on(table.externalId),
    // Maksimal satu top up yang menunggu (verifikasi admin / pembayaran) per partner.
    uniqueIndex('partner_topups_pending_unique')
      .on(table.partnerId)
      .where(sql`status = 'pending'`),
    check('partner_topups_amount_min', sql`${table.amount} >= 10000`),
  ],
)

/**
 * - topup      : + nominal top up yang disetujui (`topup_id` wajib)
 * - admin_fee  : − biaya admin dari tagihan lunas (`invoice_id` wajib)
 * - adjustment : ± koreksi manual admin ALAKA (`note` wajib)
 */
export const partnerCreditEntryTypeEnum = pgEnum('partner_credit_entry_type', [
  'topup',
  'admin_fee',
  'adjustment',
])

/**
 * Buku besar saldo partner, append-only (tidak pernah diubah/dihapus).
 * `SUM(amount)` per partner = `partners.credit_balance`; `balance_after`
 * menyimpan saldo setelah baris ini supaya riwayat mudah dibaca dan diaudit.
 */
export const partnerCreditLedger = pgTable(
  'partner_credit_ledger',
  {
    id: uuid().primaryKey().defaultRandom(),
    partnerId: uuid('partner_id')
      .notNull()
      .references(() => partners.id, { onDelete: 'cascade' }),
    type: partnerCreditEntryTypeEnum().notNull(),
    /** Bertanda: positif menambah saldo, negatif mengurangi. */
    amount: decimal({ precision: 14, scale: 2 }).notNull(),
    balanceAfter: decimal('balance_after', { precision: 14, scale: 2 }).notNull(),
    topupId: uuid('topup_id').references(() => partnerTopups.id, {
      // no action (dicek di akhir statement) supaya cascade hapus partner
      // yang menghapus top up dan ledger bersamaan tidak gagal.
      onDelete: 'no action',
    }),
    /** Tagihan tidak boleh hilang selama fee-nya tercatat. */
    invoiceId: uuid('invoice_id').references(() => invoices.id, {
      onDelete: 'no action',
    }),
    note: text(),
    /** Admin ALAKA yang menyetujui top up / membuat koreksi. */
    createdBy: uuid('created_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('partner_credit_ledger_partner_created_idx').on(
      table.partnerId,
      table.createdAt,
    ),
    // Satu top up hanya sekali masuk saldo; satu tagihan hanya sekali kena fee.
    uniqueIndex('partner_credit_ledger_topup_unique').on(table.topupId),
    uniqueIndex('partner_credit_ledger_invoice_unique').on(table.invoiceId),
    check('partner_credit_ledger_amount_nonzero', sql`${table.amount} <> 0`),
    check(
      'partner_credit_ledger_type_refs',
      sql`(${table.type} = 'topup' and ${table.topupId} is not null and ${table.invoiceId} is null and ${table.amount} > 0)
        or (${table.type} = 'admin_fee' and ${table.invoiceId} is not null and ${table.topupId} is null and ${table.amount} < 0)
        or (${table.type} = 'adjustment' and ${table.topupId} is null and ${table.invoiceId} is null and ${table.note} is not null)`,
    ),
  ],
)

// NOTIFIKASI PARTNER
// Satu baris = satu notifikasi untuk satu partner (tanpa broadcast), jadi status
// dibaca cukup satu kolom `read_at` (null = belum dibaca). `link` = path
// Partner Portal tujuan saat diklik (null = tidak bisa diklik).
export const partnerNotifications = pgTable(
  'partner_notifications',
  {
    id: uuid().primaryKey().defaultRandom(),
    partnerId: uuid('partner_id')
      .notNull()
      .references(() => partners.id, { onDelete: 'cascade' }),
    kind: varchar().notNull(), // 'jastiper_ikut' | 'bukti_bayar' | 'topup_disetujui' | 'topup_ditolak'
    title: varchar().notNull(),
    body: text(),
    link: varchar(),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('partner_notifications_partner_created_idx').on(
      table.partnerId,
      table.createdAt,
    ),
  ],
)
