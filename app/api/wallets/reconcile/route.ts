import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { pickCategory, reconcileEntry, UNRECORDED_EXPENSE, UNRECORDED_INCOME } from '@/lib/settle'

const input = z.object({
  items: z.array(z.object({
    walletId: z.string().uuid(),
    /** The balance the app showed when the user typed the real one. */
    seen: z.number().int(),
    actual: z.number().int(),
    mode: z.enum(['RECORD', 'ADJUST']),
  })).min(1).max(50),
})

class Changed extends Error {}

// Sets wallets to their real balances. RECORD logs the gap as an "Unrecorded"
// transaction; ADJUST shifts the opening balance, leaving reports untouched.
export async function POST(request: Request) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const parsed = input.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Invalid balances' }, { status: 400 })

  const { items } = parsed.data
  const ids = [...new Set(items.map(i => i.walletId))]
  if (ids.length !== items.length) return NextResponse.json({ error: 'Each wallet once' }, { status: 400 })
  const [wallets, categories] = await Promise.all([
    prisma.wallet.findMany({ where: { id: { in: ids }, userId: user.id } }),
    prisma.category.findMany({
      where: { OR: [{ userId: user.id }, { userId: null }] },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    }),
  ])
  if (wallets.length !== ids.length) return NextResponse.json({ error: 'Unknown wallet' }, { status: 400 })
  const byType = {
    EXPENSE: pickCategory(categories, 'EXPENSE', UNRECORDED_EXPENSE),
    INCOME: pickCategory(categories, 'INCOME', UNRECORDED_INCOME),
  }

  try {
    const changed = await prisma.$transaction(async tx => {
      let n = 0
      for (const item of items) {
        const wallet = wallets.find(w => w.id === item.walletId)!
        if (Math.round(wallet.currentBalance) !== item.seen) throw new Changed()
        const entry = reconcileEntry(wallet.currentBalance, item.actual)
        if (!entry) continue
        const category = byType[entry.type]
        const record = item.mode === 'RECORD'
        if (record && !category) throw new Error('No category')
        // Only if nothing moved the balance since it was read.
        const { count } = await tx.wallet.updateMany({
          where: { id: wallet.id, currentBalance: wallet.currentBalance },
          data: {
            currentBalance: { increment: entry.diff },
            ...(record ? {} : { initialBalance: { increment: entry.diff } }),
          },
        })
        if (!count) throw new Changed()
        if (record) {
          await tx.transaction.create({
            data: {
              userId: user.id, walletId: wallet.id, categoryId: category!.id, type: entry.type,
              amount: entry.amount, convertedAmount: entry.amount, currency: wallet.currency,
              date: new Date(), note: 'Unrecorded (reconcile)',
            },
          })
        }
        n++
      }
      return n
    })
    return NextResponse.json({ changed })
  } catch (e) {
    if (e instanceof Changed) {
      return NextResponse.json({ error: 'A balance changed meanwhile. Reload and check again.' }, { status: 409 })
    }
    return NextResponse.json({ error: 'Could not reconcile' }, { status: 500 })
  }
}
