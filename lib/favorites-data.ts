import { prisma } from '@/lib/prisma'
import { rankFavorites, type FavoriteFields } from '@/lib/favorites'

const DAYS = 90
const clean = <T extends { type: string; note: string | null }>(r: T) =>
  ({ ...r, type: r.type as FavoriteFields['type'], note: r.note ?? '' })

export async function loadFavorites(userId: string, limit?: number) {
  const [history, prefs, categories, wallets] = await Promise.all([
    prisma.transaction.findMany({
      where: { userId, type: { in: ['EXPENSE', 'INCOME'] }, date: { gte: new Date(Date.now() - DAYS * 86_400_000) } },
      select: { type: true, amount: true, categoryId: true, walletId: true, note: true, date: true },
    }),
    prisma.quickFavorite.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } }),
    prisma.category.findMany({ where: { OR: [{ userId }, { userId: null }] }, select: { id: true, name: true } }),
    prisma.wallet.findMany({ where: { userId, archived: false }, select: { id: true, currency: true } }),
  ])
  return rankFavorites(
    history.map(clean), prefs.map(clean),
    { categories: new Map(categories.map(c => [c.id, c.name])), wallets: new Map(wallets.map(w => [w.id, w.currency])) },
    limit,
  )
}
