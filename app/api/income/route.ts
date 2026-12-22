import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { MONTH } from '@/lib/months'

export const dynamic = 'force-dynamic'

const list = (userId: string) => prisma.incomeRecord.findMany({
  where: { userId }, orderBy: [{ month: 'asc' }, { createdAt: 'asc' }, { source: 'asc' }], select: { month: true, source: true, amount: true },
})

export async function GET() {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  return NextResponse.json(await list(user.id))
}

const input = z.object({
  month: z.string().regex(MONTH),
  items: z.array(z.object({ source: z.string().trim().min(1).max(40), amount: z.number().int().nonnegative() })).max(20),
}).refine(b => new Set(b.items.map(i => i.source.toLowerCase())).size === b.items.length, 'Each source can appear once')

/** Replaces one month. Changes neither balances nor transactions. */
export async function PUT(request: Request) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const parsed = input.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid data' }, { status: 400 })
  const { month, items } = parsed.data
  await prisma.$transaction([
    prisma.incomeRecord.deleteMany({ where: { userId: user.id, month } }),
    prisma.incomeRecord.createMany({ data: items.filter(i => i.amount > 0).map(i => ({ ...i, month, userId: user.id })) }),
  ])
  return NextResponse.json(await list(user.id))
}
