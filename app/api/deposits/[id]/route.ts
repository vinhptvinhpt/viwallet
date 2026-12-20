import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'
import { dayAt } from '@/lib/deposits'
import { depositInput, WALLET_SELECT } from '@/lib/deposit-input'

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
  const { startDate, maturityDate, status, walletId, ...rest } = parsed.data
  const start = startDate ? dayAt(startDate) : existing.startDate
  const end = maturityDate ? dayAt(maturityDate) : existing.maturityDate
  if (end <= start) return NextResponse.json({ error: 'Maturity must be after start' }, { status: 400 })

  let bank: { walletId: string; bank: string } | undefined
  if (walletId) {
    const wallet = await prisma.wallet.findFirst({ where: { id: walletId, userId: user.id }, select: { name: true } })
    if (!wallet) return NextResponse.json({ error: 'Choose one of your banks' }, { status: 400 })
    bank = { walletId, bank: wallet.name }
  }

  const updated = await prisma.termDeposit.update({
    where: { id },
    data: {
      ...rest,
      ...bank,
      startDate: start,
      maturityDate: end,
      ...(status && status !== existing.status
        ? { status, closedAt: status === 'CLOSED' ? new Date() : null }
        : {}),
    },
    include: { wallet: { select: WALLET_SELECT } },
  })
  return NextResponse.json({ ...updated, bank: updated.wallet?.name ?? updated.bank })
}

export async function DELETE(_: Request, { params }: Ctx) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { id } = await params
  const { count } = await prisma.termDeposit.deleteMany({ where: { id, userId: user.id } })
  if (!count) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return new NextResponse(null, { status: 204 })
}
