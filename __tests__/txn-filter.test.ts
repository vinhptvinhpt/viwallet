import { buildTransactionWhere } from '@/lib/txn-filter'

test('builds amount range and category-in filter', () => {
  const w = buildTransactionWhere('u1', { minAmount: '1000', maxAmount: '5000', categoryIds: 'a,b' })
  expect(w.userId).toBe('u1')
  expect(w.convertedAmount).toEqual({ gte: 1000, lte: 5000 })
  expect(w.categoryId).toEqual({ in: ['a', 'b'] })
})

test('text query searches note and category name case-insensitively', () => {
  const w = buildTransactionWhere('u1', { q: 'coffee' })
  const text = { contains: 'coffee', mode: 'insensitive' }
  expect(w.OR).toEqual([{ note: text }, { category: { name: text } }])
})

test('label filter matches transactions having any of the labels', () => {
  const w = buildTransactionWhere('u1', { labelIds: 'l1,l2' })
  expect(w.labels).toEqual({ some: { id: { in: ['l1', 'l2'] } } })
})

test('walletIds filters by several wallets and wins over walletId', () => {
  expect(buildTransactionWhere('u1', { walletIds: 'w1,w2', walletId: 'w3' }).walletId).toEqual({ in: ['w1', 'w2'] })
  expect(buildTransactionWhere('u1', { walletId: 'w3' }).walletId).toBe('w3')
})

test('empty query yields only the user scope', () => {
  const w = buildTransactionWhere('u1', {})
  expect(w).toEqual({ userId: 'u1' })
})

test('Expense leaves out categories that are not spending, unless they are picked by name', () => {
  const not = { type: 'EXPENSE', category: { notSpending: true } }
  expect(buildTransactionWhere('u1', { type: 'EXPENSE' }).NOT).toEqual(not)
  expect(buildTransactionWhere('u1', { type: 'EXPENSE', categoryIds: 'savings' }).NOT).toBeUndefined()
  expect(buildTransactionWhere('u1', { type: 'INCOME' }).NOT).toBeUndefined()
})
