import { createServerFn } from '@tanstack/react-start'
import { and, eq, isNull } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '../db'
import { customers } from '../db/schema'
import { brandIdOf } from './brand'
import { getSessionUser } from './auth'
import { queryActiveCustomers } from './customers-queries'
import { findDuplicateCustomer } from './customer-matching'

async function requireUser() {
  const user = await getSessionUser()
  if (!user) throw new Error('Belum login')
  return user
}

/**
 * Tolak customer dobel: nomor HP yang sama sudah dipakai customer lain, atau
 * (kalau tanpa nomor) nama yang sama sudah ada tanpa nomor juga.
 */
async function assertNotDuplicate(
  brandId: string,
  input: { name: string; phone?: string },
  excludeId?: string,
) {
  const existing = await queryActiveCustomers(brandId)
  const duplicate = findDuplicateCustomer(
    existing.filter((customer) => customer.id !== excludeId),
    input,
  )
  if (!duplicate) return
  throw new Error(
    duplicate.reason === 'phone'
      ? `Nomor ini sudah terdaftar atas nama ${duplicate.customer.name}.`
      : `Customer ${duplicate.customer.name} sudah ada.`,
  )
}

const customerInputSchema = z.object({
  name: z.string().min(1, 'Nama customer wajib diisi'),
  phone: z.string().trim().optional(),
  address: z.string().trim().optional(),
})

export const listCustomers = createServerFn({ method: 'GET' }).handler(
  async () => {
    const user = await requireUser()
    return queryActiveCustomers(brandIdOf(user))
  },
)

export const createCustomer = createServerFn({ method: 'POST' })
  .validator(customerInputSchema)
  .handler(async ({ data }) => {
    const user = await requireUser()
    await assertNotDuplicate(brandIdOf(user), data)
    const [customer] = await db
      .insert(customers)
      .values({
        userId: user.id,
        brandId: user.brandId,
        name: data.name,
        phone: data.phone || null,
        address: data.address || null,
      })
      .returning()
    return customer
  })

export const updateCustomer = createServerFn({ method: 'POST' })
  .validator(customerInputSchema.extend({ id: z.uuid() }))
  .handler(async ({ data }) => {
    const user = await requireUser()
    const existing = await db.query.customers.findFirst({
      where: and(
        eq(customers.id, data.id),
        eq(customers.brandId, brandIdOf(user)),
        isNull(customers.deletedAt),
      ),
    })
    if (!existing) throw new Error('Customer tidak ditemukan')
    await assertNotDuplicate(brandIdOf(user), data, data.id)

    await db
      .update(customers)
      .set({
        name: data.name,
        phone: data.phone || null,
        address: data.address || null,
        updatedAt: new Date(),
      })
      .where(eq(customers.id, data.id))
  })

// Soft delete: tandai deletedAt, baris tidak dihapus dari database supaya
// riwayat/relasi lain yang mungkin merujuk ke customer ini tetap aman.
export const deleteCustomer = createServerFn({ method: 'POST' })
  .validator(z.object({ id: z.uuid() }))
  .handler(async ({ data }) => {
    const user = await requireUser()
    await db
      .update(customers)
      .set({ deletedAt: new Date(), updatedAt: new Date() })
      .where(
        and(
          eq(customers.id, data.id),
          eq(customers.brandId, brandIdOf(user)),
          isNull(customers.deletedAt),
        ),
      )
  })
