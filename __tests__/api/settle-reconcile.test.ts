/** @jest-environment node */
// Settling a deposit and reconciling wallets move real balances: check every write.
import { getUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { POST as settle } from '@/app/api/deposits/[id]/settle/route'
import { POST as reconcile } from '@/app/api/wallets/reconcile/route'
import { defaultReconcileMode, pickCategory, reconcileEntry, settlePlan } from '@/lib/settle'

jest.mock('@/lib/auth', () => ({ getUser: jest.fn() }))
jest.mock('@/lib/prisma', () => {
  const p: Record<string, unknown> = {
    termDeposit: { findFirst: jest.fn(), updateMany: jest.fn(), findUniqueOrThrow: jest.fn() },
    wallet: { findFirst: jest.fn(), findMany: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
    category: { findMany: jest.fn() },
    transaction: { create: jest.fn() },
    transfer: { create: jest.fn() },
  }
  p.$transaction = jest.fn((fn: (tx: unknown) => unknown) => fn(p))
  return { prisma: p }
})

const db = prisma as unknown as Record<string, Record<string, jest.Mock>> & { $transaction: jest.Mock }
const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const wallets = [
  { id: A, name: 'Bank A', currency: 'VND', currentBalance: 5000, purpose: 'SAVINGS' },
  { id: B, name: 'Bank B', currency: 'VND', currentBalance: 700, purpose: 'SPENDING' },
]
const deposit = { id: 'd1', userId: 'me', walletId: A, bank: 'Bank A', name: 'Test', principal: 1000, currency: 'VND', status: 'ACTIVE' }
const categories = [
  { id: 'food', name: 'Food', type: 'EXPENSE', userId: null },
  { id: 'other', name: 'Other Expense', type: 'EXPENSE', userId: null },
  { id: 'inc', name: 'Income', type: 'INCOME', userId: null },
  { id: 'lai', name: 'Lãi tiết kiệm', type: 'INCOME', userId: 'me' },
]

beforeEach(() => {
  jest.clearAllMocks()
  ;(getUser as jest.Mock).mockResolvedValue({ id: 'me' })
  db.termDeposit.findFirst.mockResolvedValue(deposit)
  db.termDeposit.updateMany.mockResolvedValue({ count: 1 })
  db.termDeposit.findUniqueOrThrow.mockResolvedValue({ ...deposit, status: 'CLOSED', wallet: { name: 'Bank A' } })
  db.wallet.findFirst.mockImplementation(async ({ where }) => wallets.find(w => w.id === where.id) ?? null)
  db.wallet.findMany.mockImplementation(async ({ where }) => wallets.filter(w => where.id.in.includes(w.id)))
  db.wallet.updateMany.mockResolvedValue({ count: 1 })
  db.category.findMany.mockImplementation(async ({ where }) => categories.filter(c => !where.type || c.type === where.type))
})

const post = (body: unknown) => new Request('http://x', { method: 'POST', body: JSON.stringify(body) })
const doSettle = (body: object) =>
  settle(post({ received: 1080, walletId: A, day: '2026-01-15', ...body }), { params: Promise.resolve({ id: 'd1' }) })
const doReconcile = (items: object[]) => reconcile(post({ items }))

test('settling into the same bank records only the interest really received', async () => {
  expect((await doSettle({})).status).toBe(200)
  expect(db.transaction.create.mock.calls[0][0].data).toMatchObject({ walletId: A, categoryId: 'lai', type: 'INCOME', amount: 80 })
  expect(db.wallet.update.mock.calls.map(c => c[0])).toEqual([{ where: { id: A }, data: { currentBalance: { increment: 80 } } }])
  expect(db.transfer.create).not.toHaveBeenCalled()
  expect(db.termDeposit.updateMany.mock.calls[0][0].data).toMatchObject({ status: 'CLOSED', interest: 80 })
})

test('settling into another wallet also moves the principal', async () => {
  await doSettle({ walletId: B })
  expect(db.transfer.create.mock.calls[0][0].data).toMatchObject({ fromWalletId: A, toWalletId: B, amount: 1000, toAmount: 1000 })
  expect(db.wallet.update.mock.calls.map(c => c[0])).toEqual([
    { where: { id: B }, data: { currentBalance: { increment: 80 } } },
    { where: { id: A }, data: { currentBalance: { decrement: 1000 } } },
    { where: { id: B }, data: { currentBalance: { increment: 1000 } } },
  ])
})

test('a second settle, record off, less than principal and a foreign wallet move no money', async () => {
  db.termDeposit.updateMany.mockResolvedValueOnce({ count: 0 })
  expect((await doSettle({})).status).toBe(409)
  expect((await doSettle({ record: false, walletId: B })).status).toBe(200)
  expect((await doSettle({ received: 999 })).status).toBe(400)
  expect((await doSettle({ walletId: '33333333-3333-4333-8333-333333333333' })).status).toBe(400)
  expect(db.transaction.create).not.toHaveBeenCalled()
  expect(db.transfer.create).not.toHaveBeenCalled()
  expect(db.wallet.update).not.toHaveBeenCalled()
})

test('reconcile records spending or only shifts the opening balance', async () => {
  const res = await doReconcile([
    { walletId: B, seen: 700, actual: 500, mode: 'RECORD' },
    { walletId: A, seen: 5000, actual: 5600, mode: 'ADJUST' },
  ])
  expect(await res.json()).toEqual({ changed: 2 })
  expect(db.transaction.create).toHaveBeenCalledTimes(1)
  expect(db.transaction.create.mock.calls[0][0].data).toMatchObject({ walletId: B, type: 'EXPENSE', amount: 200, categoryId: 'other' })
  expect(db.wallet.updateMany.mock.calls.map(c => c[0].data)).toEqual([
    { currentBalance: { increment: -200 } },
    { currentBalance: { increment: 600 }, initialBalance: { increment: 600 } },
  ])
})

test('reconcile refuses a balance that moved, and unknown wallets', async () => {
  expect((await doReconcile([{ walletId: B, seen: 650, actual: 500, mode: 'RECORD' }])).status).toBe(409)
  db.wallet.updateMany.mockResolvedValueOnce({ count: 0 })
  expect((await doReconcile([{ walletId: B, seen: 700, actual: 500, mode: 'RECORD' }])).status).toBe(409)
  expect((await doReconcile([{ walletId: '33333333-3333-4333-8333-333333333333', seen: 0, actual: 5, mode: 'ADJUST' }])).status).toBe(400)
  expect(db.transaction.create).not.toHaveBeenCalled()
})

test('pure rules', () => {
  expect(settlePlan(1000, 1080, null, B)).toEqual({ interest: 80, movePrincipal: false })
  expect(reconcileEntry(700, 700)).toBeNull()
  expect(reconcileEntry(-300, -100)).toEqual({ diff: 200, amount: 200, type: 'INCOME' })
  expect(defaultReconcileMode('SAVINGS')).toBe('ADJUST')
  expect(pickCategory(categories, 'INCOME', ['lai tiet kiem'])?.id).toBe('lai')
})
