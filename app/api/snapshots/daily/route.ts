import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { snapshotDay } from '@/lib/networth'

export const dynamic = 'force-dynamic'

/**
 * Vercel Cron (GET, "Authorization: Bearer $CRON_SECRET"): records today's balance of every
 * non-archived wallet. Rows that already exist for today (an import, or an earlier run) are kept.
 * Read-only for wallets: it never changes a balance.
 */
export async function GET(request: Request) {
  if (!process.env.CRON_SECRET || request.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const date = snapshotDay(new Date())
  const wallets = await prisma.wallet.findMany({
    where: { archived: false },
    select: { id: true, userId: true, name: true, currentBalance: true, currency: true },
  })
  const { count } = await prisma.balanceSnapshot.createMany({
    data: wallets.map(w => ({
      userId: w.userId,
      date,
      account: w.id,
      walletId: w.id,
      label: w.name,
      amount: w.currentBalance,
      currency: w.currency,
      source: 'AUTO' as const,
    })),
    skipDuplicates: true,
  })
  return NextResponse.json({ date: date.toISOString().slice(0, 10), wallets: wallets.length, created: count })
}
