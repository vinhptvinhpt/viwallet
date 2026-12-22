/** @jest-environment node */
// The widget endpoint is reachable without a session: check the token, the day, retries and undo.
import { prisma } from '@/lib/prisma'
import { hashToken, newToken } from '@/lib/device-token'
import { DELETE, GET, POST } from '@/app/api/widget/route'

jest.mock('@/lib/prisma', () => {
  const p: Record<string, unknown> = {
    deviceToken: { findUnique: jest.fn(), updateMany: jest.fn() },
    wallet: { findMany: jest.fn(), update: jest.fn() },
    category: { findMany: jest.fn() },
    quickFavorite: { findMany: jest.fn() },
    termDeposit: { findFirst: jest.fn() },
    transaction: { findMany: jest.fn(), findUnique: jest.fn(), findFirst: jest.fn(), create: jest.fn(), deleteMany: jest.fn(), groupBy: jest.fn(), aggregate: jest.fn() },
  }
  p.$transaction = jest.fn((x: unknown) => (typeof x === 'function' ? x(p) : Promise.all(x as unknown[])))
  return { prisma: p }
})
const db = prisma as unknown as Record<string, Record<string, jest.Mock>>
const token = newToken()
const id = '11111111-1111-4111-8111-111111111111'
const W = '22222222-2222-4222-8222-222222222222'

beforeEach(() => {
  jest.clearAllMocks()
  // 23:30 on 9 Jan UTC is already 10 Jan in Vietnam.
  jest.useFakeTimers({ now: new Date('2026-01-09T23:30:00Z'), doNotFake: ['nextTick', 'setImmediate'] })
  db.deviceToken.findUnique.mockImplementation(async ({ where }) => (where.tokenHash === hashToken(token) ? { id: 't', userId: 'me', lastUsedAt: null } : null))
  db.wallet.findMany.mockResolvedValue([{ id: W, name: 'Cash', type: 'CASH', purpose: 'SPENDING', currency: 'VND' }])
  db.category.findMany.mockResolvedValue([{ id: 'food', name: 'Food & Drinks', type: 'EXPENSE', userId: null }])
  db.quickFavorite.findMany.mockResolvedValue([])
  db.transaction.findMany.mockResolvedValue([])
  db.transaction.groupBy.mockResolvedValue([])
  db.transaction.findUnique.mockResolvedValue(null)
  db.transaction.aggregate.mockResolvedValue({ _sum: { convertedAmount: null } })
  db.termDeposit.findFirst.mockResolvedValue(null)
})
afterEach(() => jest.useRealTimers())

const req = (method: string, body?: unknown, auth = `Bearer ${token}`, query = '') =>
  new Request(`http://x/api/widget${query}`, { method, headers: { authorization: auth }, body: body ? JSON.stringify(body) : undefined })

test('no, wrong or malformed token: nothing is read or written', async () => {
  for (const auth of ['', `Bearer ${newToken()}`, `Bearer ${token}x`]) {
    expect((await GET(req('GET', undefined, auth))).status).toBe(401)
    expect((await POST(req('POST', { id, text: '35k cafe' }, auth))).status).toBe(401)
    expect((await DELETE(req('DELETE', undefined, auth, `?id=${id}`))).status).toBe(401)
  }
  expect(db.transaction.create).not.toHaveBeenCalled()
  expect(db.transaction.aggregate).not.toHaveBeenCalled()
})

test('typed text is saved for the user and taken from the wallet', async () => {
  const res = await POST(req('POST', { id, tz: 420, text: '35k cafe' }))
  expect(res.status).toBe(201)
  expect(db.transaction.create.mock.calls[0][0].data).toMatchObject({ id, userId: 'me', walletId: W, categoryId: 'food', amount: 3500000, note: 'cafe', date: new Date() })
  expect(db.wallet.update.mock.calls[0][0].data).toEqual({ currentBalance: { increment: -3500000 } })
})

test('"hôm qua" is the day before the phone\'s day, not the server\'s', async () => {
  await POST(req('POST', { id, tz: 420, text: '35k cafe hôm qua' }))
  expect(db.transaction.create.mock.calls[0][0].data.date.toISOString()).toBe('2026-01-09T05:00:00.000Z')
})

test('a retry with the same id does not save again; someone else\'s id is refused', async () => {
  db.transaction.findUnique.mockResolvedValueOnce({ userId: 'me' })
  expect((await POST(req('POST', { id, text: '35k cafe' }))).status).toBe(200)
  db.transaction.findUnique.mockResolvedValueOnce({ userId: 'other' })
  expect((await POST(req('POST', { id, text: '35k cafe' }))).status).toBe(400)
  expect((await POST(req('POST', { id, text: 'cafe' }))).status).toBe(400)
  expect((await POST(req('POST', { id, favorite: 'gone' }))).status).toBe(409)
  expect(db.transaction.create).not.toHaveBeenCalled()
})

test('undo gives the money back once, and only looks at recent rows of the user', async () => {
  db.transaction.findFirst.mockResolvedValue({ id, walletId: W, type: 'EXPENSE', amount: 3500000 })
  db.transaction.deleteMany.mockResolvedValueOnce({ count: 1 }).mockResolvedValueOnce({ count: 0 })
  expect((await DELETE(req('DELETE', undefined, undefined, `?id=${id}`))).status).toBe(204)
  expect((await DELETE(req('DELETE', undefined, undefined, `?id=${id}`))).status).toBe(404)
  expect(db.wallet.update).toHaveBeenCalledTimes(1)
  expect(db.wallet.update.mock.calls[0][0].data).toEqual({ currentBalance: { increment: 3500000 } })
  expect(db.transaction.findFirst.mock.calls[0][0].where).toMatchObject({ userId: 'me', createdAt: { gte: new Date('2026-01-09T23:20:00Z') } })
})

test('totals start at the phone\'s midnight', async () => {
  const res = await GET(req('GET', undefined, undefined, '?tz=420'))
  expect(await res.json()).toEqual({ today: 0, month: 0, favorites: [], deposit: null })
  expect(db.transaction.aggregate.mock.calls[0][0].where.date.gte.toISOString()).toBe('2026-01-09T17:00:00.000Z')
  expect(db.transaction.aggregate.mock.calls[1][0].where.date.gte.toISOString()).toBe('2025-12-31T17:00:00.000Z')
})
