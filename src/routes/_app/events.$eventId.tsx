import { useEffect, useRef, useState } from 'react'
import ConfirmModal from '../../components/ui/ConfirmModal'
import DpAmountModal from '../../components/ui/DpAmountModal'
import RupiahInput from '../../components/ui/RupiahInput'
import Switch from '../../components/ui/Switch'
import Toast from '../../components/ui/Toast'
import {
  queryOptions,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from '@tanstack/react-query'
import {
  Link,
  createFileRoute,
  useNavigate,
  useRouter,
} from '@tanstack/react-router'
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Info,
  Lock,
  MoreVertical,
  Plus,
  ReceiptText,
  Search,
  Tag,
  Trash2,
} from 'lucide-react'
import { z } from 'zod'
import AddOrderSheet from '../../components/AddOrderSheet'
import { getEventPartnerItems } from '../../lib/partner-event-item-functions'
import {
  getEventPartnerCatalog,
  updatePartnerBundlePricing,
} from '../../lib/partner-bundle-functions'
import {
  dismissRuleNotice,
  getEventRuleNotices,
} from '../../lib/rule-notice-functions'
import EditEventModal from '../../components/EditEventModal'
import type { EditEventValue } from '../../components/EditEventModal'
import ImportOrdersModal from '../../components/ImportOrdersModal'
import ProBadge from '../../components/ProBadge'
import ProLockPrompt from '../../components/ProLockPrompt'
import { fetchCurrentUser } from '../../lib/auth-functions'
import {
  deleteEvent,
  getEventDetail,
  setEventActive,
  setEventHideFee,
  updateEvent,
} from '../../lib/events-functions'
import { listFeeRules } from '../../lib/fee-rules-functions'
import { getOrderSuggestions } from '../../lib/order-suggestions-functions'
import { APP_TIME_ZONE, todayIsoDateInAppTimeZone } from '../../lib/timezone'
import type { OrderItemView } from '../../components/OrderItemList'
import { useEventInvoices } from '../../components/EventInvoicesSection'
import EventSlotAction from '../../components/EventSlotAction'
import EventSlotBanner from '../../components/EventSlotBanner'
import MinPurchaseProgress from '../../components/MinPurchaseProgress'
import BoothSearchButton from '../../components/BoothSearch'
import {
  removeBundleComponent,
  updateBundleComponent,
} from '../../lib/partner-paket-functions'
import { lineTotal, summarizeItems } from '../../lib/order-totals'
import {
  orderSheetModeFromSearch,
  orderSheetSearch,
} from '../../lib/order-sheet-search'
import type { OrderSheetMode } from '../../lib/order-sheet-search'
import { canUseFeature } from '../../lib/subscription'
import type { ProFeature } from '../../lib/subscription'
import {
  createOrder,
  deleteOrder,
  updateItemsObtained,
  updateOrder,
  updateOrderPaymentStatus,
} from '../../lib/orders-functions'
import { importOrders } from '../../lib/order-import-functions'
import type { ImportOrderInput } from '../../lib/order-import'
import {
  buildOrderExportRows,
  orderExportFileName,
} from '../../lib/order-export'
import { getCustomerSuggestions } from '#/lib/customer-suggestions-functions'
import { componentDisplayName } from '../../lib/order-item-groups'
import { itemDisplayName } from '../../lib/partner-item-label'

const searchSchema = z.object({
  addOrder: z.boolean().optional(),
  duplicateOrder: z.string().optional(),
  editOrder: z.string().optional(),
})

/** Status akses user (trial/FREE/PRO) — satu sumber, dipakai juga di Profil. */
const currentUserQuery = queryOptions({
  queryKey: ['current-user'],
  queryFn: () => fetchCurrentUser(),
})

/** Daftar barang untuk ringkasan kartu: paket dibuka jadi barangnya, satuan apa adanya. */
function previewItemLines(
  items: Array<OrderItemView>,
  partnerEvent: boolean,
): Array<{ name: string; qty: number }> {
  const totals = new Map<string, number>()
  for (const item of items) {
    if (item.isBundle) {
      for (const c of item.components) {
        const name = componentDisplayName(c)
        totals.set(name, (totals.get(name) ?? 0) + c.qty)
      }
    } else {
      const name = itemDisplayName(item, partnerEvent)
      totals.set(name, (totals.get(name) ?? 0) + item.qty)
    }
  }
  return [...totals.entries()].map(([name, qty]) => ({ name, qty }))
}

export const Route = createFileRoute('/_app/events/$eventId')({
  validateSearch: searchSchema,
  loader: ({ context, params }) => {
    const query = queryOptions({
      queryKey: ['event', params.eventId],
      queryFn: () => getEventDetail({ data: { id: params.eventId } }),
    })
    return Promise.all([
      context.queryClient.ensureQueryData(query),
      context.queryClient.ensureQueryData(currentUserQuery),
    ])
  },
  component: EventDetailPage,
})

function formatIDR(value: string | number) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Number(value))
}

type EventOrder = Awaited<ReturnType<typeof getEventDetail>>['orders'][number]

/** Barang yang dikirim balik ke server lewat create/update pesanan (qty per unit). */
type OrderItemInput = {
  name: string
  originalPrice: number
  fee: number
  qty: number
  obtained: boolean
}

/** Satu pelanggan yang memesan sebuah barang + total qty barang itu untuk dia. */
type ItemCustomer = {
  name: string
  qty: number
  obtainedQty: number
  orderCount: number
  /** Baris item milik pelanggan ini untuk barang tsb — buat checkbox per pelanggan. */
  itemIds: Array<string>
}

type ItemSummary = {
  name: string
  qty: number
  obtainedQty: number
  pendingQty: number
  orderCount: number
  /** Semua baris item dengan nama barang ini (lintas pesanan) — buat toggle checklist. */
  itemIds: Array<string>
  /** Jumlah baris item yang masih belum didapat. */
  pendingCount: number
  customers: Array<ItemCustomer>
}

/** Bentuk internal saat barang dikelompokkan (sebelum dirapikan jadi ItemSummary). */
type ItemGroupCustomer = {
  name: string
  qty: number
  obtainedQty: number
  itemIds: Array<string>
  orderIds: Set<string>
}

type ItemGroup = {
  name: string
  qty: number
  obtainedQty: number
  itemIds: Array<string>
  pendingCount: number
  orderIds: Set<string>
  customers: Map<string, ItemGroupCustomer>
}

/**
 * Ringkasan per item: total qty tiap barang di semua pesanan, digabung
 * berdasarkan nama barang (case-insensitive, trim spasi). Dipakai tab "Per Item"
 * supaya kelihatan total barang yang harus dibeli/dititip.
 *
 * Setiap item juga menyimpan daftar pelanggan yang memesannya (digabung per nama
 * pelanggan, jadi kalau satu orang punya beberapa pesanan qty-nya tetap dijumlah),
 * dipakai waktu baris item di-klik untuk lihat "siapa aja yang pesan".
 *
 * Info checklist belanja (`obtained`) ikut dihitung per barang & per pelanggan,
 * supaya ketahuan mana yang sudah didapat di toko dan mana yang belum.
 */
function summarizeItemQty(
  orders: Array<EventOrder>,
  keyword: string,
  partnerEvent: boolean,
): ItemSummary[] {
  const query = keyword.trim().toLowerCase()
  const grouped = new Map<string, ItemGroup>()

  for (const order of orders) {
    const customerName = order.customerName.trim()
    const customerKey = customerName.toLowerCase()

    // Paket dibongkar jadi per barang: setiap komponen dihitung sebagai barang
    // sendiri dengan qty = qty komponen x jumlah paket. Barang satuan tetap satu baris.
    const lines = order.items.flatMap((item) => {
      // Barang yang ditolak partner tidak dihitung di tab Per Item.
      if (item.submitStatus === 'disanggah') return []
      if (item.isBundle && item.components.length > 0) {
        return item.components
          .filter((c) => c.submitStatus !== 'disanggah')
          .map((c) => ({
            id: item.id,
            name: componentDisplayName(c),
            qty: c.qty * item.qty,
            obtained: item.obtained,
          }))
      }
      return [{ id: item.id, name: itemDisplayName(item, partnerEvent), qty: item.qty, obtained: item.obtained }]
    })

    for (const line of lines) {
      if (query && !line.name.toLowerCase().includes(query)) continue
      const key = line.name.trim().toLowerCase()
      const entry = grouped.get(key) ?? {
        name: line.name.trim(),
        qty: 0,
        obtainedQty: 0,
        itemIds: [],
        pendingCount: 0,
        orderIds: new Set<string>(),
        customers: new Map<string, ItemGroupCustomer>(),
      }
      entry.qty += line.qty
      if (!entry.itemIds.includes(line.id)) entry.itemIds.push(line.id)
      if (line.obtained) {
        entry.obtainedQty += line.qty
      } else {
        entry.pendingCount += 1
      }
      entry.orderIds.add(order.id)

      const customer: ItemGroupCustomer = entry.customers.get(customerKey) ?? {
        name: customerName,
        qty: 0,
        obtainedQty: 0,
        itemIds: [],
        orderIds: new Set<string>(),
      }
      customer.qty += line.qty
      if (!customer.itemIds.includes(line.id)) customer.itemIds.push(line.id)
      if (line.obtained) customer.obtainedQty += line.qty
      customer.orderIds.add(order.id)
      entry.customers.set(customerKey, customer)

      grouped.set(key, entry)
    }
  }

  return Array.from(grouped.values())
    .map((entry) => ({
      name: entry.name,
      qty: entry.qty,
      obtainedQty: entry.obtainedQty,
      pendingQty: entry.qty - entry.obtainedQty,
      orderCount: entry.orderIds.size,
      itemIds: entry.itemIds,
      pendingCount: entry.pendingCount,
      customers: Array.from(entry.customers.values())
        .map((customer) => ({
          name: customer.name,
          qty: customer.qty,
          obtainedQty: customer.obtainedQty,
          orderCount: customer.orderIds.size,
          itemIds: customer.itemIds,
        }))
        .sort((a, b) => a.name.localeCompare(b.name, 'id')),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'id'))
}

function EventDetailPage() {
  const { eventId } = Route.useParams()
  const searchParams = Route.useSearch()
  const navigate = useNavigate()
  const router = useRouter()
  const queryClient = useQueryClient()
  // Sheet diturunkan dari URL (bukan state lokal) supaya tombol back HP/browser
  // menutup sheet — bukan keluar dari halaman event. Lihat
  // `lib/order-sheet-search.ts` buat kontrak param-nya.
  const sheetMode = orderSheetModeFromSearch(searchParams)
  // Penanda sheet dibuka dari halaman ini (jadi entry history-nya di-push),
  // dipakai `closeSheet` buat mutusin cara menutupnya.
  const sheetPushedRef = useRef(false)

  /** Buka sheet lewat URL: back berikutnya otomatis menutup sheet. */
  function openSheet(mode: OrderSheetMode) {
    sheetPushedRef.current = true
    void navigate({
      to: '/events/$eventId',
      params: { eventId },
      search: orderSheetSearch(mode),
    })
  }

  /**
   * Tutup sheet. Kalau sheet dibuka dari halaman ini, entry history-nya di-pop
   * balik supaya URL bersih dan back berikutnya tidak membuka sheet lagi. Kalau
   * sheet datang dari URL/link (mis. `?addOrder=true` dari halaman pilih event),
   * URL-nya cukup di-replace — user tetap di halaman event.
   *
   * `ignoreBlocker: true` penting: penutupan ini aksi sadar dari kode (tombol
   * X/Simpan), jadi nggak boleh ketahan blocker modal yang kebetulan lagi
   * terbuka di atas sheet (lihat `lib/back-to-close.ts`).
   */
  function closeSheet() {
    if (sheetPushedRef.current) {
      sheetPushedRef.current = false
      router.history.back({ ignoreBlocker: true })
      return
    }
    void navigate({
      to: '/events/$eventId',
      params: { eventId },
      search: {},
      replace: true,
    })
  }

  const [search, setSearch] = useState('')
  const [viewMode, setViewMode] = useState<'perCustomer' | 'perItem'>(
    'perCustomer',
  )
  // Filter tab Per Pelanggan: status pembayaran pesanan (seperti semula).
  const [statusFilter, setStatusFilter] = useState<
    'unpaid' | 'dp' | 'paid' | 'shipped' | null
  >(null)
  // Filter tab Per Item (checklist belanja): mana barang yang sudah didapat.
  const [obtainedFilter, setObtainedFilter] = useState<
    'obtained' | 'pending' | null
  >(null)
  // Nama barang (lowercase) yang panelnya lagi kebuka di tab Per Item.
  const [expandedItems, setExpandedItems] = useState<Array<string>>([])
  const [deletingOrderId, setDeletingOrderId] = useState<string | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  // Modal nominal DP — dibuka waktu user pilih status "DP" dari dropdown cepat
  // di list order (bukan lewat form edit yang sudah punya field nominal sendiri).
  const [dpPromptOrderId, setDpPromptOrderId] = useState<string | null>(null)
  const [expandedOrderIds, setExpandedOrderIds] = useState<Set<string>>(() => new Set())
  function toggleOrderExpanded(orderId: string) {
    setExpandedOrderIds((prev) => {
      const next = new Set(prev)
      if (next.has(orderId)) next.delete(orderId)
      else next.add(orderId)
      return next
    })
  }
  const [isSavingDpAmount, setIsSavingDpAmount] = useState(false)
  const [showEventMenu, setShowEventMenu] = useState(false)
  // Modal ubah nama/tanggal/deskripsi event (dari menu ⋮ atau tap judul).
  const [showEditEvent, setShowEditEvent] = useState(false)
  // Info singkat setelah aksi pesanan: barang digabung, hasil import, atau
  // hasil export (semua pakai alert melayang yang sama).
  const [mergeNotice, setMergeNotice] = useState<string | null>(null)
  // Nonaktifkan/aktifkan event + hapus event (dua-duanya dari menu ⋮).
  const [isTogglingActive, setIsTogglingActive] = useState(false)
  // Sembunyikan rincian fee di invoice/tagihan (juga dari menu ⋮).
  const [isTogglingHideFee, setIsTogglingHideFee] = useState(false)
  const [showDeleteEvent, setShowDeleteEvent] = useState(false)
  // Modal import data pesanan dari file Excel/CSV (dibuka dari menu ⋮).
  const [showImportOrders, setShowImportOrders] = useState(false)
  // Export semua pesanan event ini ke Excel (tombol di menu ⋮).
  const [isExportingOrders, setIsExportingOrders] = useState(false)
  const [isDeletingEvent, setIsDeletingEvent] = useState(false)
  // Fitur PRO yang lagi dicoba dibuka user FREE (null = dialog ketutup).
  const [lockedFeature, setLockedFeature] = useState<ProFeature | null>(null)

  const query = queryOptions({
    queryKey: ['event', eventId],
    queryFn: () => getEventDetail({ data: { id: eventId } }),
  })
  const { data: event, dataUpdatedAt: eventUpdatedAt } = useSuspenseQuery(query)

  // Jaga-jaga: URL `?addOrder=true` pada event nonaktif tidak boleh membuka form
  // tambah pesanan (servernya juga sudah menolak `createOrder`-nya) — biar UI
  // nggak nampilin form yang bakal ditolak.
  useEffect(() => {
    if (event.isActive || sheetMode?.type !== 'create') return
    // Bersihkan URL-nya tanpa push: form memang tidak boleh dibuka.
    void navigate({
      to: '/events/$eventId',
      params: { eventId },
      search: {},
      replace: true,
    })
  }, [event.isActive, sheetMode, navigate, eventId])

  // Sheet tertutup bukan lewat `closeSheet` (mis. user menekan back sendiri waktu
  // form masih menyimpan) → entry push-nya sudah tidak ada, jadi penanda di-reset
  // supaya penutupan berikutnya tidak mundur satu halaman lagi.
  useEffect(() => {
    if (!sheetMode) sheetPushedRef.current = false
  }, [sheetMode])

  const { data: currentUser } = useSuspenseQuery(currentUserQuery)
  // Satu tempat hitung status akses; pengecekan mengikat tetap di server.
  const billingUnlocked = currentUser
    ? canUseFeature(currentUser.entitlements, 'billing')
    : false

  const feeRulesQuery = queryOptions({
    queryKey: ['fee-rules'],
    queryFn: () => listFeeRules(),
  })
  const { data: feeRules } = useSuspenseQuery(feeRulesQuery)

  // Saran nama & no. HP pelanggan — fitur dasar yang terbuka untuk semua paket.
  const customerSuggestionsQuery = queryOptions({
    queryKey: ['customer-suggestions'],
    queryFn: () => getCustomerSuggestions(),
  })
  const { data: customerSuggestions } = useQuery(customerSuggestionsQuery)
  const customers = customerSuggestions?.customers ?? []

  // Uang masuk = sum paid_amount dari semua pesanan (konsisten dengan server).
  const amountIn = event.orders.reduce(
    (sum, o) => sum + Number(o.paidAmount),
    0,
  )
  // Outstanding = sisa tagihan: max(total - paidAmount, 0) per pesanan.
  const outstanding = event.orders.reduce((sum, o) => {
    const total = summarizeItems(o.items).total
    return sum + Math.max(0, total - Number(o.paidAmount))
  }, 0)

  // Saran nama barang & harga — fitur dasar yang terbuka untuk semua paket.
  const orderSuggestionsQuery = queryOptions({
    queryKey: ['order-suggestions', eventId],
    queryFn: () => getOrderSuggestions({ data: { eventId } }),
  })
  const { data: orderSuggestions } = useQuery(orderSuggestionsQuery)
  const itemNameSuggestions = orderSuggestions?.itemNames ?? []
  const itemPriceSuggestions = orderSuggestions?.itemPrices ?? {}

  // Katalog paket partner untuk event ini. Tombol "Pakai paket" hanya muncul
  // kalau event terhubung ke partner dan partnernya punya aturan paket.
  const partnerCatalogQuery = queryOptions({
    queryKey: ['partner-catalog', eventId],
    queryFn: () => getEventPartnerCatalog({ data: { eventId } }),
  })
  const { data: partnerCatalog } = useQuery(partnerCatalogQuery)

  async function refreshEventData() {
    await queryClient.invalidateQueries({ queryKey: ['event', eventId] })
    // Invoice pesanan di event ini ikut berubah (nama, no. HP, barang, status).
    queryClient.removeQueries({ queryKey: ['invoice', eventId] })
    await queryClient.invalidateQueries({ queryKey: ['event-slot', eventId] })
    await queryClient.invalidateQueries({ queryKey: ['events'] })
    await queryClient.invalidateQueries({ queryKey: ['finance-summary'] })
  }

  async function handleRemoveComponent(componentId: string) {
    await removeBundleComponent({ data: { componentId } })
    await refreshEventData()
  }

  async function handleSaveBundlePriceInline(itemId: string, sellPrice: number, fee: number) {
    await updatePartnerBundlePricing({ data: { itemId, sellPrice, fee } })
    await refreshEventData()
  }

  async function handleChangeComponent(componentId: string, partnerVariantId: string) {
    await updateBundleComponent({ data: { componentId, partnerVariantId } })
    await refreshEventData()
  }
  // Notifikasi perubahan/penghapusan aturan paket dari partner (banner).
  const ruleNoticesQuery = queryOptions({
    queryKey: ['rule-notices', eventId],
    queryFn: () => getEventRuleNotices({ data: { eventId } }),
  })
  const { data: ruleNotices = [] } = useQuery(ruleNoticesQuery)
  const { data: eventInvoices = [] } = useEventInvoices(eventId)
  const unpaidInvoiceCount = eventInvoices.filter(
    (i) => i.status === 'ditagih' || i.status === 'menunggu_review',
  ).length
  async function handleDismissRuleNotice(noticeId: string) {
    await dismissRuleNotice({ data: { noticeId } })
    await queryClient.invalidateQueries({ queryKey: ['rule-notices', eventId] })
  }

  // Produk partner untuk form tambah barang. Di event partner, barang wajib dipilih dari sini.
  const partnerItemsQuery = queryOptions({
    queryKey: ['partner-items', eventId],
    queryFn: () => getEventPartnerItems({ data: { eventId } }),
  })
  const { data: partnerItems } = useQuery(partnerItemsQuery)
  const [bundlePriceEdit, setBundlePriceEdit] = useState<{
    itemId: string
    name: string
    sellPrice: string
    fee: string
  } | null>(null)
  const [bundlePriceError, setBundlePriceError] = useState<string | null>(null)
  const [isSavingBundlePrice, setIsSavingBundlePrice] = useState(false)

  async function handleSaveBundlePrice() {
    if (!bundlePriceEdit) return
    setIsSavingBundlePrice(true)
    setBundlePriceError(null)
    try {
      await updatePartnerBundlePricing({
        data: {
          itemId: bundlePriceEdit.itemId,
          sellPrice: Number(bundlePriceEdit.sellPrice) || 0,
          fee: Number(bundlePriceEdit.fee) || 0,
        },
      })
      await queryClient.invalidateQueries({ queryKey: ['event', eventId] })
      queryClient.removeQueries({ queryKey: ['invoice', eventId] })
      await queryClient.invalidateQueries({ queryKey: ['events'] })
      await queryClient.invalidateQueries({ queryKey: ['finance-summary'] })
      setBundlePriceEdit(null)
    } catch (err) {
      setBundlePriceError(
        err instanceof Error ? err.message : 'Gagal menyimpan harga paket',
      )
    } finally {
      setIsSavingBundlePrice(false)
    }
  }


  const unpaidCount = event.orders.filter(
    (o) => o.paymentStatus === 'unpaid',
  ).length
  const dpCount = event.orders.filter((o) => o.paymentStatus === 'dp').length
  const paidCount = event.orders.filter(
    (o) => o.paymentStatus === 'paid',
  ).length
  const shippedCount = event.orders.filter(
    (o) => o.paymentStatus === 'shipped',
  ).length

  // Tab Per Pelanggan: filter status pembayaran (kayak semula).
  const ordersByStatus = statusFilter
    ? event.orders.filter((order) => order.paymentStatus === statusFilter)
    : event.orders

  // Diurutkan abjad berdasarkan nama pelanggan (Tab Per Pelanggan).
  const filteredOrders = ordersByStatus
    .filter((order) =>
      order.customerName.toLowerCase().includes(search.toLowerCase()),
    )
    .sort((a, b) =>
      a.customerName.trim().localeCompare(b.customerName.trim(), 'id', {
        sensitivity: 'base',
      }),
    )

  // Tab Per Item: checklist belanja dihitung dari SEMUA pesanan, nggak
  // dipengaruhi status pembayaran — yang dipakai cuma filter Dapat/Belum dapat.
  // Hitungan tab dalam pcs (bukan jumlah jenis barang): pcs yang belum dan sudah didapat.
  const allItemSummary = summarizeItemQty(event.orders, '', event.isPartnerEvent)
  const pendingItemCount = allItemSummary.reduce((sum, item) => sum + item.pendingQty, 0)
  const obtainedItemCount = allItemSummary.reduce(
    (sum, item) => sum + (item.qty - item.pendingQty),
    0,
  )

  const itemSummary = summarizeItemQty(event.orders, search, event.isPartnerEvent).filter((item) =>
    obtainedFilter === 'obtained'
      ? item.pendingCount === 0
      : obtainedFilter === 'pending'
        ? item.pendingCount > 0
        : true,
  )
  const totalItemQty = itemSummary.reduce((sum, item) => sum + item.qty, 0)
  const totalPendingQty = itemSummary.reduce(
    (sum, item) => sum + item.pendingQty,
    0,
  )

  const editingOrder =
    sheetMode?.type === 'edit'
      ? event.orders.find((o) => o.id === sheetMode.orderId)
      : undefined
  // Pesanan sumber buat mode "ulang pesanan" (nama pelanggannya diambil dari
  // data order, bukan dari URL).
  const duplicateSourceOrder =
    sheetMode?.type === 'duplicate'
      ? event.orders.find((o) => o.id === sheetMode.orderId)
      : undefined

  // Bundle partner terkunci di pesanan yang sedang diedit: tidak ikut form,
  // tapi totalnya ditampilkan di form supaya sama dengan yang tersimpan.
  const editingLockedItems = editingOrder
    ? editingOrder.items.filter((item) => item.partnerRuleId !== null)
    : []
  const editingLockedSummary = summarizeItems(editingLockedItems)

  const dpPromptOrder = dpPromptOrderId
    ? event.orders.find((o) => o.id === dpPromptOrderId)
    : undefined
  const dpPromptTotal = dpPromptOrder
    ? summarizeItems(dpPromptOrder.items).total
    : 0

  async function handleCreateOrder(value: {
    customerName: string
    paymentStatus: 'unpaid' | 'dp' | 'paid' | 'shipped'
    paidAmount?: number
    items: Array<OrderItemInput>
  }) {
    const result = await createOrder({ data: { eventId, ...value } })
    await queryClient.invalidateQueries({ queryKey: ['event', eventId] })
    queryClient.removeQueries({ queryKey: ['invoice', eventId] })
    await queryClient.invalidateQueries({ queryKey: ['events'] })
    await queryClient.invalidateQueries({ queryKey: ['finance-summary'] })
    closeSheet()
    // Kasih tahu kalau barangnya digabung ke pesanan pelanggan yang sudah ada —
    // tanpa ini, jastiper bisa bingung kenapa pesanannya jadi cuma satu baris.
    setMergeNotice(
      result.merged
        ? `Barang baru digabung ke pesanan ${result.customerName} yang masih belum lunas. Total tagihannya sekarang ${formatIDR(result.total)}.`
        : null,
    )
  }

  /**
   * Import pesanan dari file Excel/CSV yang dipilih di menu ⋮. Servernya
   * menulis semuanya dalam satu transaksi, jadi hasilnya bisa langsung
   * dilaporkan lewat alert melayang yang sama dengan info penggabungan pesanan.
   */
  async function handleImportOrders(
    orders: Array<ImportOrderInput>,
    options: { saveCustomers: boolean },
  ) {
    const result = await importOrders({
      data: { eventId, orders, saveCustomers: options.saveCustomers },
    })
    if (result.customersCreated > 0) {
      await queryClient.invalidateQueries({ queryKey: ['customers'] })
      await queryClient.invalidateQueries({
        queryKey: ['customer-suggestions'],
      })
    }
    await queryClient.invalidateQueries({ queryKey: ['event', eventId] })
    queryClient.removeQueries({ queryKey: ['invoice', eventId] })
    await queryClient.invalidateQueries({ queryKey: ['events'] })
    await queryClient.invalidateQueries({ queryKey: ['finance-summary'] })
    setShowImportOrders(false)
    setMergeNotice(
      `Import selesai: ${result.created} pesanan baru` +
        (result.merged > 0
          ? `, ${result.merged} pelanggan digabung ke pesanan yang belum lunas`
          : '') +
        ` (${result.itemCount} barang)` +
        (result.customersCreated > 0
          ? `, ${result.customersCreated} customer baru disimpan.`
          : '.'),
    )
  }

  /**
   * Export semua pesanan event ini ke satu file Excel (.xlsx) dari menu ⋮ —
   * satu baris per barang. Isinya disusun `buildOrderExportRows()` (murni, tanpa
   * db/browser), lalu file-nya dibikin SheetJS yang di-`import()` dinamis di
   * dalam handler — pola yang sama dengan unduh template di modal import.
   */
  async function handleExportOrders() {
    setShowEventMenu(false)
    if (event.orders.length === 0) return

    setIsExportingOrders(true)
    try {
      const XLSX = await import('xlsx')
      const rows = buildOrderExportRows(event.orders)
      const worksheet = XLSX.utils.aoa_to_sheet(rows)
      const workbook = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Pesanan')
      // SheetJS yang menyiapkan file & memicu unduhannya di browser.
      XLSX.writeFile(workbook, orderExportFileName(event.name))
      setMergeNotice(
        `Export selesai: ${rows.length - 1} baris barang dari ${event.orders.length} pesanan.`,
      )
    } catch (err) {
      setMergeNotice(err instanceof Error ? err.message : 'Gagal export data')
    } finally {
      setIsExportingOrders(false)
    }
  }

  async function handleUpdateOrder(
    orderId: string,
    value: {
      customerName: string
      paymentStatus: 'unpaid' | 'dp' | 'paid' | 'shipped'
      paidAmount?: number
      items: Array<OrderItemInput>
    },
  ) {
    await updateOrder({ data: { orderId, ...value } })
    await queryClient.invalidateQueries({ queryKey: ['event', eventId] })
    queryClient.removeQueries({ queryKey: ['invoice', eventId] })
    await queryClient.invalidateQueries({ queryKey: ['events'] })
    await queryClient.invalidateQueries({ queryKey: ['finance-summary'] })
    closeSheet()
  }

  async function handlePaymentStatusChange(
    orderId: string,
    paymentStatus: 'unpaid' | 'dp' | 'paid' | 'shipped',
    paidAmount?: number,
  ) {
    await updateOrderPaymentStatus({
      data: { orderId, paymentStatus, paidAmount },
    })
    await queryClient.invalidateQueries({ queryKey: ['event', eventId] })
    queryClient.removeQueries({ queryKey: ['invoice', eventId] })
    await queryClient.invalidateQueries({ queryKey: ['events'] })
    await queryClient.invalidateQueries({ queryKey: ['finance-summary'] })
  }

  function toggleItemExpanded(key: string) {
    setExpandedItems((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    )
  }

  /**
   * Checklist belanja: tandai barang sudah/belum didapat di toko.
   * Langsung update cache dulu (optimistic) biar waktu live shopping checkbox-nya
   * berasa instan, lalu refetch buat memastikan data dari server.
   */
  async function handleToggleObtained(
    itemIds: Array<string>,
    obtained: boolean,
  ) {
    const idSet = new Set(itemIds)
    queryClient.setQueryData(query.queryKey, (old) =>
      old
        ? {
            ...old,
            orders: old.orders.map((order) => ({
              ...order,
              items: order.items.map((item) =>
                idSet.has(item.id) ? { ...item, obtained } : item,
              ),
            })),
          }
        : old,
    )

    try {
      await updateItemsObtained({ data: { itemIds, obtained } })
    } finally {
      await queryClient.invalidateQueries({ queryKey: ['event', eventId] })
      queryClient.removeQueries({ queryKey: ['invoice', eventId] })
    }
  }

  async function confirmDeleteOrder() {
    if (!deletingOrderId) return
    setIsDeleting(true)
    try {
      await deleteOrder({ data: { orderId: deletingOrderId } })
      await queryClient.invalidateQueries({ queryKey: ['event', eventId] })
      queryClient.removeQueries({ queryKey: ['invoice', eventId] })
      await queryClient.invalidateQueries({ queryKey: ['events'] })
      await queryClient.invalidateQueries({ queryKey: ['finance-summary'] })
      setDeletingOrderId(null)
    } finally {
      setIsDeleting(false)
    }
  }

  async function confirmDpAmount(amount: number) {
    if (!dpPromptOrderId) return
    setIsSavingDpAmount(true)
    try {
      await handlePaymentStatusChange(dpPromptOrderId, 'dp', amount)
      setDpPromptOrderId(null)
    } finally {
      setIsSavingDpAmount(false)
    }
  }

  async function handleFeeRuleChange(feeRuleId: string) {
    await updateEvent({
      data: {
        id: eventId,
        name: event.name,
        description: event.description ?? undefined,
        eventDate: new Date(event.eventDate).toISOString(),
        feeRuleId: feeRuleId || null,
      },
    })
    await queryClient.invalidateQueries({ queryKey: ['event', eventId] })
    queryClient.removeQueries({ queryKey: ['invoice', eventId] })
  }

  async function handleEditEvent(value: EditEventValue) {
    await updateEvent({
      data: {
        id: eventId,
        name: value.name,
        description: value.description || undefined,
        eventDate: new Date(value.eventDate).toISOString(),
        // Aturan fee dipertahankan — modal ini nggak mengubahnya.
        feeRuleId: event.feeRule?.id ?? null,
      },
    })
    await queryClient.invalidateQueries({ queryKey: ['event', eventId] })
    queryClient.removeQueries({ queryKey: ['invoice', eventId] })
    await queryClient.invalidateQueries({ queryKey: ['events'] })
    setShowEditEvent(false)
  }

  /**
   * Nonaktifkan / aktifkan lagi event. Nonaktif bukan hapus: event-nya cuma
   * keluar dari daftar "Event aktif" di beranda dan tidak bisa ditambah pesanan
   * baru, sementara semua data lama tetap utuh.
   */
  async function handleToggleEventActive(isActive: boolean) {
    if (isTogglingActive) return
    setIsTogglingActive(true)
    try {
      await setEventActive({ data: { id: eventId, isActive } })
      await queryClient.invalidateQueries({ queryKey: ['event', eventId] })
      queryClient.removeQueries({ queryKey: ['invoice', eventId] })
      await queryClient.invalidateQueries({ queryKey: ['events'] })
    } finally {
      setIsTogglingActive(false)
    }
  }

  /**
   * Aktifkan / matikan "sembunyikan rincian fee". Kalau aktif, invoice/tagihan
   * ke pelanggan cuma menampilkan qty + harga nett (harga asli + fee) tanpa
   * memecah fee. Total tagihan tetap dihitung sama.
   */
  async function handleToggleHideFee(hideFee: boolean) {
    if (isTogglingHideFee) return
    setIsTogglingHideFee(true)
    try {
      await setEventHideFee({ data: { id: eventId, hideFee } })
      await queryClient.invalidateQueries({ queryKey: ['event', eventId] })
      queryClient.removeQueries({ queryKey: ['invoice', eventId] })
    } finally {
      setIsTogglingHideFee(false)
    }
  }

  /**
   * Hapus event permanen. FK `orders.event_id` / `items.order_id` pakai
   * ON DELETE CASCADE, jadi semua pesanan + barangnya ikut terhapus. Setelah
   * selesai langsung balik ke beranda karena halaman ini sudah tidak ada isinya.
   */
  async function confirmDeleteEvent() {
    setIsDeletingEvent(true)
    try {
      await deleteEvent({ data: { id: eventId } })
      await queryClient.invalidateQueries({ queryKey: ['events'] })
      await queryClient.invalidateQueries({ queryKey: ['finance-summary'] })
      await navigate({ to: '/' })
      // Detail event-nya sudah tidak ada di server — buang cache-nya biar
      // tombol back tidak memicu refetch ke data yang sudah dihapus.
      queryClient.removeQueries({ queryKey: ['event', eventId] })
    } catch (err) {
      // Mis. event sudah punya tagihan partner: tampilkan alasannya, jangan diam.
      setMergeNotice(err instanceof Error ? err.message : 'Gagal menghapus event')
    } finally {
      setIsDeletingEvent(false)
      setShowDeleteEvent(false)
    }
  }

  return (
    <main className="app-shell relative mx-auto max-w-lg px-4 pb-24 pt-6">
      {ruleNotices.length > 0 && (
        <div className="mb-4 space-y-2">
          {ruleNotices.map((notice) => (
            <div
              key={notice.id}
              className="rounded-xl p-3 text-xs"
              style={{ background: '#fff4e5', color: '#8a4b00' }}
            >
              <p className="font-semibold">
                {notice.changeType === 'deleted'
                  ? `Aturan paket "${notice.ruleName}" dihapus.`
                  : `Aturan paket "${notice.ruleName}" berubah.`}
              </p>
              <p className="mt-1">
                {notice.changeType === 'deleted'
                  ? `${notice.affectedItems} barang di event ini memakai aturan itu. Pesanan yang sudah tercatat tetap utuh.`
                  : `${notice.affectedItems} barang di event ini memakai aturan itu. Pesanan yang sudah tercatat tidak ikut berubah.`}
              </p>
              <button
                type="button"
                onClick={() => handleDismissRuleNotice(notice.id)}
                className="mt-2 font-semibold"
                style={{ color: 'var(--app-accent)' }}
              >
                Mengerti
              </button>
            </div>
          ))}
        </div>
      )}
      <header className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link to="/" style={{ color: 'var(--app-text)' }}>
            <ArrowLeft size={22} />
          </Link>
          <div
            role="button"
            tabIndex={0}
            aria-label="Ubah event"
            onClick={() => setShowEditEvent(true)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                setShowEditEvent(true)
              }
            }}
            className="min-w-0 cursor-pointer"
          >
            <h1 className="flex items-center gap-2 text-lg font-bold">
              {event.name}
              {!event.isActive && (
                <span
                  className="app-badge flex-shrink-0"
                  style={{
                    background: 'var(--app-border)',
                    color: 'var(--app-text-soft)',
                  }}
                >
                  Nonaktif
                </span>
              )}
            </h1>
            <p className="text-xs" style={{ color: 'var(--app-text-soft)' }}>
              Event date{' '}
              {new Date(event.eventDate).toLocaleDateString('id-ID', {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
                timeZone: APP_TIME_ZONE,
              })}
            </p>
          </div>
        </div>
        <div className="flex flex-shrink-0 items-start gap-1">
          {event.calendarEventId && (
            <EventSlotAction eventId={eventId} />
          )}
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowEventMenu((v) => !v)}
            className="rounded-full p-1.5 transition-colors"
            style={{ color: 'var(--app-text-mute)' }}
            aria-label="Menu event"
            aria-expanded={showEventMenu}
          >
            <MoreVertical size={20} />
          </button>

          {showEventMenu && (
            <>
              <div
                className="fixed inset-0 z-50"
                onClick={() => setShowEventMenu(false)}
                aria-hidden="true"
              />
              <div
                className="absolute right-0 top-full z-[60] mt-2 max-h-[calc(100dvh-6rem)] w-72 overflow-y-auto overscroll-contain rounded-2xl border p-3.5 shadow-xl animate-in fade-in slide-in-from-top-1 duration-150"
                style={{
                  background: 'var(--app-card)',
                  borderColor: 'var(--app-border)',
                }}
              >
                <p
                  className="mb-1.5 text-xs font-semibold"
                  style={{ color: 'var(--app-text-soft)' }}
                >
                  Aturan fee jastip untuk event ini
                </p>
                <div className="relative">
                  <span
                    className="pointer-events-none absolute inset-y-0 left-3 flex items-center"
                    style={{ color: 'var(--app-accent)' }}
                  >
                    <Tag size={16} />
                  </span>
                  <select
                    value={event.feeRule?.id ?? ''}
                    onChange={(e) => {
                      handleFeeRuleChange(e.target.value)
                      setShowEventMenu(false)
                    }}
                    className="app-input appearance-none pl-9"
                  >
                    <option value="">Belum dipilih</option>
                    {feeRules.map((rule) => (
                      <option key={rule.id} value={rule.id}>
                        {rule.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div
                  className="my-3 border-t"
                  style={{ borderColor: 'var(--app-border)' }}
                />

                {/* Sembunyikan rincian fee di invoice/tagihan ke pelanggan. */}
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">
                      Sembunyikan rincian fee
                    </p>
                    <p
                      className="mt-0.5 text-xs leading-snug"
                      style={{ color: 'var(--app-text-soft)' }}
                    >
                      Tagihan cuma tampil harga nett (harga asli + fee). Total
                      tetap sama.
                    </p>
                  </div>
                  <Switch
                    checked={event.hideFee}
                    onChange={handleToggleHideFee}
                    label="Sembunyikan rincian fee"
                  />
                </div>

                <div
                  className="my-3 border-t"
                  style={{ borderColor: 'var(--app-border)' }}
                />

                {/* Import / export data pesanan (Excel/CSV), sejajar. */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={!event.isActive || event.isPartnerEvent}
                    onClick={() => {
                      setShowEventMenu(false)
                      setShowImportOrders(true)
                    }}
                    className="flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-xs font-semibold disabled:opacity-50"
                    style={{
                      borderColor: 'var(--app-border)',
                      color: 'var(--app-text)',
                    }}
                  >
                    <FileSpreadsheet size={14} />
                    Import
                  </button>
                  <button
                    type="button"
                    disabled={event.orders.length === 0 || isExportingOrders}
                    onClick={() => void handleExportOrders()}
                    className="flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-xs font-semibold disabled:opacity-50"
                    style={{
                      borderColor: 'var(--app-border)',
                      color: 'var(--app-text)',
                    }}
                  >
                    <Download size={14} />
                    {isExportingOrders ? 'Menyiapkan...' : 'Export'}
                  </button>
                </div>
                <p
                  className="mt-2 text-xs leading-snug"
                  style={{ color: 'var(--app-text-soft)' }}
                >
                  {event.isPartnerEvent
                    ? 'Import tidak tersedia di event partner. Tambah pesanan lewat katalog partner.'
                    : !event.isActive
                    ? 'Event nonaktif — aktifkan dulu untuk import pesanan.'
                    : event.orders.length === 0
                      ? 'Belum ada pesanan untuk diexport.'
                      : 'Import: kolom No urut, Nama, No WA, item, harga, qty & fee (opsional). Export: semua pesanan jadi satu file Excel.'}
                </p>

                <div
                  className="my-3 border-t"
                  style={{ borderColor: 'var(--app-border)' }}
                />

                {/* Nonaktifkan / aktifkan event — nonaktif bukan hapus. */}
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">Event aktif</p>
                    <p
                      className="mt-0.5 text-xs leading-snug"
                      style={{ color: 'var(--app-text-soft)' }}
                    >
                      Kalau mati, event keluar dari daftar aktif dan tidak bisa
                      ditambah pesanan. Data tetap aman.
                    </p>
                  </div>
                  <Switch
                    checked={event.isActive}
                    onChange={handleToggleEventActive}
                    label="Event aktif"
                  />
                </div>

                <div
                  className="my-3 border-t"
                  style={{ borderColor: 'var(--app-border)' }}
                />

                <button
                  type="button"
                  onClick={() => {
                    setShowEventMenu(false)
                    // Event bertagihan tidak bisa dihapus: beri tahu sebelum konfirmasi.
                    if (eventInvoices.length > 0) {
                      setMergeNotice(
                        'Event ini sudah punya tagihan dari partner, jadi tidak bisa dihapus.',
                      )
                      return
                    }
                    setShowDeleteEvent(true)
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold"
                  style={{
                    borderColor: 'var(--app-danger-soft)',
                    color: 'var(--app-danger)',
                  }}
                >
                  <Trash2 size={14} />
                  Hapus event
                </button>
              </div>
            </>
          )}
        </div>
        </div>
      </header>
      {event.calendarEventId && (
        <>
          <EventSlotBanner
            eventId={eventId}
            onOpenStatus={() =>
              navigate({
                to: '/events/$eventId/status',
                search: { tab: undefined },
                params: { eventId },
              })
            }
          />
          <MinPurchaseProgress
            eventId={eventId}
            refreshKey={eventUpdatedAt}
            className="mb-4"
          />
          {unpaidInvoiceCount > 0 && (
            <button
              type="button"
              onClick={() =>
                navigate({
                  to: '/events/$eventId/status',
                  search: { tab: 'riwayat' },
                  params: { eventId },
                })
              }
              className="mb-4 flex w-full items-center justify-between rounded-xl px-3.5 py-3 text-left text-[13px] font-semibold"
              style={{ background: 'var(--app-warning-soft)', color: 'var(--app-warning)' }}
            >
              <span>{unpaidInvoiceCount} tagihan partner belum dibayar</span>
              <span>Lihat →</span>
            </button>
          )}
          <BoothSearchButton
            calendarEventId={event.calendarEventId}
            className="mb-4"
          />
        </>
      )}

      {!event.isActive && (
        <div
          className="mb-4 flex items-start gap-2 rounded-xl border px-4 py-3 text-xs"
          style={{
            borderColor: 'var(--app-warning-soft)',
            background: 'var(--app-warning-soft)',
            color: 'var(--app-warning)',
          }}
        >
          <Info size={15} className="mt-0.5 flex-shrink-0" />
          <span>
            Event ini nonaktif — pesanan baru tidak bisa ditambah. Aktifkan lagi
            lewat menu ⋮ di kanan atas kalau masih ada pesanan susulan.
          </span>
        </div>
      )}

      <section className="mb-4 grid grid-cols-2 gap-3">
        <div className="app-card px-4 py-3">
          <p className="mb-1 text-sm" style={{ color: 'var(--app-text-soft)' }}>
            Uang masuk
          </p>
          <p className="text-lg font-bold">{formatIDR(amountIn)}</p>
        </div>
        <div className="app-card px-4 py-3">
          <p className="mb-1 text-sm" style={{ color: 'var(--app-text-soft)' }}>
            Belum bayar
          </p>
          <p className="text-lg font-bold">{formatIDR(outstanding)}</p>
        </div>
      </section>

      {/* Tab tampilan: per pelanggan (default, seperti sebelumnya) atau per item */}
      <div
        className="mb-3 flex gap-1 rounded-xl border p-1"
        style={{
          borderColor: 'var(--app-border)',
          background: 'var(--app-card)',
        }}
      >
        <button
          type="button"
          onClick={() => {
            setViewMode('perCustomer')
            setSearch('')
          }}
          className="flex-1 rounded-lg py-2 text-xs font-semibold transition-all"
          style={
            viewMode === 'perCustomer'
              ? { background: 'var(--app-accent)', color: 'var(--app-on-solid)' }
              : { color: 'var(--app-text-soft)' }
          }
          aria-pressed={viewMode === 'perCustomer'}
        >
          Per Pelanggan
        </button>
        <button
          type="button"
          onClick={() => {
            setViewMode('perItem')
            setSearch('')
          }}
          className="flex-1 rounded-lg py-2 text-xs font-semibold transition-all"
          style={
            viewMode === 'perItem'
              ? { background: 'var(--app-accent)', color: 'var(--app-on-solid)' }
              : { color: 'var(--app-text-soft)' }
          }
          aria-pressed={viewMode === 'perItem'}
        >
          Per Item
        </button>
      </div>

      <div className="relative mb-3">
        <span
          className="pointer-events-none absolute inset-y-0 left-3 flex items-center"
          style={{ color: 'var(--app-text-mute)' }}
        >
          <Search size={16} />
        </span>
        <input
          placeholder={
            viewMode === 'perItem' ? 'Cari nama barang' : 'Cari nama pelanggan'
          }
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="app-input pl-9"
        />
      </div>

      {viewMode === 'perCustomer' ? (
        /* Filter Status Pembayaran — khusus tab Per Pelanggan (seperti semula) */
        <div className="mb-4 grid grid-cols-4 gap-2">
          <button
            type="button"
            onClick={() =>
              setStatusFilter(statusFilter === 'unpaid' ? null : 'unpaid')
            }
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2 px-1 text-xs font-semibold transition-all border ${
              statusFilter === 'unpaid'
                ? 'border-[var(--app-warning)] bg-[var(--app-warning)] text-[var(--app-on-solid)] shadow-sm'
                : 'border-[var(--app-border)] bg-[var(--app-card)] text-[var(--app-text-soft)] hover:border-[var(--app-warning)]'
            }`}
          >
            <span>Belum</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                statusFilter === 'unpaid'
                  ? 'bg-white/20 text-[var(--app-on-solid)]'
                  : 'bg-[var(--app-warning-soft)] text-[var(--app-warning)]'
              }`}
            >
              {unpaidCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter(statusFilter === 'dp' ? null : 'dp')}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2 px-1 text-xs font-semibold transition-all border ${
              statusFilter === 'dp'
                ? 'border-[var(--app-accent)] bg-[var(--app-accent)] text-[var(--app-on-solid)] shadow-sm'
                : 'border-[var(--app-border)] bg-[var(--app-card)] text-[var(--app-text-soft)] hover:border-[var(--app-accent)]'
            }`}
          >
            <span>DP</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                statusFilter === 'dp'
                  ? 'bg-white/20 text-[var(--app-on-solid)]'
                  : 'bg-[var(--app-accent-soft)] text-[var(--app-accent)]'
              }`}
            >
              {dpCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              setStatusFilter(statusFilter === 'paid' ? null : 'paid')
            }
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2 px-1 text-xs font-semibold transition-all border ${
              statusFilter === 'paid'
                ? 'border-[var(--app-success)] bg-[var(--app-success)] text-[var(--app-on-solid)] shadow-sm'
                : 'border-[var(--app-border)] bg-[var(--app-card)] text-[var(--app-text-soft)] hover:border-[var(--app-success)]'
            }`}
          >
            <span>Lunas</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                statusFilter === 'paid'
                  ? 'bg-white/20 text-[var(--app-on-solid)]'
                  : 'bg-[var(--app-success-soft)] text-[var(--app-success)]'
              }`}
            >
              {paidCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              setStatusFilter(statusFilter === 'shipped' ? null : 'shipped')
            }
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2 px-1 text-xs font-semibold transition-all border ${
              statusFilter === 'shipped'
                ? 'border-[var(--app-info)] bg-[var(--app-info)] text-[var(--app-on-solid)] shadow-sm'
                : 'border-[var(--app-border)] bg-[var(--app-card)] text-[var(--app-text-soft)] hover:border-[var(--app-info)]'
            }`}
          >
            <span>Kirim</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                statusFilter === 'shipped'
                  ? 'bg-white/20 text-[var(--app-on-solid)]'
                  : 'bg-[var(--app-info-soft)] text-[var(--app-info)]'
              }`}
            >
              {shippedCount}
            </span>
          </button>
        </div>
      ) : (
        /* Filter checklist belanja — khusus tab Per Item */
        <div className="mb-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() =>
              setObtainedFilter(obtainedFilter === 'pending' ? null : 'pending')
            }
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2 px-1 text-xs font-semibold transition-all border ${
              obtainedFilter === 'pending'
                ? 'border-[var(--app-warning)] bg-[var(--app-warning)] text-[var(--app-on-solid)] shadow-sm'
                : 'border-[var(--app-border)] bg-[var(--app-card)] text-[var(--app-text-soft)] hover:border-[var(--app-warning)]'
            }`}
          >
            <span>Belum dapat</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                obtainedFilter === 'pending'
                  ? 'bg-white/20 text-[var(--app-on-solid)]'
                  : 'bg-[var(--app-warning-soft)] text-[var(--app-warning)]'
              }`}
            >
              {pendingItemCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              setObtainedFilter(
                obtainedFilter === 'obtained' ? null : 'obtained',
              )
            }
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2 px-1 text-xs font-semibold transition-all border ${
              obtainedFilter === 'obtained'
                ? 'border-[var(--app-success)] bg-[var(--app-success)] text-[var(--app-on-solid)] shadow-sm'
                : 'border-[var(--app-border)] bg-[var(--app-card)] text-[var(--app-text-soft)] hover:border-[var(--app-success)]'
            }`}
          >
            <span>Dapat</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                obtainedFilter === 'obtained'
                  ? 'bg-white/20 text-[var(--app-on-solid)]'
                  : 'bg-[var(--app-success-soft)] text-[var(--app-success)]'
              }`}
            >
              {obtainedItemCount}
            </span>
          </button>
        </div>
      )}

      <div className="flex flex-col gap-3">
        {viewMode === 'perCustomer' && filteredOrders.length === 0 && (
          <p
            className="py-10 text-center text-sm"
            style={{ color: 'var(--app-text-soft)' }}
          >
            {statusFilter || search.trim()
              ? 'Tidak ada pesanan yang sesuai filter.'
              : 'Belum ada pesanan.'}
          </p>
        )}
        {viewMode === 'perItem' && itemSummary.length === 0 && (
          <p
            className="py-10 text-center text-sm"
            style={{ color: 'var(--app-text-soft)' }}
          >
            {obtainedFilter || search.trim()
              ? 'Tidak ada barang yang sesuai filter.'
              : 'Belum ada barang.'}
          </p>
        )}
        {viewMode === 'perItem' && itemSummary.length > 0 && (
          <div className="app-card overflow-hidden">
            <div
              className="flex items-center justify-between border-b px-4 py-2.5 text-xs font-semibold uppercase tracking-wide"
              style={{
                borderColor: 'var(--app-border)',
                color: 'var(--app-text-soft)',
              }}
            >
              <span>Item</span>
              <span>Qty</span>
            </div>
            {itemSummary.map((item) => {
              const key = item.name.toLowerCase()
              const isExpanded = expandedItems.includes(key)
              const allObtained = item.pendingCount === 0

              return (
                <div
                  key={key}
                  className="border-b last:border-b-0"
                  style={{ borderColor: 'var(--app-border)' }}
                >
                  <div className="flex items-center gap-2 px-4 py-3">
                    <input
                      type="checkbox"
                      className="app-checkbox"
                      checked={allObtained}
                      // Sebagian didapat -> tampilkan state "sebagian" biar
                      // kelihatan masih ada sisa yang belum ketemu.
                      ref={(el) => {
                        if (el) {
                          el.indeterminate =
                            !allObtained && item.obtainedQty > 0
                        }
                      }}
                      onChange={() =>
                        handleToggleObtained(item.itemIds, !allObtained)
                      }
                      aria-label={`Tandai ${item.name} sudah didapat`}
                    />
                    <button
                      type="button"
                      onClick={() => toggleItemExpanded(key)}
                      aria-expanded={isExpanded}
                      className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left"
                    >
                      <span className="min-w-0">
                        <span className="block break-words text-sm font-medium">
                          {item.name}
                        </span>
                        <span
                          className="block text-xs"
                          style={{ color: 'var(--app-text-soft)' }}
                        >
                          {item.customers.length} pembeli ·{' '}
                          {allObtained
                            ? 'semua sudah didapat'
                            : `${item.obtainedQty}/${item.qty} pcs didapat`}
                        </span>
                      </span>
                      <span className="flex flex-shrink-0 items-center gap-1.5">
                        <span className="text-sm font-bold">{item.qty}</span>
                        <ChevronRight
                          size={16}
                          style={{
                            color: 'var(--app-text-mute)',
                            transform: isExpanded ? 'rotate(90deg)' : undefined,
                            transition: 'transform 150ms ease',
                          }}
                        />
                      </span>
                    </button>
                  </div>
                  {isExpanded && (
                    <div
                      className="flex flex-col gap-2 border-t px-4 py-3"
                      style={{
                        borderColor: 'var(--app-border)',
                        background: 'var(--app-card-hover)',
                      }}
                    >
                      <p
                        className="text-xs font-semibold"
                        style={{ color: 'var(--app-text-soft)' }}
                      >
                        Yang pesan barang ini
                      </p>
                      {item.customers.map((customer) => {
                        const customerDone =
                          customer.obtainedQty === customer.qty
                        // Sebagian dapat (mis. qty 2, baru 1 pcs ketemu).
                        const customerPartial =
                          !customerDone && customer.obtainedQty > 0

                        return (
                          <div
                            key={customer.name.toLowerCase()}
                            className="flex items-center gap-2 text-sm"
                          >
                            <input
                              type="checkbox"
                              className="app-checkbox"
                              checked={customerDone}
                              ref={(el) => {
                                if (el) el.indeterminate = customerPartial
                              }}
                              onChange={() =>
                                handleToggleObtained(
                                  customer.itemIds,
                                  !customerDone,
                                )
                              }
                              aria-label={`Tandai ${item.name} untuk ${customer.name} sudah didapat`}
                            />
                            <span className="app-avatar h-6 w-6 flex-shrink-0 text-[10px]">
                              {customer.name.at(0)?.toUpperCase()}
                            </span>
                            <span className="min-w-0 flex-1 truncate">
                              {customer.name}
                            </span>
                            <span className="flex-shrink-0 font-semibold">
                              {customerPartial
                                ? `${customer.obtainedQty}/${customer.qty} pcs`
                                : `${customer.qty} pcs`}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            })}
            <div
              className="flex flex-col gap-0.5 px-4 py-3 text-sm font-semibold"
              style={{
                background: 'var(--app-accent-soft)',
                color: 'var(--app-accent)',
              }}
            >
              <div className="flex items-center justify-between">
                <span>{itemSummary.length} jenis barang</span>
                <span>{totalItemQty} pcs</span>
              </div>
              {totalPendingQty > 0 && (
                <div className="flex items-center justify-between text-xs font-medium">
                  <span>Belum didapat</span>
                  <span>{totalPendingQty} pcs</span>
                </div>
              )}
            </div>
          </div>
        )}
        {viewMode === 'perCustomer' &&
          filteredOrders.map((order) => {
            const orderTotal = summarizeItems(order.items).total
            // `paid_amount` di DB NOT NULL default 0, jadi tidak perlu fallback null.
            const remaining = Math.max(0, orderTotal - Number(order.paidAmount))
            const isOpen = expandedOrderIds.has(order.id)
            return (
              <div key={order.id} className="app-card p-3">
                <div
                  role="button"
                  tabIndex={0}
                  aria-expanded={isOpen}
                  onClick={() => toggleOrderExpanded(order.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      toggleOrderExpanded(order.id)
                    }
                  }}
                  className="flex cursor-pointer items-center gap-3"
                >
                  <span className="app-avatar h-9 w-9 flex-shrink-0">
                    {order.customerName.at(0)?.toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold">
                      {order.customerName}
                    </p>
                    {/* Harga dijaga satu baris: `whitespace-nowrap` bikin
                        "N item · Rp…" dan "Sisa Rp…" nggak bisa terbelah. */}
                    <p
                      className="text-[11px] "
                      style={{ color: 'var(--app-text-soft)' }}
                    >
                      <span className="whitespace-nowrap">
                        {order.items.length} item · {formatIDR(orderTotal)}
                        {order.items.some((item) => item.submitStatus === 'pengajuan') && (
                          <span className="ml-1 text-[11px]" style={{ color: 'var(--app-text-mute)' }}>
                            (sementara)
                          </span>
                        )}
                      </span>
                      {order.paymentStatus === 'dp' && (
                        <span style={{ color: 'var(--app-danger)' }}>
                          {' '}
                          ·{' '}
                          <span className="whitespace-nowrap">
                            Sisa {formatIDR(remaining)}
                          </span>
                        </span>
                      )}
                    </p>
                  </span>
                  <div
                    className="relative flex items-center"
                    onClick={(e) => {
                      e.stopPropagation()
                    }}
                  >
                    <select
                      value={order.paymentStatus}
                      onChange={(e) => {
                        e.stopPropagation()
                        const nextStatus = e.target.value as
                          'unpaid' | 'dp' | 'paid' | 'shipped'
                        if (nextStatus === 'dp') {
                          // Nominal DP wajib diisi eksplisit lewat modal —
                          // kalau tidak, backend fallback ke paidAmount lama
                          // (biasanya 0) dan status balik jadi "unpaid".
                          setDpPromptOrderId(order.id)
                          return
                        }
                        handlePaymentStatusChange(order.id, nextStatus)
                      }}
                      className={`cursor-pointer appearance-none rounded-full py-1 pl-2.5 pr-5 text-xs font-semibold outline-none transition-colors border-0 ${
                        order.paymentStatus === 'paid'
                          ? 'app-badge-success'
                          : order.paymentStatus === 'shipped'
                            ? 'app-badge-info'
                            : order.paymentStatus === 'dp'
                              ? 'app-badge-accent'
                              : 'app-badge-warning'
                      }`}
                    >
                      <option value="unpaid">Belum lunas</option>
                      <option value="dp">DP</option>
                      <option value="paid">Lunas</option>
                      <option value="shipped">Dikirim</option>
                    </select>
                    <ChevronDown
                      size={12}
                      className="pointer-events-none absolute right-1 opacity-60"
                    />
                  </div>
                  <ChevronRight
                    size={16}
                    style={{ color: 'var(--app-text-mute)' }}
                  />
                </div>
                <div
                  className="grid"
                  style={{
                    gridTemplateRows: isOpen ? '1fr' : '0fr',
                    transition: 'grid-template-rows 300ms ease',
                  }}
                  aria-hidden={!isOpen}
                >
                <div className="min-h-0 overflow-hidden">
                <div
                  className="mt-3 flex flex-col gap-2 border-t pt-3"
                  style={{ borderColor: 'var(--app-border)' }}
                >
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => openSheet({ type: 'edit', orderId: order.id })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        openSheet({ type: 'edit', orderId: order.id })
                      }
                    }}
                    className="flex cursor-pointer flex-col gap-2"
                  >
                  <ul className="flex flex-col gap-1.5">
                    {previewItemLines(order.items, event.isPartnerEvent).slice(0, 3).map((line) => (
                      <li key={line.name} className="flex items-center justify-between gap-2 text-sm">
                        <span className="min-w-0 truncate">{line.name}</span>
                        <span className="flex-shrink-0 font-semibold">×{line.qty}</span>
                      </li>
                    ))}
                    {previewItemLines(order.items, event.isPartnerEvent).length > 3 && (
                      <li
                        className="text-center text-lg font-bold leading-none"
                        style={{ color: 'var(--app-text-mute)' }}
                        aria-label="Ada barang lain"
                      >
                        ...
                      </li>
                    )}
                  </ul>
                  <div
                    className="mt-1 flex justify-between border-t pt-2 text-sm font-semibold"
                    style={{ borderColor: 'var(--app-border)' }}
                  >
                    <span>Total</span>
                    <span>{formatIDR(orderTotal)}</span>
                  </div>
                  </div>
                  {order.paymentStatus === 'dp' && (
                    <div
                      className="flex flex-col gap-0.5 rounded-xl px-3 py-2 text-xs"
                      style={{
                        background: 'var(--app-accent-soft)',
                        color: 'var(--app-accent)',
                      }}
                    >
                      <div className="flex justify-between">
                        <span>DP dibayar</span>
                        <span className="font-semibold">
                          {formatIDR(Number(order.paidAmount))}
                        </span>
                      </div>
                      <div
                        className="flex justify-between font-semibold"
                        style={{ color: 'var(--app-warning)' }}
                      >
                        <span>Sisa tagihan</span>
                        <span>{formatIDR(remaining)}</span>
                      </div>
                    </div>
                  )}
                  <div
                    className="mt-2 flex gap-2 border-t pt-3"
                    style={{ borderColor: 'var(--app-border)' }}
                  >
                    {(order.paymentStatus === 'unpaid' ||
                      order.paymentStatus === 'dp') &&
                      (billingUnlocked ? (
                        <Link
                          to="/invoice/$eventId/$orderId"
                          params={{ eventId, orderId: order.id }}
                          onClick={(e) => e.stopPropagation()}
                          className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold no-underline"
                          style={{
                            borderColor: 'var(--app-accent-soft)',
                            color: 'var(--app-accent)',
                            background: 'var(--app-accent-soft)',
                          }}
                        >
                          <ReceiptText size={13} />
                          Tagih
                        </Link>
                      ) : (
                        // FREE: tombolnya tetap tampil (biar fiturnya kelihatan),
                        // tapi kliknya cuma nampilin info upgrade — dan server
                        // tetap menolak kalau halaman tagihnya diakses langsung.
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault()
                            e.stopPropagation()
                            setLockedFeature('billing')
                          }}
                          aria-label="Tagih pelanggan (fitur PRO)"
                          className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold"
                          style={{
                            borderColor: 'var(--app-border)',
                            color: 'var(--app-text-mute)',
                          }}
                        >
                          <Lock size={13} />
                          Tagih
                          <ProBadge />
                        </button>
                      ))}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault()
                        setDeletingOrderId(order.id)
                      }}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold"
                      style={{
                        borderColor: 'var(--app-danger-soft)',
                        color: 'var(--app-danger)',
                      }}
                    >
                      <Trash2 size={13} />
                      Hapus
                    </button>
                  </div>
                </div>
                </div>
                </div>
              </div>
            )
          })}
      </div>

      {bundlePriceEdit && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40">
          <div
            className="flex w-full max-w-lg flex-col gap-3 rounded-t-2xl p-4"
            style={{ background: 'var(--app-card)' }}
          >
            <p className="font-semibold">Ubah harga paket</p>
            <p className="text-sm">{bundlePriceEdit.name}</p>
            <p className="text-xs" style={{ color: 'var(--app-text-mute)' }}>
              Isi dan jumlah paket tidak bisa diubah. Hanya harga jual dan fee.
            </p>
            <label className="flex flex-col gap-1 text-sm">
              Harga jual (total paket)
              <RupiahInput
                value={bundlePriceEdit.sellPrice}
                onChange={(v) =>
                  setBundlePriceEdit({ ...bundlePriceEdit, sellPrice: v })
                }
                className="rounded-xl border px-3 py-2"
              />
            </label>
            <label className="flex flex-col gap-1 text-sm">
              Fee (total paket)
              <RupiahInput
                value={bundlePriceEdit.fee}
                onChange={(v) =>
                  setBundlePriceEdit({ ...bundlePriceEdit, fee: v })
                }
                className="rounded-xl border px-3 py-2"
              />
            </label>
            {bundlePriceError && (
              <p role="alert" className="text-sm text-[var(--app-danger)]">{bundlePriceError}</p>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setBundlePriceEdit(null)} disabled={isSavingBundlePrice}>
                Batal
              </button>
              <button type="button" onClick={handleSaveBundlePrice} disabled={isSavingBundlePrice}>
                {isSavingBundlePrice ? 'Menyimpan…' : 'Simpan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {event.isActive && (
        <div className="pointer-events-none fixed inset-x-0 bottom-6 z-40 mx-auto flex max-w-lg justify-end px-6">
          <button
            onClick={() => openSheet({ type: 'create' })}
            className="pointer-events-auto flex h-14 w-14 items-center justify-center rounded-full text-[var(--app-on-solid)] shadow-lg"
            style={{ background: 'var(--app-accent)' }}
            aria-label="Tambah Pesanan"
          >
            <Plus size={26} />
          </button>
        </div>
      )}

      {sheetMode?.type === 'create' && (
        <AddOrderSheet
          eventName={event.name}
          feeTiers={event.feeRule?.tiers ?? []}
          customers={customers}
          itemNameSuggestions={itemNameSuggestions}
          itemPriceSuggestions={itemPriceSuggestions}
          partnerCatalog={partnerCatalog}
          partnerItems={partnerItems}
          onClose={() => closeSheet()}
          onSubmit={handleCreateOrder}
        />
      )}

      {sheetMode?.type === 'duplicate' && duplicateSourceOrder && (
        <AddOrderSheet
          eventName={event.name}
          feeTiers={event.feeRule?.tiers ?? []}
          customers={customers}
          itemNameSuggestions={itemNameSuggestions}
          itemPriceSuggestions={itemPriceSuggestions}
          partnerCatalog={partnerCatalog}
          partnerItems={partnerItems}
          title="Tambah Pesanan"
          submitLabel="Simpan pesanan"
          initialValue={{
            customerName: duplicateSourceOrder.customerName,
            paymentStatus: 'unpaid',
            items: [],
          }}
          onClose={() => closeSheet()}
          onSubmit={handleCreateOrder}
        />
      )}

      {sheetMode?.type === 'edit' && editingOrder && (
        <AddOrderSheet
          eventName={event.name}
          feeTiers={event.feeRule?.tiers ?? []}
          customers={customers}
          itemNameSuggestions={itemNameSuggestions}
          itemPriceSuggestions={itemPriceSuggestions}
          partnerCatalog={partnerCatalog}
          partnerItems={partnerItems}
          title="Edit Pesanan"
          onSubmittedPriceSaved={() => refreshEventData()}
          submitLabel="Simpan perubahan"
          initialValue={{
            customerName: editingOrder.customerName,
            paymentStatus: editingOrder.paymentStatus,
            paidAmount: Number(editingOrder.paidAmount),
            // Bundle partner terkunci: tidak ikut form, tidak dikirim balik.
            items: editingOrder.items
              .filter((item) => item.partnerRuleId === null)
              .map((item) => ({
              id: item.id,
              name: item.name,
              originalPrice: Number(item.originalPrice),
              fee: Number(item.fee),
              qty: item.qty,
              partnerVariantId: item.partnerVariantId,
              submitStatus: item.submitStatus,
              // Checklist belanja dibawa terus, biar updateOrder yang hapus +
              // insert ulang item nggak me-reset status "sudah didapat".
              obtained: item.obtained,
            })),
          }}
          lockedBundles={editingLockedItems
            .filter((item) => item.isBundle)
            .map((item) => ({
              id: item.id,
              name: item.name,
              qty: item.qty,
              total: lineTotal(item),
              sellPrice: Number(item.originalPrice),
              hpp: Number(item.hpp ?? item.originalPrice),
              fee: Number(item.fee),
              partnerRuleId: item.partnerRuleId,
              ruleName: item.ruleName,
              components: item.components.map((c) => ({
                id: c.id,
                partnerVariantId: c.partnerVariantId,
                productName: c.productName,
                size: c.size,
                variation: c.variation,
                qty: c.qty,
                submitStatus: c.submitStatus,
              })),
            }))}
          onSaveLockedBundlePrice={handleSaveBundlePriceInline}
          onRemoveLockedComponent={async (componentId) => {
            await handleRemoveComponent(componentId)
            // Barang satuan hasil bongkar paket belum ada di form. Tutup form supaya
            // simpan berikutnya tidak menimpa barang itu dengan isi form lama.
            closeSheet()
          }}
          onChangeLockedComponent={async (componentId, partnerVariantId) => {
            await handleChangeComponent(componentId, partnerVariantId)
          }}
          onEditLockedBundle={(itemId) => {
            const row = editingLockedItems.find((item) => item.id === itemId)
            if (!row) return
            setBundlePriceEdit({
              itemId,
              name: row.name,
              sellPrice: String(Number(row.originalPrice)),
              fee: String(Number(row.fee)),
            })
          }}
          lockedTotals={{
            ...editingLockedSummary,
            count: editingLockedItems.length,
          }}
          onClose={() => closeSheet()}
          onSubmit={(value) => handleUpdateOrder(editingOrder.id, value)}
        />
      )}

      {showEditEvent && (
        <EditEventModal
          initialValue={{
            name: event.name,
            eventDate: todayIsoDateInAppTimeZone(new Date(event.eventDate)),
            description: event.description ?? '',
          }}
          onClose={() => setShowEditEvent(false)}
          onSubmit={handleEditEvent}
        />
      )}

      {showImportOrders && (
        <ImportOrdersModal
          eventName={event.name}
          feeTiers={event.feeRule?.tiers ?? []}
          feeRuleName={event.feeRule?.name ?? null}
          existingOrders={event.orders}
          customers={customers}
          onClose={() => setShowImportOrders(false)}
          onSubmit={handleImportOrders}
        />
      )}

      <ConfirmModal
        open={Boolean(deletingOrderId)}
        title="Hapus pesanan ini?"
        content="Pesanan dan semua item di dalamnya akan dihapus permanen."
        okText="Ya, hapus"
        cancelText="Batal"
        danger={true}
        loading={isDeleting}
        onOk={confirmDeleteOrder}
        onCancel={() => {
          if (!isDeleting) setDeletingOrderId(null)
        }}
      />

      <DpAmountModal
        open={Boolean(dpPromptOrderId) && Boolean(dpPromptOrder)}
        total={dpPromptTotal}
        defaultAmount={
          dpPromptOrder?.paymentStatus === 'dp'
            ? Number(dpPromptOrder.paidAmount)
            : 0
        }
        loading={isSavingDpAmount}
        onCancel={() => {
          if (!isSavingDpAmount) setDpPromptOrderId(null)
        }}
        onConfirm={confirmDpAmount}
      />

      <ConfirmModal
        open={showDeleteEvent}
        title="Hapus event ini?"
        content={`Event, ${event.orders.length} pesanan beserta semua barangnya akan dihapus permanen dan tidak bisa dikembalikan. Kalau cuma mau menutup event tanpa menghapus data, gunakan tombol "Event aktif" di menu.`}
        okText="Ya, hapus event"
        cancelText="Batal"
        danger={true}
        loading={isDeletingEvent}
        onOk={confirmDeleteEvent}
        onCancel={() => {
          if (!isDeletingEvent) setShowDeleteEvent(false)
        }}
      />

      {/* Info sesaat (alert melayang) — nggak ikut mendorong layout. */}
      {mergeNotice && (
        <Toast message={mergeNotice} onClose={() => setMergeNotice(null)} />
      )}

      <ProLockPrompt
        feature={lockedFeature}
        entitlements={currentUser?.entitlements ?? null}
        onClose={() => setLockedFeature(null)}
      />
    </main>
  )
}