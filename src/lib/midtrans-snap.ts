// Popup pembayaran Midtrans Snap di browser. Client-only: dipanggil dari
// handler klik, tidak pernah saat SSR.

type SnapCallbacks = {
  onSuccess?: (result: unknown) => void
  onPending?: (result: unknown) => void
  onError?: (result: unknown) => void
  onClose?: () => void
}

declare global {
  interface Window {
    snap?: { pay: (token: string, callbacks: SnapCallbacks) => void }
  }
}

/**
 * Cara popup berakhir menurut Snap. Hanya petunjuk untuk UI: status sebenarnya
 * selalu dicek ulang di server (`confirm…Payment`).
 */
export type SnapResult = 'success' | 'pending' | 'error' | 'closed'

let loading: Promise<void> | null = null
let loadedFor: string | null = null

function loadSnap(clientKey: string, isProduction: boolean): Promise<void> {
  const src = isProduction
    ? 'https://app.midtrans.com/snap/snap.js'
    : 'https://app.sandbox.midtrans.com/snap/snap.js'
  const key = `${src}|${clientKey}`
  if (loading && loadedFor === key) return loading

  loadedFor = key
  loading = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = src
    script.async = true
    script.dataset.clientKey = clientKey
    script.onload = () => resolve()
    script.onerror = () => {
      loading = null
      script.remove()
      reject(new Error('Gagal memuat halaman pembayaran. Periksa koneksi lalu coba lagi.'))
    }
    document.head.appendChild(script)
  })
  return loading
}

/** Buka popup Snap dan tunggu sampai pembayar selesai atau menutupnya. */
export async function paySnap(checkout: {
  token: string
  clientKey: string
  isProduction: boolean
}): Promise<SnapResult> {
  await loadSnap(checkout.clientKey, checkout.isProduction)
  const snap = window.snap
  if (!snap) throw new Error('Halaman pembayaran tidak tersedia.')
  return new Promise<SnapResult>((resolve) => {
    snap.pay(checkout.token, {
      onSuccess: () => resolve('success'),
      onPending: () => resolve('pending'),
      onError: () => resolve('error'),
      onClose: () => resolve('closed'),
    })
  })
}
