import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'

export const dynamic = 'force-dynamic'

const labelSchema = z.object({
  name: z.string().trim().min(1).max(30),
  color: z.string().min(1).optional(),
})

export async function GET() {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const labels = await prisma.label.findMany({
    where: { userId: user.id },
    select: { id: true, name: true, color: true, _count: { select: { transactions: true } } },
  })
  const result = labels
    .map(({ _count, ...l }) => ({ ...l, usage: _count.transactions }))
    .sort((a, b) => b.usage - a.usage || a.name.localeCompare(b.name))
  return NextResponse.json(result)
}

export async function POST(request: Request) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const parsed = labelSchema.safeParse(await request.json())
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })

  const existing = await prisma.label.findFirst({
    where: { userId: user.id, name: { equals: parsed.data.name, mode: 'insensitive' } },
    select: { id: true, name: true, color: true },
  })
  if (existing) return NextResponse.json(existing)

  const label = await prisma.label.create({
    data: { userId: user.id, ...parsed.data },
    select: { id: true, name: true, color: true },
  })
  return NextResponse.json(label, { status: 201 })
}
