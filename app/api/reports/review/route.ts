import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { MONTH, addMonth } from '@/lib/months'
import { buildReview } from '@/lib/review'
import { WITHOUT_NOT_SPENDING } from '@/lib/spending'

export const dynamic = 'force-dynamic'

/** GET /api/reports/review?month=yyyy-MM&tz=<getTimezoneOffset>[&walletIds=a,b] */
export async function GET(request: Request) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const q = new URL(request.url).searchParams
  const month = q.get('month') ?? ''
  const tz = Number(q.get('tz') ?? 0)
  if (!MONTH.test(month) || !Number.isFinite(tz) || Math.abs(tz) > 900) return NextResponse.json({ error: 'Invalid month' }, { status: 400 })
  const walletIds = (q.get('walletIds') ?? '').split(',').filter(Boolean)
  const start = (m: string) => new Date(Date.parse(`${m}-01T00:00:00Z`) + tz * 60_000)

  const rows = await prisma.transaction.findMany({
    where: {
      userId: user.id, type: { in: ['EXPENSE', 'INCOME'] }, date: { gte: start(addMonth(month, -3)), lt: start(addMonth(month, 1)) },
      ...WITHOUT_NOT_SPENDING,
      ...(walletIds.length ? { walletId: { in: walletIds } } : {}),
    },
    select: {
      id: true, type: true, convertedAmount: true, date: true, note: true,
      category: { select: { id: true, name: true, parentCategory: { select: { id: true, name: true } } } },
    },
  })
  return NextResponse.json(buildReview({
    month, tz, now: new Date(),
    txs: rows.map(r => ({
      id: r.id, type: r.type, amount: r.convertedAmount, date: r.date, note: r.note,
      category: r.category.parentCategory ?? { id: r.category.id, name: r.category.name },
    })),
  }))
}
