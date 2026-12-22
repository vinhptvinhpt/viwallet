import { prisma as defaultDb } from '@/lib/prisma'
import { balanceEffect } from '@/lib/balance'
import { parseQuickAdd, type QuickAddCategory } from '@/lib/quick-add'
import { buildHistoryModel } from '@/lib/quick-add-history'
import { pickCategory } from '@/lib/settle'

// Keeps the acting user's own wallet in step with Split. Their share is a normal
// expense, so reports show what they really spent. What they paid for others, or
// others paid for them, only changes the balance: it is a debt until settled.
// Another member's wallet is never touched. Amounts are minor units (x100).

const FOOD = ['Food & Drinks', 'Ăn uống', 'Food', 'Food & Dining', 'Restaurant, fast-food', 'Groceries']

/** The wallet must end up lower by exactly what was paid: -share + advance = -paid. */
export const advanceOf = (share: number, paid: number) => share - paid

const noon = (d: string | Date) => new Date(`${new Date(d).toISOString().slice(0, 10)}T12:00:00.000Z`)

export async function groupWallets(userId: string, db: any = defaultDb) {
  const rows = await db.wallet.findMany({
    where: { userId, archived: false }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    select: { id: true, name: true, type: true, purpose: true, currency: true },
  })
  return rows as { id: string; name: string; type: string; purpose: string; currency: string }[]
}

async function ownWallet(tx: any, userId: string, walletId: string, groupId: string) {
  const [wallet, group] = await Promise.all([
    tx.wallet.findFirst({ where: { id: walletId, userId, archived: false } }),
    tx.splitGroup.findUnique({ where: { id: groupId }, select: { currency: true } }),
  ])
  if (!wallet || wallet.currency !== group?.currency) throw new Error('Choose one of your wallets in the group currency')
  return wallet
}

const move = async (tx: any, walletId: string, by: number) => {
  if (by !== 0) await tx.wallet.update({ where: { id: walletId }, data: { currentBalance: { increment: by } } })
}

async function categoryFor(tx: any, userId: string, description: string) {
  const [categories, groups] = await Promise.all([
    tx.category.findMany({ where: { type: 'EXPENSE', OR: [{ userId }, { userId: null }] }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
    tx.transaction.groupBy({
      by: ['note', 'categoryId'], where: { userId, type: 'EXPENSE', note: { not: null } }, _count: { _all: true },
    }),
  ])
  const history = buildHistoryModel(groups.flatMap((g: any) => (g.note?.trim() ? [{ note: g.note, categoryId: g.categoryId, count: g._count._all }] : [])))
  const guess = parseQuickAdd(`1k ${description}`, { wallets: [], categories: categories as QuickAddCategory[], history })
  const category = (guess.categoryMatched && categories.find((c: any) => c.id === guess.categoryId)) || pickCategory(categories, 'EXPENSE', FOOD)
  if (!category) throw new Error('Add an expense category first')
  return category as { id: string; name: string }
}

interface Mine { share: number; paid: number; date: string | Date; description: string }

async function createShare(tx: any, userId: string, wallet: { id: string; currency: string }, m: Mine) {
  const category = await categoryFor(tx, userId, m.description)
  const t = await tx.transaction.create({
    data: {
      userId, walletId: wallet.id, categoryId: category.id, type: 'EXPENSE', amount: m.share, convertedAmount: m.share,
      currency: wallet.currency, date: noon(m.date), note: m.description,
    },
  })
  return { id: t.id as string, category: category.name }
}

export async function linkExpense(tx: any, e: Mine & { userId: string; walletId: string; groupId: string; expenseId: string }) {
  if (e.share === 0 && e.paid === 0) return null
  const wallet = await ownWallet(tx, e.userId, e.walletId, e.groupId)
  const mine = e.share > 0 ? await createShare(tx, e.userId, wallet, e) : null
  await tx.splitEntry.create({
    data: { userId: e.userId, walletId: wallet.id, sourceId: e.expenseId, transactionId: mine?.id ?? null, advance: advanceOf(e.share, e.paid) },
  })
  await move(tx, wallet.id, -e.paid)
  return { share: e.share, paid: e.paid, category: mine?.category ?? null, wallet: wallet.name as string }
}

export async function linkSettlement(tx: any, s: { userId: string; walletId: string; groupId: string; settlementId: string; received: number }) {
  const wallet = await ownWallet(tx, s.userId, s.walletId, s.groupId)
  await tx.splitEntry.create({ data: { userId: s.userId, walletId: wallet.id, sourceId: s.settlementId, advance: s.received } })
  await move(tx, wallet.id, s.received)
}

/** After an edit. The transaction may have been changed or deleted by hand in Transactions: build on what it is now. */
export async function resyncExpense(tx: any, userId: string, expenseId: string, m: Mine) {
  const entry = await tx.splitEntry.findUnique({ where: { userId_sourceId: { userId, sourceId: expenseId } }, include: { wallet: true } })
  if (!entry) return
  const t = entry.transactionId ? await tx.transaction.findFirst({ where: { id: entry.transactionId, userId } }) : null
  let transactionId: string | null = entry.transactionId
  if (t && m.share > 0) {
    await tx.transaction.update({
      where: { id: t.id }, data: { type: 'EXPENSE', amount: m.share, convertedAmount: m.share, date: noon(m.date), note: m.description },
    })
    await move(tx, t.walletId, -m.share - balanceEffect(t.type, t.amount))
  } else if (t) {
    await tx.transaction.delete({ where: { id: t.id } })
    await move(tx, t.walletId, -balanceEffect(t.type, t.amount))
    transactionId = null
  } else if (!entry.transactionId && m.share > 0) {
    transactionId = (await createShare(tx, userId, entry.wallet, m)).id
    await move(tx, entry.walletId, -m.share)
  }
  const advance = advanceOf(m.share, m.paid)
  await move(tx, entry.walletId, advance - entry.advance)
  await tx.splitEntry.update({ where: { id: entry.id }, data: { advance, transactionId } })
}

/** Takes back everything a Split expense did to the user's wallet. Safe to repeat. */
export async function unlink(tx: any, userId: string, sourceId: string) {
  const entry = await tx.splitEntry.findUnique({ where: { userId_sourceId: { userId, sourceId } } })
  if (!entry) return
  const { count } = await tx.splitEntry.deleteMany({ where: { id: entry.id } })
  if (!count) return
  await move(tx, entry.walletId, -entry.advance)
  const t = entry.transactionId ? await tx.transaction.findFirst({ where: { id: entry.transactionId, userId } }) : null
  if (!t) return
  await tx.transaction.delete({ where: { id: t.id } })
  await move(tx, t.walletId, -balanceEffect(t.type, t.amount))
}
