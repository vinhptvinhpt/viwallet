import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'
import { dayAt } from '@/lib/deposits'

import { depositInput } from '@/lib/deposit-input'

const body = z.union([depositInput, z.object({ items: z.array(depositInput).min(1).max(100) })])

const toData = (d: z.infer<typeof depositInput>) => ({
  ...d,
  interest: d.interest ?? null,
  note: d.note || null,
  startDate: dayAt(d.startDate),
  maturityDate: dayAt(d.maturityDate),
})

export async function GET() {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const deposits = await prisma.termDeposit.findMany({
    where: { userId: user.id },
    orderBy: { maturityDate: 'asc' },
  })
  return NextResponse.json(deposits)
}

export async function POST(request: Request) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const parsed = body.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Invalid deposit' }, { status: 400 })

  const items = 'items' in parsed.data ? parsed.data.items : [parsed.data]
  for (const d of items) {
    if (d.maturityDate <= d.startDate) return NextResponse.json({ error: 'Maturity must be after start' }, { status: 400 })
  }
  const created = await prisma.$transaction(
    items.map(d => prisma.termDeposit.create({ data: { userId: user.id, ...toData(d) } })),
  )
  return NextResponse.json('items' in parsed.data ? created : created[0], { status: 201 })
}
