import { WITHOUT_NOT_SPENDING } from '@/lib/spending'

type Query = {
  q?: string; minAmount?: string; maxAmount?: string
  categoryIds?: string; labelIds?: string; walletId?: string; walletIds?: string; tripId?: string
  type?: string; from?: string; to?: string
}

const ids = (s: string) => s.split(',').filter(Boolean)

export function buildTransactionWhere(userId: string, q: Query): Record<string, unknown> {
  const where: Record<string, unknown> = { userId }
  if (q.q) {
    const text = { contains: q.q, mode: 'insensitive' }
    where.OR = [{ note: text }, { category: { name: text } }]
  }
  if (q.minAmount || q.maxAmount) {
    const range: Record<string, number> = {}
    if (q.minAmount) range.gte = parseInt(q.minAmount, 10)
    if (q.maxAmount) range.lte = parseInt(q.maxAmount, 10)
    where.convertedAmount = range
  }
  if (q.categoryIds) where.categoryId = { in: ids(q.categoryIds) }
  if (q.labelIds) where.labels = { some: { id: { in: ids(q.labelIds) } } }
  if (q.walletIds) where.walletId = { in: ids(q.walletIds) }
  else if (q.walletId) where.walletId = q.walletId
  if (q.tripId) where.tripId = q.tripId
  if (q.type) where.type = q.type
  // Savings are not expenses, unless the user asks for those categories by name.
  if (q.type === 'EXPENSE' && !q.categoryIds) Object.assign(where, WITHOUT_NOT_SPENDING)
  if (q.from || q.to) {
    const d: Record<string, Date> = {}
    if (q.from) d.gte = new Date(q.from)
    if (q.to) d.lte = new Date(q.to)
    where.date = d
  }
  return where
}
