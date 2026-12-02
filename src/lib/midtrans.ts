// Klien API Midtrans (server-only: memakai server key). Tidak menyentuh db;
// penerapan hasil pembayaran ada di `midtrans-payments.ts`.
//
// Env:
// - MIDTRANS_SERVER_KEY      : server key (sandbox "SB-Mid-server-…" / production)
// - MIDTRANS_CLIENT_KEY      : client key, dikirim ke browser untuk memuat snap.js
// - MIDTRANS_IS_PRODUCTION   : "true" untuk production, selain itu sandbox
import { createHash, timingSafeEqual } from 'node:crypto'
import { SNAP_EXPIRY_MINUTES } from './midtrans-rules'

export type MidtransConfig = {
  serverKey: string
  clientKey: string
  isProduction: boolean
}

export function getMidtransConfig(): MidtransConfig {
  const serverKey = process.env.MIDTRANS_SERVER_KEY?.trim()
  const clientKey = process.env.MIDTRANS_CLIENT_KEY?.trim()
  if (!serverKey || !clientKey) {
    throw new Error('Pembayaran online belum dikonfigurasi. Hubungi admin ALAKA.')
  }
  return {
    serverKey,
    clientKey,
    isProduction: process.env.MIDTRANS_IS_PRODUCTION === 'true',
  }
}

function snapBaseUrl(config: MidtransConfig) {
  return config.isProduction
    ? 'https://app.midtrans.com'
    : 'https://app.sandbox.midtrans.com'
}

function coreBaseUrl(config: MidtransConfig) {
  return config.isProduction
    ? 'https://api.midtrans.com'
    : 'https://api.sandbox.midtrans.com'
}

function authHeader(config: MidtransConfig) {
  return `Basic ${Buffer.from(`${config.serverKey}:`).toString('base64')}`
}

export type SnapTransactionInput = {
  orderId: string
  amount: number
  itemName: string
  itemId: string
  customer: { name: string; email: string }
}

/** Buat transaksi Snap. Token dipakai `window.snap.pay()` di browser. */
export async function createSnapTransaction(
  input: SnapTransactionInput,
): Promise<{ token: string; redirectUrl: string }> {
  const config = getMidtransConfig()
  const res = await fetch(`${snapBaseUrl(config)}/snap/v1/transactions`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: authHeader(config),
    },
    body: JSON.stringify({
      transaction_details: {
        order_id: input.orderId,
        gross_amount: input.amount,
      },
      item_details: [
        {
          id: input.itemId,
          price: input.amount,
          quantity: 1,
          // Midtrans memotong nama item di 50 karakter.
          name: input.itemName.slice(0, 50),
        },
      ],
      customer_details: {
        first_name: input.customer.name.slice(0, 255),
        email: input.customer.email,
      },
      expiry: { unit: 'minutes', duration: SNAP_EXPIRY_MINUTES },
    }),
  })
  const body = (await res.json().catch(() => null)) as {
    token?: string
    redirect_url?: string
    error_messages?: Array<string>
  } | null
  if (!res.ok || !body?.token || !body.redirect_url) {
    console.error('Midtrans Snap gagal', res.status, body?.error_messages)
    throw new Error('Gagal membuat pembayaran. Coba lagi sebentar lagi.')
  }
  return { token: body.token, redirectUrl: body.redirect_url }
}

/** Bagian respons status transaksi yang dipakai ALAKA. */
export type MidtransTransactionStatus = {
  order_id: string
  transaction_status: string
  fraud_status?: string
  gross_amount: string
  payment_type?: string
  settlement_time?: string
  transaction_time?: string
}

/**
 * Status transaksi langsung dari API Midtrans (sumber kebenaran, bukan isi
 * webhook). null kalau transaksi belum ada di Midtrans, yaitu pembayar belum
 * memilih metode di popup Snap.
 */
export async function fetchMidtransStatus(
  orderId: string,
): Promise<MidtransTransactionStatus | null> {
  const config = getMidtransConfig()
  const res = await fetch(
    `${coreBaseUrl(config)}/v2/${encodeURIComponent(orderId)}/status`,
    {
      headers: { Accept: 'application/json', Authorization: authHeader(config) },
    },
  )
  const body = (await res.json().catch(() => null)) as
    | (MidtransTransactionStatus & { status_code?: string; status_message?: string })
    | null
  // Midtrans membalas HTTP 200 dengan status_code "404" untuk order yang belum ada.
  if (body?.status_code === '404' || res.status === 404) return null
  if (!res.ok || !body?.transaction_status) {
    console.error('Midtrans status gagal', res.status, body?.status_message)
    throw new Error('Gagal mengecek status pembayaran.')
  }
  return body
}

/**
 * Cek `signature_key` notifikasi: sha512(order_id + status_code +
 * gross_amount + server_key). Membuktikan notifikasi dikirim Midtrans.
 */
export function verifyMidtransSignature(
  payload: {
    order_id?: unknown
    status_code?: unknown
    gross_amount?: unknown
    signature_key?: unknown
  },
  serverKey: string,
): boolean {
  const { order_id, status_code, gross_amount, signature_key } = payload
  if (
    typeof order_id !== 'string' ||
    typeof status_code !== 'string' ||
    typeof gross_amount !== 'string' ||
    typeof signature_key !== 'string'
  ) {
    return false
  }
  const expected = createHash('sha512')
    .update(`${order_id}${status_code}${gross_amount}${serverKey}`)
    .digest('hex')
  const a = Buffer.from(expected, 'utf8')
  const b = Buffer.from(signature_key.toLowerCase(), 'utf8')
  return a.length === b.length && timingSafeEqual(a, b)
}
