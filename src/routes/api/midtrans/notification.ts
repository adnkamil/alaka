import { createFileRoute } from '@tanstack/react-router'
import { getMidtransConfig, verifyMidtransSignature } from '../../../lib/midtrans'
import { applyMidtransOrder } from '../../../lib/midtrans-payments'

/**
 * Webhook Midtrans (HTTP Notification). Daftarkan URL ini di dashboard
 * Midtrans → Settings → Payment → Notification URL:
 *   https://<domain>/api/midtrans/notification
 *
 * Isi notifikasi hanya dipakai sebagai pemicu: setelah signature cocok, status
 * sebenarnya dibaca ulang dari API Midtrans (`applyMidtransOrder`). Balasan
 * non-2xx membuat Midtrans mengirim ulang, jadi galat sementara dibalas 500.
 */
export const Route = createFileRoute('/api/midtrans/notification')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const payload = (await request.json().catch(() => null)) as Record<
          string,
          unknown
        > | null
        if (!payload) return new Response('Bad request', { status: 400 })

        let serverKey: string
        try {
          serverKey = getMidtransConfig().serverKey
        } catch {
          return new Response('Not configured', { status: 503 })
        }
        if (!verifyMidtransSignature(payload, serverKey)) {
          return new Response('Invalid signature', { status: 401 })
        }

        const orderId = payload.order_id as string
        try {
          const result = await applyMidtransOrder(orderId)
          // Order bukan milik ALAKA / tidak ada di db ini (mis. order sandbox
          // dari lingkungan lain): tetap 200 supaya Midtrans berhenti mengirim.
          return Response.json({ ok: true, result })
        } catch (err) {
          console.error('Gagal memproses notifikasi Midtrans', orderId, err)
          return new Response('Error', { status: 500 })
        }
      },
    },
  },
})
