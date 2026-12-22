// Runs the real Split actions on a small in-memory database, to check the wallet's balance.
import { createExpense, deleteExpense, updateExpense } from '@/lib/split/expense-actions'
import { recordSettlement } from '@/lib/split/settle-actions'

type Row = Record<string, any>
function fakeDb() {
  let n = 0
  const t: Record<string, Row[]> = {
    wallet: [{ id: 'w', userId: 'me', name: 'Cash', currency: 'VND', archived: false, currentBalance: 1000 },
      { id: 'usd', userId: 'me', name: 'Usd', currency: 'USD', archived: false, currentBalance: 0 },
      { id: 'theirs', userId: 'you', name: 'X', currency: 'VND', archived: false, currentBalance: 0 }],
    splitGroup: [{ id: 'g', currency: 'VND' }],
    groupMember: [{ id: 'm1', groupId: 'g', userId: 'me' }, { id: 'm2', groupId: 'g', userId: 'you' }],
    category: [{ id: 'other', name: 'Aaa', type: 'EXPENSE', userId: null }, { id: 'food', name: 'Food & Drinks', type: 'EXPENSE', userId: null }],
    transaction: [], splitEntry: [], groupExpense: [], expenseShare: [], settlement: [], activityLog: [],
  }
  const hit = (r: Row, w: Row = {}): boolean => Object.entries(w).every(([k, v]) =>
    k === 'OR' ? v.some((x: Row) => hit(r, x)) : v && typeof v === 'object' && k.includes('_') ? hit(r, v) : r[k] === v)
  const model = (name: string) => {
    const rows = t[name]
    const find = async ({ where, include }: Row) => {
      const r = rows.find(x => hit(x, where))
      if (!r) return null
      return { ...r, ...(include?.shares && { shares: t.expenseShare.filter(s => s.expenseId === r.id) }), ...(include?.wallet && { wallet: { ...t.wallet.find(w => w.id === r.walletId) } }) }
    }
    const remove = async ({ where }: Row) => {
      const gone = rows.filter(x => hit(x, where))
      gone.forEach(g => rows.splice(rows.indexOf(g), 1))
      return { count: gone.length }
    }
    return {
      findFirst: find, findUnique: find, findMany: async ({ where }: Row) => rows.filter(x => hit(x, where)), groupBy: async () => [],
      create: async ({ data }: Row) => { const r = { id: `${name}${++n}`, ...data }; rows.push(r); return r },
      createMany: async ({ data }: Row) => { data.forEach((d: Row) => rows.push({ id: `${name}${++n}`, ...d })) },
      update: async ({ where, data }: Row) => {
        const r = rows.find(x => hit(x, where))!
        for (const [k, v] of Object.entries<any>(data)) r[k] = v && typeof v === 'object' && 'increment' in v ? r[k] + v.increment : v
        return r
      },
      delete: remove, deleteMany: remove,
    }
  }
  const db: Row = Object.fromEntries(Object.keys(t).map(k => [k, model(k)]))
  db.$transaction = async (f: any) => {
    const before = JSON.stringify(t)
    try { return await f(db) } catch (e) {
      for (const [k, v] of Object.entries<any>(JSON.parse(before))) t[k].splice(0, t[k].length, ...v)
      throw e
    }
  }
  return { db, t, balance: () => t.wallet[0].currentBalance }
}
const lunch = { groupId: 'g', description: 'bún chả', amount: 400, splitMode: 'EQUAL' as const, expenseDate: '2026-01-10', memberIds: ['m1', 'm2'], walletId: 'w' }

test('I pay for everyone: the wallet drops by all of it, only my share is spending', async () => {
  const { db, t, balance } = fakeDb()
  const r: any = await createExpense('me', { ...lunch, paidByMemberId: 'm1' }, db)
  expect(r.recorded).toEqual({ share: 200, paid: 400, category: 'Food & Drinks', wallet: 'Cash' })
  expect(balance()).toBe(600)
  expect(t.transaction).toMatchObject([{ type: 'EXPENSE', amount: 200, categoryId: 'food', note: 'bún chả', date: new Date('2026-01-10T12:00:00Z') }])
  await recordSettlement('me', { groupId: 'g', payerMemberId: 'm2', payeeMemberId: 'm1', amount: 200, settlementDate: '2026-01-11', walletId: 'w' }, db)
  expect(balance()).toBe(800)
  expect(t.transaction).toHaveLength(1)
})

test('someone else pays: my share is spending now, the money leaves when I settle', async () => {
  const { db, t, balance } = fakeDb()
  await createExpense('me', { ...lunch, paidByMemberId: 'm2' }, db)
  expect(balance()).toBe(1000)
  expect(t.transaction[0].amount).toBe(200)
  await recordSettlement('me', { groupId: 'g', payerMemberId: 'm1', payeeMemberId: 'm2', amount: 200, settlementDate: '2026-01-11', walletId: 'w' }, db)
  expect(balance()).toBe(800)
})

test('editing and deleting keep the wallet exact', async () => {
  const { db, t, balance } = fakeDb()
  const r: any = await createExpense('me', { ...lunch, paidByMemberId: 'm1' }, db)
  await updateExpense('me', { expenseId: r.expense.id, amount: 600 }, db)
  expect([balance(), t.transaction[0].amount]).toEqual([400, 300])
  await updateExpense('me', { expenseId: r.expense.id, memberIds: ['m2'] }, db)
  expect([balance(), t.transaction.length]).toEqual([400, 0])
  await updateExpense('me', { expenseId: r.expense.id, memberIds: ['m1', 'm2'], paidByMemberId: 'm2' }, db)
  expect([balance(), t.transaction[0].amount]).toEqual([1000, 300])
  await deleteExpense('me', r.expense.id, db)
  expect([balance(), t.transaction.length, t.splitEntry.length]).toEqual([1000, 0, 0])
})

test('a share deleted by hand is not given back twice', async () => {
  const { db, t, balance } = fakeDb()
  const r: any = await createExpense('me', { ...lunch, paidByMemberId: 'm1' }, db)
  t.transaction.length = 0
  t.wallet[0].currentBalance += 200 // what deleting it in Transactions does
  await deleteExpense('me', r.expense.id, db)
  expect(balance()).toBe(1000)
})

test('another member editing the expense never moves my wallet', async () => {
  const { db, balance } = fakeDb()
  const r: any = await createExpense('me', { ...lunch, paidByMemberId: 'm1' }, db)
  await updateExpense('you', { expenseId: r.expense.id, amount: 1000 }, db)
  expect(balance()).toBe(600)
})

test('without a wallet nothing is linked; a foreign wallet or currency saves nothing at all', async () => {
  const { db, t, balance } = fakeDb()
  await createExpense('me', { ...lunch, paidByMemberId: 'm1', walletId: undefined }, db)
  expect([balance(), t.transaction.length, t.groupExpense.length]).toEqual([1000, 0, 1])
  for (const walletId of ['usd', 'theirs']) {
    expect((await createExpense('me', { ...lunch, paidByMemberId: 'm1', walletId }, db)).success).toBe(false)
  }
  expect(t.groupExpense).toHaveLength(1)
})
