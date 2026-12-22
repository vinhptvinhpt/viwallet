import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { dayAt } from '@/lib/deposits'
import { WALLET_SELECT } from '@/lib/deposit-input'
import { INTEREST_CATEGORIES, pickCategory, settlePlan } from '@/lib/settle'

const input = z.object({
  /** Everything the bank paid out: principal + interest. */
  received: z.number().int().positive(),
  walletId: z.string().uuid(),
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** false = only mark the deposit as settled. */
  record: z.boolean().default(true),
})

// Settles a deposit with the amount really received: the interest becomes
// income, and the principal is transferred if it was paid into another wallet.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { id } = await params

  const parsed = input.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Invalid amount, wallet or date' }, { status: 400 })
  const { received, walletId, day, record } = parsed.data

  const deposit = await prisma.termDeposit.findFirst({ where: { id, userId: user.id } })
  if (!deposit) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  if (received < deposit.principal) {
    return NextResponse.json({ error: 'The amount received is less than the principal' }, { status: 400 })
  }
  const wallet = await prisma.wallet.findFirst({ where: { id: walletId, userId: user.id } })
  if (!wallet) return NextResponse.json({ error: 'Wallet not found' }, { status: 400 })
  if (record && wallet.currency !== deposit.currency) {
    return NextResponse.json({ error: `Choose a ${deposit.currency} wallet` }, { status: 400 })
  }

  const { interest, movePrincipal } = settlePlan(deposit.principal, received, deposit.walletId, walletId)
  const category = record && interest > 0
    ? pickCategory(
        await prisma.category.findMany({
          where: { type: 'INCOME', OR: [{ userId: user.id }, { userId: null }] },
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        }),
        'INCOME', INTEREST_CATEGORIES)
    : null
  if (record && interest > 0 && !category) {
    return NextResponse.json({ error: 'Create an income category first' }, { status: 400 })
  }

  const date = dayAt(day)
  const updated = await prisma.$transaction(async tx => {
    // Claiming the ACTIVE row first makes a double tap record the money once.
    const { count } = await tx.termDeposit.updateMany({
      where: { id, userId: user.id, status: 'ACTIVE' },
      data: { status: 'CLOSED', closedAt: date, interest },
    })
    if (!count) return null

    if (record) {
      if (category) {
        await tx.transaction.create({
          data: {
            userId: user.id, walletId, categoryId: category.id, type: 'INCOME',
            amount: interest, convertedAmount: interest, currency: deposit.currency,
            date, note: `Interest: ${deposit.bank} · ${deposit.name}`,
          },
        })
        await tx.wallet.update({ where: { id: walletId }, data: { currentBalance: { increment: interest } } })
      }
      if (movePrincipal && deposit.walletId) {
        await tx.transfer.create({
          data: {
            userId: user.id, fromWalletId: deposit.walletId, toWalletId: walletId,
            amount: deposit.principal, toAmount: deposit.principal,
            date, note: `Principal: ${deposit.bank} · ${deposit.name}`,
          },
        })
        await tx.wallet.update({ where: { id: deposit.walletId }, data: { currentBalance: { decrement: deposit.principal } } })
        await tx.wallet.update({ where: { id: walletId }, data: { currentBalance: { increment: deposit.principal } } })
      }
    }
    return tx.termDeposit.findUniqueOrThrow({ where: { id }, include: { wallet: { select: WALLET_SELECT } } })
  })

  if (!updated) return NextResponse.json({ error: 'This deposit is already settled' }, { status: 409 })
  return NextResponse.json({ ...updated, bank: updated.wallet?.name ?? updated.bank })
}
