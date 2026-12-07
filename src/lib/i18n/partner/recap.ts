import type { PartnerStatusFilter } from '../../event-slot'

/** Rekap Orderan event (/partner/event/rekap/$id). */

const en = {
  title: 'Order Recap',
  status: {
    semua: 'All',
    draft: 'Draft',
    pengajuan: 'Submitted',
    selesai: 'Checked',
  } as Record<PartnerStatusFilter, string>,
  summary: (pcs: number, status: string) =>
    `${pcs} pcs to prepare · Status: ${status}`,
  backToEvent: 'Back to event',
  loadFailed: 'Could not load the recap.',
  empty: 'No items to show yet.',
  searchProduct: 'Search product name',
  noMatch: 'No products match your search.',
  standard: 'Standard',
  colProduct: 'Product',
  colVariation: 'Variation',
  colSize: 'Size',
  colRequested: 'Qty requested',
  colProvided: 'Qty provided',
  colJastipers: 'Jastipers',
  jastiperCount: (n: number) => `${n} jastiper${n === 1 ? '' : 's'}`,
  requestedShort: 'Requested',
  providedShort: 'Provided',
}

const id: typeof en = {
  title: 'Rekap Orderan',
  status: {
    semua: 'Semua',
    draft: 'Draft',
    pengajuan: 'Pengajuan',
    selesai: 'Selesai dicek',
  },
  summary: (pcs, status) => `${pcs} pcs untuk disiapkan · Status: ${status}`,
  backToEvent: 'Kembali ke event',
  loadFailed: 'Gagal memuat rekap.',
  empty: 'Belum ada barang untuk ditampilkan.',
  searchProduct: 'Cari nama produk',
  noMatch: 'Tidak ada produk yang cocok dengan pencarian.',
  standard: 'Standar',
  colProduct: 'Produk',
  colVariation: 'Variasi',
  colSize: 'Ukuran',
  colRequested: 'Qty diminta',
  colProvided: 'Qty disediakan',
  colJastipers: 'Jastiper',
  jastiperCount: (n) => `${n} jastiper`,
  requestedShort: 'Diminta',
  providedShort: 'Disediakan',
}

export default { en, id }
