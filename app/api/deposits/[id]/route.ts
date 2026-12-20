import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'
import { dayAt } from '@/lib/deposits'
import { depositInput } from '@/lib/deposit-input'

const patch = depositInput.partial().extend({ status: z.enum(['ACTIVE', 'CLOSED']).optional() })

type Ctx = { params: Promise<{ id: string }> }

export async function PATCH(request: Request, { params }: Ctx) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { id } = await params
  const existing = await prisma.termDeposit.findFirst({ where: { id, userId: user.id } })
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const parsed = patch.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Invalid deposit' }, { status: 400 })
  const { startDate, maturityDate, status, ...rest } = parsed.data
  const start = startDate ? dayAt(startDate) : existing.startDate
  const end = maturityDate ? dayAt(maturityDate) : existing.maturityDate
  if (end <= start) return NextResponse.json({ error: 'Maturity must be after start' }, { status: 400 })

  const updated = await prisma.termDeposit.update({
    where: { id },
    data: {
      ...rest,
      startDate: start,
      maturityDate: end,
      ...(status && status !== existing.status
        ? { status, closedAt: status === 'CLOSED' ? new Date() : null }
        : {}),
    },
  })
  return NextResponse.json(updated)
}

export async function DELETE(_: Request, { params }: Ctx) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { id } = await params
  const { count } = await prisma.termDeposit.deleteMany({ where: { id, userId: user.id } })
  if (!count) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return new NextResponse(null, { status: 204 })
}
