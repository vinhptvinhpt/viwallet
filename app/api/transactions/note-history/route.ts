import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'

export const dynamic = 'force-dynamic'

// The signed-in user's own (note, categoryId) pairs and how often each
// occurred — the raw input for lib/quick-add-history.
export async function GET() {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const groups = await prisma.transaction.groupBy({
    by: ['note', 'categoryId'],
    where: { userId: user.id, type: { in: ['EXPENSE', 'INCOME'] }, note: { not: null } },
    _count: { _all: true },
  })

  const rows: { note: string; categoryId: string; count: number }[] = []
  for (const g of groups) {
    if (g.note === null || g.note.trim() === '') continue
    rows.push({ note: g.note, categoryId: g.categoryId, count: g._count._all })
  }
  return NextResponse.json(rows)
}
