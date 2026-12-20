import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { buildNetWorth } from '@/lib/networth'

export const dynamic = 'force-dynamic'

/**
 * GET /api/reports/networth?from=ISO&to=ISO[&walletIds=a,b]
 * Balance history in the range, starting from the last snapshot before `from`
 * so the line begins at the range start. With walletIds, only those wallets.
 */
export async function GET(request: Request) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const url = new URL(request.url)
  const from = new Date(url.searchParams.get('from') ?? '')
  const to = new Date(url.searchParams.get('to') ?? '')
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to) {
    return NextResponse.json({ error: 'Invalid range' }, { status: 400 })
  }
  const walletIds = (url.searchParams.get('walletIds') ?? '').split(',').filter(Boolean)
  const scope = { userId: user.id, ...(walletIds.length ? { walletId: { in: walletIds } } : {}) }

  const before = await prisma.balanceSnapshot.findFirst({
    where: { ...scope, date: { lt: from } },
    orderBy: { date: 'desc' },
    select: { date: true },
  })
  const [rows, wallets] = await Promise.all([
    prisma.balanceSnapshot.findMany({
      where: { ...scope, date: { gte: before?.date ?? from, lte: to } },
      select: { date: true, account: true, walletId: true, label: true, amount: true },
      orderBy: { date: 'asc' },
    }),
    prisma.wallet.findMany({ where: { userId: user.id }, select: { id: true, name: true, color: true } }),
  ])
  return NextResponse.json(buildNetWorth(rows, wallets))
}
