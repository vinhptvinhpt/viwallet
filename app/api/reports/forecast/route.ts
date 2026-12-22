import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { buildForecast } from '@/lib/forecast'
import { snapshotDay } from '@/lib/networth'

export const dynamic = 'force-dynamic'

export async function GET() {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const today = snapshotDay(new Date())
  const [days, deposits] = await Promise.all([
    prisma.balanceSnapshot.groupBy({
      by: ['date'], where: { userId: user.id, currency: 'VND', date: { gte: new Date(today.getTime() - 430 * 86_400_000) } },
      _sum: { amount: true }, orderBy: { date: 'asc' },
    }),
    prisma.termDeposit.findMany({
      where: { userId: user.id, status: 'ACTIVE', currency: 'VND' }, include: { wallet: { select: { name: true } } },
    }),
  ])
  return NextResponse.json(buildForecast({
    today: today.toISOString().slice(0, 10),
    days: days.map(d => ({ date: d.date, total: d._sum.amount ?? 0 })),
    deposits: deposits.map(d => ({ ...d, bank: d.wallet?.name ?? d.bank })),
  }))
}
