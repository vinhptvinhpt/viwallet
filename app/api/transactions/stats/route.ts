import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { buildTransactionWhere } from '@/lib/txn-filter'

export const dynamic = 'force-dynamic'

// Count and totals (in base currency) for the same filters the list uses.
export async function GET(request: Request) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const where = buildTransactionWhere(user.id, Object.fromEntries(searchParams))
  const [groups, notSpent] = await Promise.all([
    prisma.transaction.groupBy({
      by: ['type'],
      where,
      _count: { _all: true },
      _sum: { convertedAmount: true },
    }),
    // Listed, but not part of the spending total. Categories picked by name are always added up.
    searchParams.get('categoryIds') ? null : prisma.transaction.aggregate({
      where: { AND: [where, { type: 'EXPENSE', category: { notSpending: true } }] },
      _sum: { convertedAmount: true },
    }),
  ])

  let count = 0, income = 0, expense = 0
  for (const g of groups) {
    count += g._count._all
    if (g.type === 'INCOME') income += g._sum.convertedAmount ?? 0
    else expense += g._sum.convertedAmount ?? 0
  }
  expense -= notSpent?._sum.convertedAmount ?? 0
  return NextResponse.json({ count, income, expense })
}
