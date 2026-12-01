import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'
import { TX_INCLUDE } from '@/lib/txn-include'
import { ownedLabelIds } from '@/lib/labels'

export const dynamic = 'force-dynamic'

const updateSchema = z.object({
  walletId: z.string().uuid().optional(),
  categoryId: z.string().optional(),
  type: z.enum(['EXPENSE', 'INCOME', 'TRANSFER', 'DEBT_LOAN']).optional(),
  amount: z.number().int().positive().optional(),
  currency: z.string().length(3).optional(),
  exchangeRate: z.number().positive().nullable().optional(),
  convertedAmount: z.number().int().positive().optional(),
  date: z.string().datetime().optional(),
  note: z.string().max(500).nullable().optional(),
  photos: z.array(z.string()).optional(),
  withPeople: z.array(z.string()).optional(),
  location: z.string().nullable().optional(),
  labelIds: z.array(z.string().uuid()).max(20).optional(),
})

// Signed effect of a transaction on its wallet's balance.
const balanceEffect = (type: string, amount: number) => (type === 'INCOME' ? amount : -amount)

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params

  const existing = await prisma.transaction.findFirst({ where: { id, userId: user.id } })
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const body = await request.json()
  const parsed = updateSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })

  const { labelIds, ...fields } = parsed.data

  if (fields.walletId && fields.walletId !== existing.walletId) {
    const owned = await prisma.wallet.findFirst({ where: { id: fields.walletId, userId: user.id } })
    if (!owned) return NextResponse.json({ error: 'Wallet not found' }, { status: 400 })
  }
  if (fields.categoryId && fields.categoryId !== existing.categoryId) {
    const visible = await prisma.category.findFirst({
      where: { id: fields.categoryId, OR: [{ userId: user.id }, { userId: null }] },
    })
    if (!visible) return NextResponse.json({ error: 'Category not found' }, { status: 400 })
  }

  const data: Record<string, unknown> = { ...fields }
  if (fields.date) data.date = new Date(fields.date)
  const labels = await ownedLabelIds(user.id, labelIds)
  if (labels) data.labels = { set: labels.map((labelId) => ({ id: labelId })) }

  const oldEffect = balanceEffect(existing.type, existing.amount)
  const newWalletId = fields.walletId ?? existing.walletId
  const newEffect = balanceEffect(fields.type ?? existing.type, fields.amount ?? existing.amount)

  const transaction = await prisma.$transaction(async (db) => {
    const updated = await db.transaction.update({ where: { id }, data, include: TX_INCLUDE })
    if (newWalletId !== existing.walletId) {
      await db.wallet.update({ where: { id: existing.walletId }, data: { currentBalance: { increment: -oldEffect } } })
      await db.wallet.update({ where: { id: newWalletId }, data: { currentBalance: { increment: newEffect } } })
    } else if (newEffect !== oldEffect) {
      await db.wallet.update({ where: { id: newWalletId }, data: { currentBalance: { increment: newEffect - oldEffect } } })
    }
    return updated
  })

  return NextResponse.json(transaction)
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params

  const tx = await prisma.transaction.findFirst({ where: { id, userId: user.id } })
  if (!tx) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  await prisma.$transaction([
    prisma.transaction.delete({ where: { id } }),
    prisma.wallet.update({
      where: { id: tx.walletId },
      data: { currentBalance: { increment: -balanceEffect(tx.type, tx.amount) } },
    }),
  ])

  return NextResponse.json({ success: true })
}
