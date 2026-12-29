/** @jest-environment node */
jest.mock('@/lib/auth', () => ({ getUser: jest.fn(async () => ({ id: 'me' })) }))
jest.mock('@/lib/prisma', () => ({ prisma: { transaction: { groupBy: jest.fn(), aggregate: jest.fn(), findMany: jest.fn() } } }))
import { prisma } from '@/lib/prisma'
import { countsAsSpending } from '@/lib/spending'
import { GET as stats } from '@/app/api/transactions/stats/route'
import { GET as review } from '@/app/api/reports/review/route'

const db = prisma as any
beforeEach(() => {
  jest.clearAllMocks()
  db.transaction.groupBy.mockResolvedValue([
    { type: 'EXPENSE', _count: { _all: 5 }, _sum: { convertedAmount: 900 } },
    { type: 'INCOME', _count: { _all: 1 }, _sum: { convertedAmount: 2000 } },
  ])
  db.transaction.aggregate.mockResolvedValue({ _sum: { convertedAmount: 600 } })
  db.transaction.findMany.mockResolvedValue([])
})

test('the total leaves savings out while the list still counts them', async () => {
  expect(await (await stats(new Request('http://x/api'))).json()).toEqual({ count: 6, income: 2000, expense: 300 })
  expect(db.transaction.aggregate.mock.calls[0][0].where.AND[0]).toEqual({ userId: 'me' })
})

test('a category picked by name is added up in full', async () => {
  expect(await (await stats(new Request('http://x/api?categoryIds=savings'))).json()).toMatchObject({ expense: 900 })
  expect(db.transaction.aggregate).not.toHaveBeenCalled()
})

test('the month review never reads savings as spending', async () => {
  await review(new Request('http://x/api?month=2026-04&tz=-420'))
  expect(db.transaction.findMany.mock.calls[0][0].where).toMatchObject({ userId: 'me', NOT: { type: 'EXPENSE', category: { notSpending: true } } })
})

test('only flagged expenses are left out', () => {
  expect([
    countsAsSpending({ type: 'EXPENSE', category: { notSpending: false } }),
    countsAsSpending({ type: 'EXPENSE', category: { notSpending: true } }),
    countsAsSpending({ type: 'INCOME' }),
  ]).toEqual([true, false, false])
})
