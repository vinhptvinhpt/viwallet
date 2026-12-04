/** @jest-environment node */
// Deleting a debt must give back every payment, including several from the same wallet.
import { getUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { DELETE as deleteDebt } from '@/app/api/debts/[id]/route'

jest.mock('@/lib/auth', () => ({ getUser: jest.fn() }))
jest.mock('@/lib/prisma', () => ({
  prisma: {
    wallet: { findFirst: jest.fn(), findUnique: jest.fn(), update: jest.fn() },
    debt: { findFirst: jest.fn(), delete: jest.fn() },
    debtPayment: { findMany: jest.fn(), deleteMany: jest.fn() },
    $transaction: jest.fn(),
  },
}))

const db = prisma as unknown as Record<string, Record<string, jest.Mock>> & { $transaction: jest.Mock }

type BalanceUpdate = { where: { id: string }; data: { currentBalance: number | { increment: number } } }

let balances: Record<string, number>

beforeEach(() => {
  jest.resetAllMocks()
  balances = { cash: 100000, bank: 100000 }
  ;(getUser as jest.Mock).mockResolvedValue({ id: 'user-me' })
  db.wallet.findFirst.mockImplementation(async ({ where }: { where: { id: string } }) =>
    where.id in balances ? { id: where.id, userId: 'user-me', currentBalance: balances[where.id] } : null,
  )
  // Applies writes the way the database would, for both absolute values and increments.
  db.wallet.update.mockImplementation(({ where, data }: BalanceUpdate) => {
    const next = data.currentBalance
    balances[where.id] = typeof next === 'number' ? next : balances[where.id] + next.increment
    return { walletUpdate: where.id }
  })
  db.$transaction.mockResolvedValue([])
})

const run = async (direction: 'I_OWE' | 'OWED_TO_ME', payments: Array<{ walletId: string | null; amount: number }>) => {
  db.debt.findFirst.mockResolvedValue({ id: 'debt-1', userId: 'user-me', direction })
  db.debtPayment.findMany.mockResolvedValue(payments)
  const res = await deleteDebt(new Request('http://localhost/api'), { params: Promise.resolve({ id: 'debt-1' }) })
  expect(res.status).toBe(200)
}

describe('DELETE /api/debts/[id] balance reversal', () => {
  test.each([
    ['I_OWE', 100700],
    ['OWED_TO_ME', 99300],
  ] as const)('reverses both payments made from one wallet (%s)', async (direction, expected) => {
    await run(direction, [
      { walletId: 'cash', amount: 500 },
      { walletId: 'cash', amount: 200 },
    ])

    expect(balances).toEqual({ cash: expected, bank: 100000 })
  })

  test('sums each wallet separately and ignores payments without a wallet', async () => {
    await run('I_OWE', [
      { walletId: 'cash', amount: 500 },
      { walletId: 'bank', amount: 300 },
      { walletId: null, amount: 900 },
      { walletId: 'cash', amount: 200 },
    ])

    expect(balances).toEqual({ cash: 100700, bank: 100300 })
  })

  test('writes each wallet once, as an increment inside the delete transaction', async () => {
    await run('I_OWE', [
      { walletId: 'cash', amount: 500 },
      { walletId: 'cash', amount: 200 },
    ])

    expect(db.wallet.update.mock.calls).toEqual([[{ where: { id: 'cash' }, data: { currentBalance: { increment: 700 } } }]])
    expect(db.$transaction).toHaveBeenCalledTimes(1)
    expect(db.$transaction.mock.calls[0][0]).toContainEqual({ walletUpdate: 'cash' })
  })
})
