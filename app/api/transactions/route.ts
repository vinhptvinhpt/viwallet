import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { buildTransactionWhere } from '@/lib/txn-filter'
import { TX_INCLUDE } from '@/lib/txn-include'
import { ownedLabelIds } from '@/lib/labels'
import { z } from 'zod'

export const dynamic = 'force-dynamic'

const transactionSchema = z.object({
  walletId: z.string().uuid(),
  categoryId: z.string(),
  tripId: z.string().uuid().nullable().optional(),
  type: z.enum(['EXPENSE', 'INCOME', 'TRANSFER', 'DEBT_LOAN']).default('EXPENSE'),
  amount: z.number().int().positive(),
  currency: z.string().length(3),
  exchangeRate: z.number().positive().nullable().optional(),
  convertedAmount: z.number().int().positive(),
  date: z.string().datetime(),
  note: z.string().max(500).nullable().optional(),
  photos: z.array(z.string()).default([]),
  withPeople: z.array(z.string()).default([]),
  location: z.string().nullable().optional(),
  isRecurring: z.boolean().default(false),
  labelIds: z.array(z.string().uuid()).max(20).optional(),
})

export async function GET(request: Request) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const limit = parseInt(searchParams.get('limit') ?? '30')
  const offset = parseInt(searchParams.get('offset') ?? '0')

  const transactions = await prisma.transaction.findMany({
    where: buildTransactionWhere(user.id, Object.fromEntries(searchParams)),
    include: TX_INCLUDE,
    orderBy: { date: 'desc' },
    take: limit,
    skip: offset,
  })

  return NextResponse.json(transactions)
}

export async function POST(request: Request) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const parsed = transactionSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })

  const { labelIds, ...fields } = parsed.data

  const wallet = await prisma.wallet.findFirst({ where: { id: fields.walletId, userId: user.id } })
  if (!wallet) return NextResponse.json({ error: 'Wallet not found' }, { status: 400 })
  const category = await prisma.category.findFirst({
    where: { id: fields.categoryId, OR: [{ userId: user.id }, { userId: null }] },
  })
  if (!category) return NextResponse.json({ error: 'Category not found' }, { status: 400 })
  if (fields.tripId) {
    const trip = await prisma.trip.findFirst({ where: { id: fields.tripId, userId: user.id } })
    if (!trip) return NextResponse.json({ error: 'Trip not found' }, { status: 400 })
  }

  const labels = await ownedLabelIds(user.id, labelIds)
  const transaction = await prisma.transaction.create({
    data: {
      ...fields,
      userId: user.id,
      date: new Date(fields.date),
      ...(labels?.length && { labels: { connect: labels.map((id) => ({ id })) } }),
    },
    include: TX_INCLUDE,
  })

  // Update wallet balance: income adds, expense subtracts
  const delta = parsed.data.type === 'INCOME' ? parsed.data.amount : -parsed.data.amount
  await prisma.wallet.update({
    where: { id: parsed.data.walletId },
    data: { currentBalance: { increment: delta } },
  })

  return NextResponse.json(transaction, { status: 201 })
}
