/** @jest-environment node */
import { getUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { PUT } from '@/app/api/income/route'

jest.mock('@/lib/auth', () => ({ getUser: jest.fn() }))
jest.mock('@/lib/prisma', () => ({ prisma: { incomeRecord: { deleteMany: jest.fn(), createMany: jest.fn(), findMany: jest.fn().mockResolvedValue([]) }, $transaction: jest.fn() } }))
const db = prisma as unknown as { incomeRecord: Record<string, jest.Mock>; $transaction: jest.Mock }
const put = (body: unknown) => PUT(new Request('http://x', { method: 'PUT', body: JSON.stringify(body) }))
beforeEach(() => { jest.clearAllMocks(); (getUser as jest.Mock).mockResolvedValue({ id: 'me' }) })

test('replaces only that month of that user, and drops zeros', async () => {
  expect((await put({ month: '2026-01', items: [{ source: ' Job ', amount: 500 }, { source: 'Other', amount: 0 }] })).status).toBe(200)
  expect(db.incomeRecord.deleteMany).toHaveBeenCalledWith({ where: { userId: 'me', month: '2026-01' } })
  expect(db.incomeRecord.createMany).toHaveBeenCalledWith({ data: [{ source: 'Job', amount: 500, month: '2026-01', userId: 'me' }] })
})

test('refuses bad months, repeated sources and strangers', async () => {
  expect((await put({ month: '2026-13', items: [] })).status).toBe(400)
  expect((await put({ month: '2026-01', items: [{ source: 'A', amount: 1 }, { source: 'a', amount: 2 }] })).status).toBe(400)
  ;(getUser as jest.Mock).mockResolvedValue(null)
  expect((await put({ month: '2026-01', items: [] })).status).toBe(401)
  expect(db.$transaction).not.toHaveBeenCalled()
})
