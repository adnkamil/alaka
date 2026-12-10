import type { InvoiceStatus } from '../../invoice-rules'
import type { DiscountTier } from '../../invoice-discount'
import { formatRupiah } from '../../partner-product-rules'

/**
 * Tagihan partner: status, badge submit, daftar & rincian tagihan, modal,
 * lembar invoice & daftar packing. Beberapa komponen ini juga dipakai di sisi
 * jastiper; di sana kamus `id` yang dipakai (lihat `useOptionalPartnerI18n`),
 * jadi teks `id` harus tetap sama dengan teks aslinya.
 */

const en = {
  status: {
    ditagih: 'Invoiced',
    menunggu_review: 'Awaiting review',
    lunas: 'Paid',
    dibatalkan: 'Cancelled',
  } as Record<InvoiceStatus, string>,
  submitWaiting: 'Waiting for check',
  submitAwaitingDecision: 'Awaiting jastiper decision',
  submitReady: 'Ready to invoice',
  submitNoInvoice: 'Checked · no invoice',
  submitChecked: 'Checked',

  // Daftar
  title: 'Invoices',
  subtitle: 'Track invoices to jastipers and confirm their payments.',
  statusAll: 'All',
  searchInvoiceNo: 'Search invoice no.',
  searchJastiper: 'jastiper',
  searchEvent: 'event',
  statusLabel: 'Status',
  filterOption: (label: string, count: number) => `${label} (${count})`,
  loading: 'Loading invoices…',
  empty: 'No invoices yet.',
  noMatch: 'No matching invoices.',
  colNumber: 'Invoice no.',
  colJastiper: 'Jastiper',
  colEvent: 'Event',
  colSubmit: 'Submission',
  colPcs: 'Pcs',
  colSentAt: 'Invoice sent on',
  colTotal: 'Total',
  colStatus: 'Status',

  // Rincian (halaman & modal)
  fallbackTitle: 'Invoice',
  sentAt: (time: string) => `Sent ${time}`,
  sentAtLower: (time: string) => `sent ${time}`,
  submitNosInline: (list: string) => `Submission ${list}`,
  backToInvoices: 'Back to invoices',
  loadFailed: 'Could not load the invoice',
  viewLabel: 'Invoice view',
  viewInvoice: 'Invoice',
  viewPacking: 'Packing list',
  waMessage: (p: {
    brand: string
    number: string
    partner: string
    amount: string
    url: string
  }) =>
    `Hi ${p.brand}, here is invoice ${p.number} from ${p.partner} for ${p.amount}. Details and transfer info are available here: ${p.url}`,
  sendWa: 'Send via WhatsApp',
  linesSummary: (submits: number, pcs: number) =>
    `${submits} ${submits === 1 ? 'submission' : 'submissions'} · ${pcs} pcs`,
  print: 'Print invoice',
  rowJastiper: 'Jastiper',
  rowEvent: 'Event',
  rowSubmit: 'Submission',
  rowItems: 'Number of items',
  rowTotal: 'Invoice total',
  adminFee: (percent: string) => `ALAKA admin fee (${percent}%)`,
  cancelledAt: (time: string) => `Cancelled ${time}`,
  claimedAt: (time: string) => `The jastiper says they paid ${time}`,
  lastProofRejected: (reason: string) =>
    `Last payment proof was rejected: ${reason}`,
  viewProof: 'View payment proof',
  paidAt: (time: string) => `Paid ${time}`,
  rejectProof: 'Reject proof',
  markPaid: 'Mark as paid',
  cancelInvoice: 'Cancel invoice',
  cancelExplain:
    'Submissions in this invoice go back to "Ready to invoice" and their items can be cancelled again. The jastiper is notified.',
  rejectExplain:
    'The invoice goes back to "Invoiced" and the jastiper needs to send payment proof again. The jastiper is notified.',
  reasonPlaceholder: 'Reason (optional)',
  reasonLabel: 'Reason',
  back: 'Back',
  processing: 'Processing…',
  confirmCancel: 'Yes, cancel invoice',
  confirmReject: 'Yes, reject proof',
  cancelFailed: 'Could not cancel the invoice',
  markPaidFailed: 'Could not mark as paid',
  rejectFailed: 'Could not reject the payment proof',
  // Mode jastiper di modal (hanya tampil di sisi jastiper)
  readFileFailed: 'Could not read the file',
  notImage: 'The selected file is not an image.',
  claimFailed: 'Could not send the payment proof',
  proofRejectedByPartner: (reason: string) =>
    `Payment proof rejected by the partner: ${reason}`,
  sendingProof: 'Sending…',
  paidUpload: 'Paid · upload proof',
  proofSent: 'Payment proof sent. Waiting for the partner to check it.',
  saving: 'Saving…',

  // Rekening
  bankMissingPartner:
    'Your payment account is not filled in yet, so jastipers do not know where to transfer. Fill it in on the Profile page.',
  bankMissingJastiper:
    'The partner has not filled in a payment account yet. Contact the partner to ask where to transfer.',
  bankSeenByJastiper: 'Account seen by jastipers',
  transferTo: 'Transfer to',
  copied: 'Copied',
  copy: 'Copy',
  accountHolder: (name: string) => `Account holder: ${name}`,
  amount: (amount: string) => `Amount: ${amount}`,

  // Rincian baris
  linesSubmit: 'Submission',
  linesItem: 'Item',
  linesVariation: 'Variation',
  linesSize: 'Size',
  linesQty: 'Qty',
  linesAmount: 'Amount',
  linesTotal: 'Total',
  subtotal: 'Subtotal',
  /** Nama baris diskon tagihan, dari jenjang yang dipakai. */
  discountLabel: (tier: DiscountTier | null) =>
    tier?.type === 'percent'
      ? `Discount ${tier.percent}%${tier.maxDiscount !== null ? ` (max ${formatRupiah(tier.maxDiscount)})` : ''}`
      : 'Discount',
  sizeOf: (size: string) => `Size ${size}`,
  submitHeading: (no: number) => `Submission #${no}`,
  bundleTag: 'Bundle',

  // Konfirmasi lunas
  confirmPaidLabel: 'Payment confirmation',
  confirmPaidTitle: 'Mark as paid?',
  confirmPaidBody: (number: string) =>
    `Make sure you have checked the payment proof for ${number}. A paid invoice cannot be cancelled.`,
  confirmTotal: 'Invoice total',
  confirmAdminFee: 'ALAKA admin fee',
  confirmFeeNote: (amount: string) =>
    `The admin fee of ${amount} is deducted from your credit balance right away. The balance may go negative and is covered by a top up.`,
  confirmNoFee: 'No admin fee is deducted from your credit balance.',
  cancel: 'Cancel',
  confirmYes: 'Yes, mark as paid',

  // Lembar invoice
  stampPaid: 'PAID',
  stampCancelled: 'CANCELLED',
  docTitle: 'INVOICE',
  docDate: (date: string) => `Date: ${date}`,
  docIssuedTo: 'Issued to',
  docEvent: 'Event',
  docColSubmit: 'Submission',
  docSubmits: (list: string) => `Submission ${list}`,
  docBundle: (name: string) => `Bundle · ${name}`,
  docTransferInfo: 'Payment transfer info',
  docAccountHolder: (name: string) => `Account holder: ${name}`,
  docNoBank: (partner: string, wa: string) =>
    `The partner has not filled in an account. Contact ${partner}${wa ? ` (${wa})` : ''}.`,
  docPaidOn: (time: string) => `Paid on ${time}`,
  docCancelled: (time: string) => `Cancelled${time ? ` ${time}` : ''}`,
  docTotalQty: 'Total qty',
  docTotalDue: 'Total due',
  docThanks: (partner: string) => `Thank you for shopping with ${partner}!`,

  // Daftar packing
  picked: (done: number, total: number) => `Picked ${done} / ${total} pcs`,
  printShort: 'Print',
  packingItem: 'Item',
  packingVariation: 'Variation',
  packingSize: 'Size',
  packingPcs: 'Pcs',
  packingTotal: (kinds: number) => `Total · ${kinds} item types`,
  packingDoc: 'PACKING LIST',
  printedAt: (time: string) => `Printed ${time}`,
  shipTo: 'Ship to',
  packingSummary: (submits: string, kinds: number, pcs: number) =>
    `Submission ${submits} · ${kinds} types · ${pcs} pcs`,
  packingOk: 'Ok',
  packingTotalRow: 'Total',
  preparedBy: 'Prepared by',
  checkedBy: 'Checked by',

  // Bukti bayar
  proofView: 'View transfer proof',
  proofTitle: 'Transfer proof',
  close: 'Close',
}

const id: typeof en = {
  status: {
    ditagih: 'Ditagih',
    menunggu_review: 'Menunggu review',
    lunas: 'Lunas',
    dibatalkan: 'Dibatalkan',
  },
  submitWaiting: 'Menunggu dicek',
  submitAwaitingDecision: 'Menunggu keputusan jastiper',
  submitReady: 'Siap ditagih',
  submitNoInvoice: 'Sudah dicek · tanpa tagihan',
  submitChecked: 'Sudah dicek',

  title: 'Tagihan',
  subtitle: 'Pantau tagihan ke jastiper dan konfirmasi pembayarannya.',
  statusAll: 'Semua',
  searchInvoiceNo: 'Cari no. invoice',
  searchJastiper: 'jastiper',
  searchEvent: 'event',
  statusLabel: 'Status',
  filterOption: (label, count) => `${label} (${count})`,
  loading: 'Memuat tagihan…',
  empty: 'Belum ada tagihan.',
  noMatch: 'Tidak ada tagihan yang cocok.',
  colNumber: 'No. invoice',
  colJastiper: 'Jastiper',
  colEvent: 'Event',
  colSubmit: 'Submit',
  colPcs: 'Pcs',
  colSentAt: 'Tanggal kirim invoice',
  colTotal: 'Total',
  colStatus: 'Status',

  fallbackTitle: 'Tagihan',
  sentAt: (time) => `Dikirim ${time}`,
  sentAtLower: (time) => `dikirim ${time}`,
  submitNosInline: (list) => `Submit ke-${list}`,
  backToInvoices: 'Kembali ke tagihan',
  loadFailed: 'Gagal memuat tagihan',
  viewLabel: 'Tampilan tagihan',
  viewInvoice: 'Tagihan',
  viewPacking: 'Daftar packing',
  waMessage: (p) =>
    `Halo ${p.brand}, berikut tagihan ${p.number} dari ${p.partner} sebesar ${p.amount}. Rincian dan info transfer bisa dilihat di sini: ${p.url}`,
  sendWa: 'Kirim via WhatsApp',
  linesSummary: (submits, pcs) => `${submits} submit · ${pcs} pcs`,
  print: 'Cetak invoice',
  rowJastiper: 'Jastiper',
  rowEvent: 'Event',
  rowSubmit: 'Submit',
  rowItems: 'Jumlah barang',
  rowTotal: 'Total invoice',
  adminFee: (percent) => `Biaya admin ALAKA (${percent}%)`,
  cancelledAt: (time) => `Dibatalkan ${time}`,
  claimedAt: (time) => `Jastiper mengaku sudah bayar ${time}`,
  lastProofRejected: (reason) => `Bukti bayar terakhir ditolak: ${reason}`,
  viewProof: 'Lihat bukti bayar',
  paidAt: (time) => `Lunas ${time}`,
  rejectProof: 'Tolak bukti',
  markPaid: 'Tandai lunas',
  cancelInvoice: 'Batalkan tagihan',
  cancelExplain:
    'Submit di tagihan ini kembali ke "Siap ditagih" dan barangnya bisa dibatalkan lagi. Jastiper menerima notifikasi.',
  rejectExplain:
    'Tagihan kembali ke "Ditagih" dan jastiper perlu mengirim bukti bayar lagi. Jastiper menerima notifikasi.',
  reasonPlaceholder: 'Alasan (opsional)',
  reasonLabel: 'Alasan',
  back: 'Kembali',
  processing: 'Memproses…',
  confirmCancel: 'Ya, batalkan tagihan',
  confirmReject: 'Ya, tolak bukti',
  cancelFailed: 'Gagal membatalkan tagihan',
  markPaidFailed: 'Gagal menandai lunas',
  rejectFailed: 'Gagal menolak bukti bayar',
  readFileFailed: 'Gagal membaca file',
  notImage: 'File yang dipilih bukan gambar.',
  claimFailed: 'Gagal mengirim bukti bayar',
  proofRejectedByPartner: (reason) => `Bukti bayar ditolak partner: ${reason}`,
  sendingProof: 'Mengirim…',
  paidUpload: 'Sudah bayar · unggah bukti',
  proofSent: 'Bukti bayar sudah dikirim. Menunggu partner mengecek.',
  saving: 'Menyimpan…',

  bankMissingPartner:
    'Rekening pembayaran belum diisi, jadi jastiper belum tahu ke mana harus transfer. Isi di halaman Profil.',
  bankMissingJastiper:
    'Partner belum mengisi rekening pembayaran. Hubungi partner untuk menanyakan tujuan transfer.',
  bankSeenByJastiper: 'Rekening yang dilihat jastiper',
  transferTo: 'Transfer ke',
  copied: 'Tersalin',
  copy: 'Salin',
  accountHolder: (name) => `a.n. ${name}`,
  amount: (amount) => `Jumlah: ${amount}`,

  linesSubmit: 'Submit ke',
  linesItem: 'Barang',
  linesVariation: 'Variasi',
  linesSize: 'Ukuran',
  linesQty: 'Qty',
  linesAmount: 'Jumlah',
  linesTotal: 'Total',
  subtotal: 'Subtotal',
  discountLabel: (tier) =>
    tier?.type === 'percent'
      ? `Diskon ${String(tier.percent).replace('.', ',')}%${tier.maxDiscount !== null ? ` (maks ${formatRupiah(tier.maxDiscount)})` : ''}`
      : 'Diskon',
  sizeOf: (size) => `Ukuran ${size}`,
  submitHeading: (no) => `Submit #${no}`,
  bundleTag: 'Paket',

  confirmPaidLabel: 'Konfirmasi pembayaran',
  confirmPaidTitle: 'Tandai lunas?',
  confirmPaidBody: (number) =>
    `Pastikan bukti bayar ${number} sudah kamu periksa. Tagihan lunas tidak bisa dibatalkan.`,
  confirmTotal: 'Total invoice',
  confirmAdminFee: 'Biaya admin ALAKA',
  confirmFeeNote: (amount) =>
    `Biaya admin ${amount} langsung dipotong dari saldo kreditmu. Saldo boleh minus dan tertutup lewat top up.`,
  confirmNoFee: 'Tidak ada biaya admin yang dipotong dari saldo kreditmu.',
  cancel: 'Batal',
  confirmYes: 'Ya, tandai lunas',

  stampPaid: 'LUNAS',
  stampCancelled: 'DIBATALKAN',
  docTitle: 'INVOICE',
  docDate: (date) => `Tanggal: ${date}`,
  docIssuedTo: 'Diterbitkan untuk',
  docEvent: 'Event',
  docColSubmit: 'Submit',
  docSubmits: (list) => `Submit ${list}`,
  docBundle: (name) => `Paket · ${name}`,
  docTransferInfo: 'Info transfer pembayaran',
  docAccountHolder: (name) => `a/n ${name}`,
  docNoBank: (partner, wa) =>
    `Rekening belum diisi partner. Hubungi ${partner}${wa ? ` (${wa})` : ''}.`,
  docPaidOn: (time) => `Lunas pada ${time}`,
  docCancelled: (time) => `Dibatalkan${time ? ` ${time}` : ''}`,
  docTotalQty: 'Total qty',
  docTotalDue: 'Total bayar',
  docThanks: (partner) => `Terima kasih telah berbelanja bersama ${partner}!`,

  picked: (done, total) => `Diambil ${done} / ${total} pcs`,
  printShort: 'Cetak',
  packingItem: 'Barang',
  packingVariation: 'Variasi',
  packingSize: 'Ukuran',
  packingPcs: 'Pcs',
  packingTotal: (kinds) => `Total · ${kinds} jenis item`,
  packingDoc: 'DAFTAR PACKING',
  printedAt: (time) => `Dicetak ${time}`,
  shipTo: 'Kirim ke',
  packingSummary: (submits, kinds, pcs) =>
    `Submit ${submits} · ${kinds} jenis · ${pcs} pcs`,
  packingOk: 'Ok',
  packingTotalRow: 'Total',
  preparedBy: 'Disiapkan oleh',
  checkedBy: 'Dicek oleh',

  proofView: 'Lihat bukti transfer',
  proofTitle: 'Bukti transfer',
  close: 'Tutup',
}

export default { en, id }
