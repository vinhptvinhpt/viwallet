/** @jest-environment node */
// Routes that write wallet balances must not accept ids belonging to another user.
import { getUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { POST as createTransaction } from '@/app/api/transactions/route'
import { POST as payDebt } from '@/app/api/debts/[id]/payments/route'
import { DELETE as deleteDebt } from '@/app/api/debts/[id]/route'
import { POST as contribute } from '@/app/api/goals/[id]/contribute/route'
import { POST as processRecurring } from '@/app/api/recurring/process/route'

jest.mock('@/lib/auth', () => ({ getUser: jest.fn() }))
jest.mock('@/lib/prisma', () => {
  const model = () => ({
    findFirst: jest.fn(),
    findUnique: jest.fn(),
    findMany: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    deleteMany: jest.fn(),
  })
  return {
    prisma: {
      wallet: model(),
      category: model(),
      trip: model(),
      transaction: model(),
      debt: model(),
      debtPayment: model(),
      savingsGoal: model(),
      goalContribution: model(),
      recurringRule: model(),
      $transaction: jest.fn(),
    },
  }
})

const db = prisma as unknown as Record<string, Record<string, jest.Mock>> & { $transaction: jest.Mock }

const ME = 'user-me'
const MY_WALLET = '11111111-1111-4111-8111-111111111111'
const THEIR_WALLET = '22222222-2222-4222-8222-222222222222'
const MY_TRIP = '33333333-3333-4333-8333-333333333333'
const THEIR_TRIP = '44444444-4444-4444-8444-444444444444'

type Row = Record<string, unknown>
const wallets: Row[] = [
  { id: MY_WALLET, userId: ME, currentBalance: 100000 },
  { id: THEIR_WALLET, userId: 'user-other', currentBalance: 100000 },
]
const categories: Row[] = [
  { id: 'cat-mine', userId: ME },
  { id: 'cat-global', userId: null },
  { id: 'cat-theirs', userId: 'user-other' },
]
const trips: Row[] = [
  { id: MY_TRIP, userId: ME },
  { id: THEIR_TRIP, userId: 'user-other' },
]

// Applies the `where` clause, so a lookup that forgets to scope by user finds the other user's row.
// Like Prisma, an `undefined` value means "no filter".
const matches = (row: Row, where: Row): boolean =>
  Object.entries(where).every(([key, value]) => {
    if (value === undefined) return true
    return key === 'OR' ? (value as Row[]).some((w) => matches(row, w)) : row[key] === value
  })
const lookup = (rows: Row[]) => async ({ where }: { where: Row }) => rows.find((r) => matches(r, where)) ?? null

beforeEach(() => {
  jest.resetAllMocks()
  ;(getUser as jest.Mock).mockResolvedValue({ id: ME })
  for (const [name, rows] of [['wallet', wallets], ['category', categories], ['trip', trips]] as const) {
    db[name].findFirst.mockImplementation(lookup(rows))
    db[name].findUnique.mockImplementation(lookup(rows))
  }
  db.transaction.create.mockResolvedValue({ id: 'tx-1' })
  db.$transaction.mockResolvedValue([])
})

const json = (body: unknown, headers: Record<string, string> = {}) =>
  new Request('http://localhost/api', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
const params = (id: string) => ({ params: Promise.resolve({ id }) })

describe('POST /api/transactions', () => {
  const valid = {
    walletId: MY_WALLET,
    categoryId: 'cat-mine',
    type: 'EXPENSE',
    amount: 500,
    currency: 'USD',
    convertedAmount: 500,
    date: '2026-01-01T00:00:00.000Z',
  }

  test.each([
    ['another user’s wallet', { walletId: THEIR_WALLET }, 'Wallet not found'],
    ['another user’s category', { categoryId: 'cat-theirs' }, 'Category not found'],
    ['another user’s trip', { tripId: THEIR_TRIP }, 'Trip not found'],
  ])('rejects %s without writing anything', async (_label, override, error) => {
    const res = await createTransaction(json({ ...valid, ...override }))

    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error })
    expect(db.transaction.create).not.toHaveBeenCalled()
    expect(db.wallet.update).not.toHaveBeenCalled()
  })

  test.each([
    ['own category', {}],
    ['global category', { categoryId: 'cat-global' }],
    ['own trip', { tripId: MY_TRIP }],
    ['no trip', { tripId: null }],
  ])('accepts own wallet with %s', async (_label, override) => {
    const res = await createTransaction(json({ ...valid, ...override }))

    expect(res.status).toBe(201)
    expect(db.wallet.update).toHaveBeenCalledWith({
      where: { id: MY_WALLET },
      data: { currentBalance: { increment: -500 } },
    })
  })
})

describe('POST /api/debts/[id]/payments', () => {
  beforeEach(() => {
    db.debt.findFirst.mockResolvedValue({ id: 'debt-1', userId: ME, direction: 'I_OWE', remainingAmount: 1000 })
  })

  test('rejects another user’s wallet without recording the payment', async () => {
    const res = await payDebt(json({ amount: 500, walletId: THEIR_WALLET, date: '2026-01-01' }), params('debt-1'))

    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'Wallet not found' })
    expect(db.debtPayment.create).not.toHaveBeenCalled()
    expect(db.$transaction).not.toHaveBeenCalled()
  })

  test.each([['own wallet', { walletId: MY_WALLET }], ['no wallet', {}]])('accepts %s', async (_label, extra) => {
    const res = await payDebt(json({ amount: 500, date: '2026-01-01', ...extra }), params('debt-1'))

    expect(res.status).toBe(200)
    expect(db.debtPayment.create).toHaveBeenCalled()
  })
})

describe('DELETE /api/debts/[id]', () => {
  test('reverses only the owner’s wallets for payments already stored', async () => {
    db.debt.findFirst.mockResolvedValue({ id: 'debt-1', userId: ME, direction: 'I_OWE' })
    db.debtPayment.findMany.mockResolvedValue([
      { walletId: THEIR_WALLET, amount: 500 },
      { walletId: MY_WALLET, amount: 200 },
    ])

    const res = await deleteDebt(new Request('http://localhost/api'), params('debt-1'))

    expect(res.status).toBe(200)
    expect(db.wallet.update).toHaveBeenCalledTimes(1)
    expect(db.wallet.update).toHaveBeenCalledWith({
      where: { id: MY_WALLET },
      data: { currentBalance: { increment: 200 } },
    })
  })
})

describe('POST /api/goals/[id]/contribute', () => {
  beforeEach(() => {
    db.savingsGoal.findFirst.mockResolvedValue({ id: 'goal-1', userId: ME, currentAmount: 0, targetAmount: 1000 })
  })

  test('rejects another user’s wallet without recording the contribution', async () => {
    const res = await contribute(json({ amount: 500, walletId: THEIR_WALLET, date: '2026-01-01' }), params('goal-1'))

    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'Wallet not found' })
    expect(db.goalContribution.create).not.toHaveBeenCalled()
    expect(db.$transaction).not.toHaveBeenCalled()
  })

  test.each([['own wallet', { walletId: MY_WALLET }], ['no wallet', {}]])('accepts %s', async (_label, extra) => {
    const res = await contribute(json({ amount: 500, date: '2026-01-01', ...extra }), params('goal-1'))

    expect(res.status).toBe(200)
    expect(db.goalContribution.create).toHaveBeenCalled()
  })
})

describe('POST /api/recurring/process', () => {
  const run = async (template: Row) => {
    process.env.CRON_SECRET = 'test-cron-secret'
    db.recurringRule.findMany.mockResolvedValue([
      {
        id: 'rule-1',
        userId: ME,
        frequency: 'MONTHLY',
        nextDueDate: new Date('2026-01-01'),
        template: { walletId: MY_WALLET, categoryId: 'cat-global', amount: 500, currency: 'USD', ...template },
      },
    ])
    const res = await processRecurring(json({}, { 'x-cron-secret': 'test-cron-secret' }))
    return res.json()
  }

  test.each([
    ['wallet', { walletId: THEIR_WALLET }],
    ['category', { categoryId: 'cat-theirs' }],
    ['missing wallet', { walletId: undefined }],
  ])('skips a rule whose template has a %s the owner cannot use', async (_label, template) => {
    expect(await run(template)).toEqual({ created: 0 })
    expect(db.transaction.create).not.toHaveBeenCalled()
    expect(db.wallet.update).not.toHaveBeenCalled()
  })

  test('processes a rule using the owner’s wallet', async () => {
    expect(await run({})).toEqual({ created: 1 })
    expect(db.wallet.update).toHaveBeenCalledWith({
      where: { id: MY_WALLET },
      data: { currentBalance: { increment: -500 } },
    })
  })
})
