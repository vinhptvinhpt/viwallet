import {
  buildBuckets, buildReport, pickGranularity, previousRange, type ReportInput, type ReportTx,
} from '@/lib/report'

const D = (s: string) => new Date(s)
const DAY = 86_400_000

const food = { id: 'food', name: 'Food', icon: 'utensils', color: '#f00' }
const transport = { id: 'transport', name: 'Transport', icon: 'car', color: '#0f0' }
const salary = { id: 'salary', name: 'Salary', icon: 'cash', color: '#00f' }
const coffee = { id: 'coffee', name: 'Coffee', icon: 'cup', color: '#a00', parentCategory: food }
const groceries = { id: 'groceries', name: 'Groceries', icon: 'cart', color: '#b00', parentCategory: food }

let seq = 0
function tx(type: string, amount: number, date: string, category: ReportTx['category'] = { ...food, parentCategory: null }, walletId = 'w1'): ReportTx {
  return { id: `t${++seq}`, type, convertedAmount: amount, date: D(date), note: null, walletId, category }
}

function input(over: Partial<ReportInput>): ReportInput {
  return {
    from: D('2026-11-01T00:00:00Z'),
    to: D('2026-11-30T23:59:59.999Z'),
    tz: 0,
    now: D('2026-12-15T00:00:00Z'),
    txs: [],
    prevTxs: [],
    wallets: [{ id: 'w1', name: 'Cash', color: '#111' }, { id: 'w2', name: 'Bank', color: '#222' }],
    balanceNow: 0,
    effects: [],
    ...over,
  }
}

describe('pickGranularity', () => {
  const from = D('2026-01-01T00:00:00Z')
  const after = (days: number) => new Date(from.getTime() + days * DAY)
  test('thresholds at 45 and 200 days', () => {
    expect(pickGranularity(from, after(0))).toBe('day')
    expect(pickGranularity(from, after(45))).toBe('day')
    expect(pickGranularity(from, new Date(after(45).getTime() + 1))).toBe('week')
    expect(pickGranularity(from, after(200))).toBe('week')
    expect(pickGranularity(from, new Date(after(200).getTime() + 1))).toBe('month')
    expect(pickGranularity(from, after(365))).toBe('month')
  })
  test('a calendar month is daily', () => {
    expect(pickGranularity(D('2026-11-01T00:00:00Z'), D('2026-11-30T23:59:59.999Z'))).toBe('day')
  })
})

describe('buildBuckets', () => {
  test('day buckets cover every day inclusive', () => {
    const b = buildBuckets(D('2026-11-01T00:00:00Z'), D('2026-11-30T23:59:59.999Z'), 0, 'day')
    expect(b).toHaveLength(30)
    expect(b[0].key).toBe('2026-11-01')
    expect(b[29].key).toBe('2026-11-30')
    expect(b[0].end.getTime() - b[0].start.getTime()).toBe(DAY)
  })

  test('day buckets follow the local calendar for UTC+7', () => {
    // Local 2026-11-26 00:00 .. 2026-12-05 23:59:59.999 in UTC+7.
    const b = buildBuckets(D('2026-11-25T17:00:00Z'), D('2026-12-05T16:59:59.999Z'), -420, 'day')
    expect(b.map(x => x.key)).toEqual([
      '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30',
      '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05',
    ])
  })

  test('week buckets start on Monday', () => {
    // Wed 4 Nov .. Sun 20 Dec.
    const b = buildBuckets(D('2026-11-04T00:00:00Z'), D('2026-12-20T23:59:59Z'), 0, 'week')
    expect(b.map(x => x.key)).toEqual([
      '2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14',
    ])
    for (const x of b) expect(x.start.getUTCDay()).toBe(1)
  })

  test('a Sunday belongs to the week starting the Monday before', () => {
    const b = buildBuckets(D('2026-11-01T00:00:00Z'), D('2026-11-01T12:00:00Z'), 0, 'week')
    expect(b.map(x => x.key)).toEqual(['2026-10-26'])
  })

  test('month buckets', () => {
    const b = buildBuckets(D('2026-01-15T00:00:00Z'), D('2026-12-01T00:00:00Z'), 0, 'month')
    expect(b).toHaveLength(12)
    expect(b[0].key).toBe('2026-01-01')
    expect(b[1].key).toBe('2026-02-01')
    expect(b[11].key).toBe('2026-12-01')
    expect(b[11].end.toISOString()).toBe('2027-01-01T00:00:00.000Z')
  })
})

describe('trend', () => {
  test('sums income, expense and net per bucket', () => {
    const r = buildReport(input({
      txs: [
        tx('INCOME', 1000, '2026-11-03T10:00:00Z', { ...salary, parentCategory: null }),
        tx('EXPENSE', 200, '2026-11-03T12:00:00Z'),
        tx('EXPENSE', 50, '2026-11-03T23:59:59Z'),
        tx('EXPENSE', 70, '2026-11-04T00:00:00Z'),
      ],
    }))
    expect(r.granularity).toBe('day')
    expect(r.trend).toHaveLength(30)
    const d3 = r.trend.find(b => b.key === '2026-11-03')!
    expect(d3).toMatchObject({ income: 1000, expense: 250, net: 750 })
    expect(r.trend.find(b => b.key === '2026-11-04')).toMatchObject({ income: 0, expense: 70, net: -70 })
    expect(r.trend.find(b => b.key === '2026-11-05')).toMatchObject({ income: 0, expense: 0, net: 0 })
    expect(r.totals).toMatchObject({ income: 1000, expense: 320, net: 680, count: 4 })
  })

  test('UTC+7: 2026-11-30T18:00Z lands on local 2026-12-01 (day, week and month)', () => {
    const t = tx('EXPENSE', 99, '2026-11-30T18:00:00Z')
    const day = buildReport(input({ from: D('2026-11-25T17:00:00Z'), to: D('2026-12-05T16:59:59.999Z'), tz: -420, txs: [t] }))
    expect(day.granularity).toBe('day')
    expect(day.trend.find(b => b.key === '2026-12-01')!.expense).toBe(99)
    expect(day.trend.find(b => b.key === '2026-11-30')!.expense).toBe(0)

    // Local Mon 30 Nov 01:00 when the instant is Sun 29 Nov 18:00 UTC.
    const t2 = tx('EXPENSE', 5, '2026-11-29T18:00:00Z')
    const week = buildReport(input({ from: D('2026-10-31T17:00:00Z'), to: D('2026-12-31T16:59:59.999Z'), tz: -420, txs: [t2] }))
    expect(week.granularity).toBe('week')
    expect(week.trend.find(b => b.key === '2026-11-30')!.expense).toBe(5)
    expect(week.trend.find(b => b.key === '2026-11-23')!.expense).toBe(0)

    const month = buildReport(input({ from: D('2025-12-31T17:00:00Z'), to: D('2026-12-31T16:59:59.999Z'), tz: -420, txs: [t] }))
    expect(month.granularity).toBe('month')
    expect(month.trend.find(b => b.key === '2026-12-01')!.expense).toBe(99)
    expect(month.trend.find(b => b.key === '2026-11-01')!.expense).toBe(0)
  })
})

describe('balance series', () => {
  test('balanceNow minus later effects, null in the future, cut at now', () => {
    const r = buildReport(input({
      from: D('2026-11-01T00:00:00Z'),
      to: D('2026-11-07T23:59:59.999Z'),
      now: D('2026-11-05T12:00:00Z'),
      balanceNow: 1000,
      effects: [
        { date: D('2026-11-02T10:00:00Z'), delta: 100 },
        { date: D('2026-11-05T08:00:00Z'), delta: -50 },
        { date: D('2026-11-05T13:00:00Z'), delta: 30 }, // after now, same bucket
        { date: D('2026-11-07T10:00:00Z'), delta: -20 }, // future-dated
      ],
    }))
    const bal = Object.fromEntries(r.trend.map(b => [b.key, b.balance]))
    expect(bal).toEqual({
      '2026-11-01': 940,
      '2026-11-02': 1040,
      '2026-11-03': 1040,
      '2026-11-04': 1040,
      '2026-11-05': 990, // balance at now: excludes the +30 and -20 dated after now
      '2026-11-06': null,
      '2026-11-07': null,
    })
  })

  test('an effect exactly on a bucket boundary belongs to the later bucket', () => {
    const r = buildReport(input({
      from: D('2026-11-01T00:00:00Z'),
      to: D('2026-11-02T23:59:59.999Z'),
      now: D('2026-12-01T00:00:00Z'),
      balanceNow: 500,
      effects: [{ date: D('2026-11-02T00:00:00Z'), delta: 200 }],
    }))
    expect(r.trend.map(b => b.balance)).toEqual([300, 500])
  })

  test('balance buckets use local time', () => {
    // UTC+7: local day 2026-12-01 ends at 2026-12-01T17:00Z.
    const r = buildReport(input({
      from: D('2026-11-30T17:00:00Z'),
      to: D('2026-12-02T16:59:59.999Z'),
      tz: -420,
      now: D('2026-12-10T00:00:00Z'),
      balanceNow: 100,
      effects: [
        { date: D('2026-12-01T16:00:00Z'), delta: 40 }, // local 23:00 on 1 Dec
        { date: D('2026-12-01T17:30:00Z'), delta: 25 }, // local 00:30 on 2 Dec (still 1 Dec in UTC)
      ],
    }))
    expect(r.trend.map(b => [b.key, b.balance])).toEqual([['2026-12-01', 75], ['2026-12-02', 100]])
  })
})

describe('categories', () => {
  test('rolls children into the parent with prevAmount', () => {
    const r = buildReport(input({
      txs: [
        tx('EXPENSE', 30, '2026-11-02T00:00:00Z', coffee),
        tx('EXPENSE', 20, '2026-11-03T00:00:00Z', coffee),
        tx('EXPENSE', 100, '2026-11-04T00:00:00Z', groceries),
        tx('EXPENSE', 10, '2026-11-05T00:00:00Z', { ...food, parentCategory: null }),
        tx('EXPENSE', 80, '2026-11-05T00:00:00Z', { ...transport, parentCategory: null }),
        tx('INCOME', 900, '2026-11-05T00:00:00Z', { ...salary, parentCategory: null }),
      ],
      prevTxs: [
        { type: 'EXPENSE', convertedAmount: 40, category: { id: 'coffee', parentCategoryId: 'food' } },
        { type: 'EXPENSE', convertedAmount: 5, category: { id: 'food', parentCategoryId: null } },
        { type: 'EXPENSE', convertedAmount: 60, category: { id: 'transport', parentCategoryId: null } },
        { type: 'EXPENSE', convertedAmount: 999, category: { id: 'gone', parentCategoryId: null } },
        { type: 'INCOME', convertedAmount: 700, category: { id: 'salary', parentCategoryId: null } },
      ],
    }))
    expect(r.expenseByCategory).toEqual([
      {
        ...food, amount: 160, prevAmount: 45,
        children: [
          { id: 'groceries', name: 'Groceries', icon: 'cart', color: '#b00', amount: 100 },
          { id: 'coffee', name: 'Coffee', icon: 'cup', color: '#a00', amount: 50 },
          { id: 'food', name: 'Food', icon: 'utensils', color: '#f00', amount: 10 },
        ],
      },
      { ...transport, amount: 80, prevAmount: 60, children: [{ ...transport, amount: 80 }] },
    ])
    expect(r.incomeByCategory).toEqual([{ ...salary, amount: 900, prevAmount: 700, children: [{ ...salary, amount: 900 }] }])
    expect(r.previous).toEqual({ income: 700, expense: 1104, net: -404 })
  })
})

describe('weekday, totals and wallets', () => {
  test('average spending per weekday occurrence', () => {
    // Mon 2 Nov .. Sun 15 Nov: every weekday occurs twice.
    const r = buildReport(input({
      from: D('2026-11-02T00:00:00Z'),
      to: D('2026-11-15T23:59:59.999Z'),
      txs: [
        tx('EXPENSE', 100, '2026-11-02T09:00:00Z'), // Mon
        tx('EXPENSE', 300, '2026-11-09T09:00:00Z'), // Mon
        tx('EXPENSE', 70, '2026-11-15T22:00:00Z'), // Sun
        tx('INCOME', 5000, '2026-11-03T09:00:00Z', { ...salary, parentCategory: null }), // ignored
      ],
    }))
    expect(r.byWeekday.map(w => w.occurrences)).toEqual([2, 2, 2, 2, 2, 2, 2])
    expect(r.byWeekday[0]).toEqual({ day: 0, total: 400, occurrences: 2, average: 200 })
    expect(r.byWeekday[1]).toEqual({ day: 1, total: 0, occurrences: 2, average: 0 })
    expect(r.byWeekday[6]).toEqual({ day: 6, total: 70, occurrences: 2, average: 35 })
    expect(r.totals.days).toBe(14)
    expect(r.totals.avgDailyExpense).toBe(Math.round(470 / 14))
  })

  test('weekday occurrences and days stop at now', () => {
    const r = buildReport(input({
      from: D('2026-11-02T00:00:00Z'),
      to: D('2026-11-15T23:59:59.999Z'),
      now: D('2026-11-04T12:00:00Z'), // Wed
    }))
    expect(r.byWeekday.map(w => w.occurrences)).toEqual([1, 1, 1, 0, 0, 0, 0])
    expect(r.totals.days).toBe(3)
  })

  test('savingsRate is null without income', () => {
    expect(buildReport(input({ txs: [tx('EXPENSE', 10, '2026-11-02T00:00:00Z')] })).totals.savingsRate).toBeNull()
    expect(buildReport(input({})).totals.savingsRate).toBeNull()
    const r = buildReport(input({
      txs: [tx('INCOME', 1000, '2026-11-02T00:00:00Z', { ...salary, parentCategory: null }), tx('EXPENSE', 250, '2026-11-02T00:00:00Z')],
    }))
    expect(r.totals.savingsRate).toBeCloseTo(0.75)
  })

  test('by wallet and top expenses', () => {
    const r = buildReport(input({
      txs: [
        tx('EXPENSE', 10, '2026-11-02T00:00:00Z', coffee, 'w1'),
        tx('EXPENSE', 500, '2026-11-03T00:00:00Z', groceries, 'w2'),
        tx('INCOME', 900, '2026-11-03T00:00:00Z', { ...salary, parentCategory: null }, 'w2'),
      ],
    }))
    expect(r.byWallet.map(w => [w.id, w.income, w.expense])).toEqual([['w2', 900, 500], ['w1', 0, 10]])
    expect(r.topExpenses.map(t => [t.amount, t.wallet, t.category.name])).toEqual([[500, 'Bank', 'Groceries'], [10, 'Cash', 'Coffee']])
    expect(r.topExpenses[0].date).toBe('2026-11-03T00:00:00.000Z')
  })
})

describe('previousRange', () => {
  test('same length, ending 1 ms before from', () => {
    const from = D('2026-11-01T00:00:00Z')
    const to = D('2026-11-30T23:59:59.999Z')
    const p = previousRange(from, to)
    expect(p.to.toISOString()).toBe('2026-10-31T23:59:59.999Z')
    expect(p.from.toISOString()).toBe('2026-10-02T00:00:00.000Z')
    expect(p.to.getTime() - p.from.getTime()).toBe(to.getTime() - from.getTime())
  })
})
