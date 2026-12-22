import { buildForecast, quantile } from '@/lib/forecast'
import { buildIncome } from '@/lib/income'
import { addMonth, daysIn } from '@/lib/months'
import { buildReview, type ReviewTx } from '@/lib/review'

test('month arithmetic crosses years', () => {
  expect([addMonth('2026-01', -1), addMonth('2026-11', 3), daysIn('2028-02')]).toEqual(['2025-12', '2027-02', 29])
})

test('income: gaps are zero months, not in the average; colours follow first appearance', () => {
  const r = buildIncome([{ month: '2026-03', source: 'B', amount: 50 }, { month: '2026-01', source: 'A', amount: 100 }, { month: '2026-03', source: 'A', amount: 150 }])
  expect(r.months.map(m => m.total)).toEqual([100, 0, 200])
  expect(r.sources).toEqual([{ name: 'A', total: 250 }, { name: 'B', total: 50 }])
  expect(r.average).toBe(150)
  expect(buildIncome([])).toEqual({ sources: [], months: [], average: 0 })
})

const tx = (date: string, amount: number, cat = 'food', type = 'EXPENSE'): ReviewTx =>
  ({ id: date + amount, type, amount, date: new Date(date), note: null, category: { id: cat, name: cat } })

test('a running month is compared with the same days of earlier months', () => {
  const r = buildReview({
    month: '2026-04', tz: -420, now: new Date('2026-04-10T05:00:00Z'),
    txs: [tx('2026-04-05T05:00:00Z', 300), tx('2026-03-05T05:00:00Z', 100), tx('2026-03-25T05:00:00Z', 9000), tx('2026-02-02T05:00:00Z', 200)],
  })
  // January has no records at all: it is before the user started, so the usual is over two months.
  expect(r).toMatchObject({ partial: true, day: 10, expense: 300, usualExpense: 150, quietDays: 9 })
  expect(r.changes).toMatchObject([{ id: 'food', diff: 150 }])
})

test('months follow the local calendar', () => {
  const r = buildReview({ month: '2026-04', tz: -420, now: new Date('2026-06-01T00:00:00Z'), txs: [tx('2026-03-31T18:00:00Z', 70), tx('2026-04-30T18:00:00Z', 5)] })
  expect(r).toMatchObject({ expense: 70, partial: false, day: 30, usualExpense: null, changes: [] })
  expect(r.biggest[0].day).toBe('2026-04-01')
})

const day = (d: string, total: number) => ({ date: new Date(`${d}T12:00:00Z`), total })
const deposit = (maturity: string, over = {}) => ({ name: 'D', bank: 'X', principal: 1200, rate: 10, termMonths: 12, interest: null, maturityDate: new Date(`${maturity}T12:00:00Z`), ...over })

test('forecast: the median month, one odd month ignored, interest only when a deposit matures', () => {
  const days = [day('2026-01-31', 1000), day('2026-02-28', 1010), day('2026-03-31', 1020), day('2026-04-30', 5000), day('2026-05-10', 4990), day('2026-05-31', 5010), day('2026-06-30', 5020)]
  const r = buildForecast({ days, today: '2026-06-30', horizon: 3, deposits: [deposit('2026-08-15'), deposit('2026-03-01'), deposit('2028-01-01')] })
  expect(r.typical).toBe(10)
  // June has ended: nothing more this month but the overdue deposit's interest (120).
  expect(r.points.map(p => p.mid)).toEqual([5140, 5150, 5280, 5290])
  expect(r.points[0]).toMatchObject({ low: 5140, high: 5140 })
  expect(r.maturing.map(m => [m.month, m.total, m.items[0].overdue])).toEqual([['2026-06', 1320, true], ['2026-08', 1320, false]])
})

test('forecast: no guess from too little history, or across a gap', () => {
  const days = [day('2026-01-31', 1), day('2026-02-28', 2), day('2026-04-30', 900), day('2026-05-31', 901)]
  expect(buildForecast({ days, deposits: [], today: '2026-06-05' })).toMatchObject({ typical: null, points: [] })
  expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5)
})
