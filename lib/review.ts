import { addMonth, daysIn } from '@/lib/months'

export interface ReviewTx {
  id: string
  type: string
  amount: number
  date: Date
  note: string | null
  category: { id: string; name: string }
}

const PAST = 3

/**
 * One month against the user's own usual: the average of the three months before it.
 * A month still running is compared with the same days of those months, so day 5 never looks cheap.
 * `tz` is Date#getTimezoneOffset (minutes).
 */
export function buildReview({ month, tz, now, txs }: { month: string; tz: number; now: Date; txs: ReviewTx[] }) {
  const local = (d: Date) => new Date(d.getTime() - tz * 60_000).toISOString()
  const today = local(now)
  const partial = today.slice(0, 7) === month
  const day = partial ? Number(today.slice(8, 10)) : daysIn(month)
  const past = Array.from({ length: PAST }, (_, i) => addMonth(month, -(i + 1)))

  const rows = txs.map(t => ({ ...t, at: local(t.date) })).filter(t => !partial || Number(t.at.slice(8, 10)) <= day)
  const mine = rows.filter(t => t.at.slice(0, 7) === month)
  const before = rows.filter(t => past.includes(t.at.slice(0, 7)))
  // Months from before the user started must not drag the usual down.
  const seen = past.filter(m => txs.some(t => local(t.date).slice(0, 7) === m)).length
  const sum = (list: typeof rows, type: string) => list.reduce((s, t) => (t.type === type ? s + t.amount : s), 0)

  const cats = new Map<string, { id: string; name: string; amount: number; usual: number }>()
  for (const [list, field] of [[mine, 'amount'], [before, 'usual']] as const) {
    for (const t of list) {
      if (t.type !== 'EXPENSE') continue
      const c = cats.get(t.category.id) ?? { id: t.category.id, name: t.category.name, amount: 0, usual: 0 }
      c[field] += field === 'usual' ? t.amount / seen : t.amount
      cats.set(t.category.id, c)
    }
  }
  const expense = sum(mine, 'EXPENSE')
  const usualExpense = seen ? sum(before, 'EXPENSE') / seen : null
  const worthSaying = Math.max(expense, usualExpense ?? 0) * 0.03
  const spentDays = new Set(mine.filter(t => t.type === 'EXPENSE').map(t => t.at.slice(0, 10))).size

  return {
    month, partial, day, expense, usualExpense,
    income: sum(mine, 'INCOME'),
    usualIncome: seen ? sum(before, 'INCOME') / seen : null,
    changes: seen
      ? [...cats.values()].map(c => ({ ...c, diff: c.amount - c.usual })).filter(c => Math.abs(c.diff) > worthSaying)
          .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff)).slice(0, 5)
      : [],
    biggest: mine.filter(t => t.type === 'EXPENSE').sort((a, b) => b.amount - a.amount).slice(0, 3)
      .map(t => ({ id: t.id, name: t.note || t.category.name, amount: t.amount, day: t.at.slice(0, 10) })),
    quietDays: day - spentDays,
    count: mine.length,
  }
}
export type Review = ReturnType<typeof buildReview>
