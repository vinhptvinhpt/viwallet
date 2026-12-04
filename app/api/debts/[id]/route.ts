import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'

const updateSchema = z.object({
  counterparty: z.string().optional(),
  dueDate: z.string().optional(),
  note: z.string().optional(),
})

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { id } = await params
  const debt = await prisma.debt.findFirst({
    where: { id, userId: user.id },
    include: { payments: { orderBy: { date: 'desc' } } },
  })
  if (!debt) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return NextResponse.json(debt)
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { id } = await params
  const debt = await prisma.debt.findFirst({ where: { id, userId: user.id } })
  if (!debt) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const body = updateSchema.parse(await request.json())
  const updated = await prisma.debt.update({
    where: { id },
    data: {
      counterparty: body.counterparty,
      dueDate: body.dueDate ? new Date(body.dueDate) : undefined,
      note: body.note,
    },
  })
  return NextResponse.json(updated)
}

export async function DELETE(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { id } = await params
  const debt = await prisma.debt.findFirst({ where: { id, userId: user.id } })
  if (!debt) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const payments = await prisma.debtPayment.findMany({ where: { debtId: id } })
  // Several payments can share a wallet, so total them before writing.
  const reversals = new Map<string, number>()
  for (const p of payments) {
    if (!p.walletId) continue
    const delta = debt.direction === 'I_OWE' ? p.amount : -p.amount
    reversals.set(p.walletId, (reversals.get(p.walletId) ?? 0) + delta)
  }

  const walletUpdates: Array<{ id: string; increment: number }> = []
  for (const [walletId, increment] of reversals) {
    // Older payments may hold a wallet id that was never checked, so scope to the owner.
    const w = await prisma.wallet.findFirst({ where: { id: walletId, userId: user.id } })
    if (w) walletUpdates.push({ id: walletId, increment })
  }

  await prisma.$transaction([
    ...walletUpdates.map(wu => prisma.wallet.update({ where: { id: wu.id }, data: { currentBalance: { increment: wu.increment } } })),
    prisma.debtPayment.deleteMany({ where: { debtId: id } }),
    prisma.debt.delete({ where: { id } }),
  ])
  return NextResponse.json({ ok: true })
}
