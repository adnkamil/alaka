/** Saldo kredit partner (/partner/saldo) dan modal top up. */

const en = {
  title: 'Credit Balance',
  intro:
    'Used to pay ALAKA admin fees when invoices to jastipers are paid. The balance cannot be withdrawn.',
  topupPaid: 'Payment received. Your balance has been topped up.',
  topupNotFinished:
    'Payment not finished yet. Your balance updates automatically once you pay.',
  topupFailed: 'Payment failed or was cancelled. Try again.',
  loadFailed: 'Could not load the balance.',
  balance: 'Balance',
  topup: 'Top up',
  negativeNote:
    'A negative balance is covered automatically by your next top up.',
  pendingTopup: (amount: string, time: string) =>
    `Top up of ${amount} (${time}) is waiting for admin verification.`,
  pendingPayment: (amount: string, time: string) =>
    `Top up of ${amount} is waiting for payment until ${time}.`,
  continuePayment: 'Continue payment',
  historyLabel: 'Balance history',
  viewEntries: 'Balance activity',
  viewTopups: 'Top up history',
  statusPending: 'Waiting for verification',
  statusAwaitingPayment: 'Waiting for payment',
  statusExpired: 'Expired',
  statusFailed: 'Failed',
  statusApproved: 'Added to balance',
  statusRejected: 'Rejected',
  entryTopup: 'Top up',
  entryAdminFee: 'Admin fee',
  entryAdjustment: 'Admin adjustment',
  noEntries: 'No balance activity yet.',
  balanceAfter: 'Balance',
  noTopups: 'No top ups yet.',
  reason: (note: string) => `Reason: ${note}`,

  // Modal
  modalTitle: 'Top Up Balance',
  amount: 'Amount',
  payNote:
    'Pay with QRIS, e-wallet, virtual account, or card. Your balance increases automatically once paid.',
  pay: (amount: string) => `Pay ${amount}`,
  opening: 'Opening payment...',
  payFailed: 'Could not open the payment',
}

const id: typeof en = {
  title: 'Saldo Kredit',
  intro:
    'Dipakai untuk membayar biaya admin ALAKA saat tagihan ke jastiper lunas. Saldo tidak bisa ditarik.',
  topupPaid: 'Pembayaran diterima. Saldo kamu sudah bertambah.',
  topupNotFinished:
    'Pembayaran belum selesai. Saldo bertambah otomatis setelah kamu membayar.',
  topupFailed: 'Pembayaran gagal atau dibatalkan. Coba lagi.',
  loadFailed: 'Gagal memuat saldo.',
  balance: 'Saldo',
  topup: 'Top up',
  negativeNote: 'Saldo minus tertutup otomatis dari top up berikutnya.',
  pendingTopup: (amount, time) =>
    `Top up ${amount} (${time}) sedang menunggu verifikasi admin.`,
  pendingPayment: (amount, time) =>
    `Top up ${amount} menunggu pembayaran sampai ${time}.`,
  continuePayment: 'Lanjutkan pembayaran',
  historyLabel: 'Riwayat saldo',
  viewEntries: 'Mutasi saldo',
  viewTopups: 'Riwayat top up',
  statusPending: 'Menunggu verifikasi',
  statusAwaitingPayment: 'Menunggu pembayaran',
  statusExpired: 'Kedaluwarsa',
  statusFailed: 'Gagal',
  statusApproved: 'Masuk saldo',
  statusRejected: 'Ditolak',
  entryTopup: 'Top up',
  entryAdminFee: 'Biaya admin',
  entryAdjustment: 'Koreksi admin',
  noEntries: 'Belum ada mutasi saldo.',
  balanceAfter: 'Saldo',
  noTopups: 'Belum pernah top up.',
  reason: (note) => `Alasan: ${note}`,

  modalTitle: 'Top Up Saldo',
  amount: 'Nominal',
  payNote:
    'Bayar pakai QRIS, e-wallet, virtual account, atau kartu. Saldo bertambah otomatis setelah lunas.',
  pay: (amount) => `Bayar ${amount}`,
  opening: 'Membuka pembayaran...',
  payFailed: 'Gagal membuka pembayaran',
}

export default { en, id }
