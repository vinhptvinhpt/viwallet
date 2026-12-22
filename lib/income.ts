import { addMonth } from '@/lib/months'

export interface IncomeRow { month: string; source: string; amount: number }

/** Every month from the first record to the last, at most `max`; a month without records is 0, not missing. */
export function buildIncome(rows: IncomeRow[], max = 24) {
  const sorted = [...rows].sort((a, b) => a.month.localeCompare(b.month))
  if (!sorted.length) return { sources: [], months: [], average: 0 }
  const last = sorted[sorted.length - 1].month
  const floor = addMonth(last, -(max - 1))
  // First-seen order over the whole history, so a source keeps its colour as months are added.
  const sources = [...new Set(sorted.map(r => r.source))]
  const months: { month: string; total: number; values: Record<string, number> }[] = []
  for (let m = sorted[0].month > floor ? sorted[0].month : floor; m <= last; m = addMonth(m, 1)) {
    const values: Record<string, number> = {}
    for (const r of sorted) if (r.month === m) values[r.source] = (values[r.source] ?? 0) + r.amount
    months.push({ month: m, values, total: Object.values(values).reduce((s, v) => s + v, 0) })
  }
  const filled = months.filter(m => m.total > 0)
  return {
    sources: sources.map(name => ({ name, total: months.reduce((s, m) => s + (m.values[name] ?? 0), 0) })),
    months,
    average: filled.length ? filled.reduce((s, m) => s + m.total, 0) / filled.length : 0,
  }
}
export type Income = ReturnType<typeof buildIncome>
