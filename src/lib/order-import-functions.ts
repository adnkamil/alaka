import { createServerFn } from '@tanstack/react-start'
import { and, eq, isNull } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '../db'
import { customers, events, items, orders } from '../db/schema'
import { brandIdOf } from './brand'
import { getSessionUser } from './auth'
import { planCustomerSync } from './customer-matching'
import { findMergeTarget, mergeItemLines, mergePaidAmount } from './order-merge'
import { MAX_IMPORT_ORDERS } from './order-import'
import { derivePaymentStatus } from './order-totals'
import { lineTotal, partitionLockedItems } from './partner-bundle-lock'
import { isPartnerLinked } from './partner-event-items'

/**
 * Import banyak pesanan sekaligus dari file Excel/CSV (halaman Detail Event).
 *
 * Parsing file-nya sudah dikerjakan di client (`order-import.ts`): satu entri =
 * satu pelanggan, itemnya sudah lengkap dengan fee hasil aturan fee event ini.
 * Tugas handler ini cuma menulis ke database dengan aturan yang SAMA seperti
 * `createOrder`:
 *
 * - Satu pelanggan = satu tagihan per event: barangnya digabung ke pesanan yang
 *   masih belum lunas/DP (aturan gabungnya di `order-merge.ts`). Pesanan yang
 *   sudah lunas/dikirim tetap dibiarkan terpisah.
 * - Hasil import selalu mulai dari **belum lunas** (nominal 0); pembayaran
 *   ditandai manual sesudahnya seperti pesanan biasa.
 *
 * - Kalau `saveCustomers` aktif, nomor HP yang belum ada di daftar Customer
 *   ikut disimpan sebagai customer baru (aturannya di `planCustomerSync`).
 *   Customer yang nomornya sudah terdaftar tidak diubah.
 *
 * Semua pesanan ditulis dalam SATU transaksi supaya tidak ada import yang
 * "setengah masuk" waktu salah satu gagal — isi event tetap bisa ditelusuri.
 */

const importItemSchema = z.object({
  name: z.string().min(1, 'Nama barang wajib diisi'),
  originalPrice: z.number().nonnegative(),
  fee: z.number().nonnegative(),
  qty: z.number().int().min(1, 'Jumlah minimal 1'),
})

const importOrderGroupSchema = z.object({
  customerName: z.string().min(1, 'Nama pelanggan wajib diisi'),
  customerPhone: z.string().max(30).nullable().optional(),
  items: z.array(importItemSchema).min(1, 'Minimal satu barang'),
})

const importOrdersSchema = z.object({
  eventId: z.uuid(),
  orders: z
    .array(importOrderGroupSchema)
    .min(1, 'Tidak ada data yang bisa diimport')
    .max(
      MAX_IMPORT_ORDERS,
      `Maksimal ${MAX_IMPORT_ORDERS} pelanggan sekali import`,
    ),
  /** Simpan nomor HP baru dari file ke daftar Customer. */
  saveCustomers: z.boolean().default(false),
})

export const importOrders = createServerFn({ method: 'POST' })
  .validator(importOrdersSchema)
  .handler(async ({ data }) => {
    const user = await getSessionUser()
    if (!user) throw new Error('Belum login')

    const event = await db.query.events.findFirst({
      where: and(
        eq(events.id, data.eventId),
        eq(events.brandId, brandIdOf(user)),
      ),
    })
    if (!event) throw new Error('Event tidak ditemukan')

    // Event nonaktif = sudah ditutup, jadi tidak boleh nambah pesanan baru —
    // sama seperti `createOrder`.
    if (!event.isActive) {
      throw new Error(
        'Event ini sedang nonaktif. Aktifkan dulu lewat menu ⋮ di halaman event untuk menambah pesanan baru.',
      )
    }

    // Di event partner barang wajib dari katalog partner (harga dan stok dari
    // varian), sedangkan baris import hanya berisi nama dan harga bebas.
    if (await isPartnerLinked(event.calendarEventId)) {
      throw new Error(
        'Import tidak tersedia di event partner. Tambah pesanan lewat katalog partner.',
      )
    }

    return db.transaction(async (tx) => {
      // Dibaca sekali di awal, lalu daftarnya ikut ditambah di dalam loop supaya
      // dua grup dengan nama pelanggan yang sama tidak bikin dua tagihan.
      const knownOrders = await tx.query.orders.findMany({
        where: eq(orders.eventId, data.eventId),
      })

      let created = 0
      let merged = 0
      let itemCount = 0
      let customersCreated = 0

      if (data.saveCustomers) {
        const savedCustomers = await tx.query.customers.findMany({
          where: and(
            eq(customers.brandId, brandIdOf(user)),
            isNull(customers.deletedAt),
          ),
        })
        const { toCreate } = planCustomerSync(data.orders, savedCustomers)
        if (toCreate.length > 0) {
          await tx.insert(customers).values(
            toCreate.map((customer) => ({
              userId: user.id,
              brandId: brandIdOf(user),
              name: customer.name,
              phone: customer.phone,
            })),
          )
        }
        customersCreated = toCreate.length
      }

      for (const group of data.orders) {
        itemCount += group.items.length
        const mergeTarget = findMergeTarget(knownOrders, group.customerName)

        if (!mergeTarget) {
          const [order] = await tx
            .insert(orders)
            .values({
              eventId: data.eventId,
              customerName: group.customerName,
              customerPhone: group.customerPhone ?? null,
              // Belum ada uang yang masuk waktu import.
              paymentStatus: 'unpaid',
              paidAmount: '0',
            })
            .returning()

          await tx.insert(items).values(
            group.items.map((item) => ({
              orderId: order.id,
              name: item.name,
              originalPrice: item.originalPrice.toString(),
              fee: item.fee.toString(),
              qty: item.qty,
              obtained: false,
            })),
          )

          knownOrders.push(order)
          created++
          continue
        }

        // Barang lama dibawa apa adanya (termasuk checklist "sudah didapat"),
        // lalu digabung dengan barang dari file.
        // Baris bundle partner terkunci: tidak ikut digabung dan tidak dihapus.
        const allExistingItems = await tx.query.items.findMany({
          where: eq(items.orderId, mergeTarget.id),
        })
        const { locked: lockedItems, editable: existingItems } =
          partitionLockedItems(allExistingItems)
        const mergedItems = mergeItemLines(
          existingItems.map((item) => ({
            name: item.name,
            originalPrice: Number(item.originalPrice),
            fee: Number(item.fee),
            qty: item.qty,
            obtained: item.obtained,
          })),
          group.items,
        )
        const mergedTotal =
          mergedItems.reduce(
            (sum, item) => sum + (item.originalPrice + item.fee) * item.qty,
            0,
          ) + lockedItems.reduce((sum, row) => sum + lineTotal(row), 0)
        // Barang dari file ini belum dibayar (nominal masuk 0), tapi uang yang
        // sudah masuk sebelumnya tetap dihitung dan tidak boleh lewat total.
        const mergedPaid = mergePaidAmount(
          mergeTarget.paidAmount,
          0,
          mergedTotal,
        )

        await tx
          .update(orders)
          .set({
            paymentStatus: derivePaymentStatus(mergedPaid, mergedTotal),
            paidAmount: mergedPaid.toString(),
            // Pesanan lama yang belum punya nomor ikut dapat nomor dari file.
            customerPhone:
              mergeTarget.customerPhone ?? group.customerPhone ?? null,
            updatedAt: new Date(),
          })
          .where(eq(orders.id, mergeTarget.id))

        // Sama seperti `updateOrder`: baris barang diganti seluruhnya supaya
        // qty hasil penggabungan ikut tersimpan di baris yang sudah ada.
        await tx
          .delete(items)
          .where(
            and(eq(items.orderId, mergeTarget.id), eq(items.isBundle, false)),
          )
        await tx.insert(items).values(
          mergedItems.map((item) => ({
            orderId: mergeTarget.id,
            name: item.name,
            originalPrice: item.originalPrice.toString(),
            fee: item.fee.toString(),
            qty: item.qty,
            obtained: Boolean(item.obtained),
          })),
        )

        // Grup berikutnya dengan nama yang sama harus lihat nominal terbaru.
        mergeTarget.paidAmount = mergedPaid.toString()
        mergeTarget.customerPhone ??= group.customerPhone ?? null
        merged++
      }

      return {
        created,
        merged,
        itemCount,
        customerCount: data.orders.length,
        customersCreated,
      }
    })
  })
