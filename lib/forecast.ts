import { interestOf } from '@/lib/deposits'
import { addMonth, daysIn } from '@/lib/months'

// Projects net worth from its own history. Recorded transactions are not used:
// money that was never written down would make them far too optimistic or gloomy.

export interface ForecastDeposit {
  name: string; bank: string; principal: number; rate: number; termMonths: number; interest: number | null; maturityDate: Date
}

export const MIN_CHANGES = 3

/** Linear-interpolated quantile of a sorted list. */
export function quantile(sorted: number[], q: number) {
  const i = (sorted.length - 1) * q
  const lo = Math.floor(i)
  return sorted[lo] + (sorted[Math.min(lo + 1, sorted.length - 1)] - sorted[lo]) * (i - lo)
}

/** `days`: total balance per recorded day, oldest first (12:00 UTC of the day). `today`: yyyy-MM-dd. */
export function buildForecast({ days, deposits, today, horizon = 12 }: {
  days: { date: Date; total: number }[]; deposits: ForecastDeposit[]; today: string; horizon?: number
}) {
  const now = today.slice(0, 7)
  const ends = new Map<string, number>()
  for (const d of days) ends.set(d.date.toISOString().slice(0, 7), d.total)
  const closed = [...ends.keys()].filter(m => m < now).sort().slice(-13)
  const changes = closed.flatMap(m => (closed.includes(addMonth(m, -1)) ? [ends.get(m)! - ends.get(addMonth(m, -1))!] : []))
    .sort((a, b) => a - b)

  const maturing = new Map<string, { month: string; total: number; interest: number; items: { name: string; total: number; overdue: boolean }[] }>()
  const end = addMonth(now, horizon)
  for (const d of [...deposits].sort((a, b) => a.maturityDate.getTime() - b.maturityDate.getTime())) {
    const day = d.maturityDate.toISOString().slice(0, 10)
    const month = day.slice(0, 7) < now ? now : day.slice(0, 7) // overdue ones are due now
    if (month > end) continue
    const m = maturing.get(month) ?? { month, total: 0, interest: 0, items: [] }
    const interest = interestOf(d)
    m.total += d.principal + interest
    m.interest += interest
    m.items.push({ name: `${d.bank} · ${d.name}`, total: d.principal + interest, overdue: day < today })
    maturing.set(month, m)
  }

  const history = closed.slice(-12).map(month => ({ month, total: ends.get(month)! }))
  const start = days.length ? days[days.length - 1].total : 0
  const base = { start, history, maturing: [...maturing.values()] }
  if (changes.length < MIN_CHANGES) return { ...base, typical: null, points: [] }

  const typical = quantile(changes, 0.5)
  const down = typical - quantile(changes, 0.25)
  const up = quantile(changes, 0.75) - typical
  const rest = (daysIn(now) - Number(today.slice(8, 10))) / daysIn(now)
  let interest = 0
  const points = Array.from({ length: horizon + 1 }, (_, i) => {
    const month = addMonth(now, i)
    interest += maturing.get(month)?.interest ?? 0
    const t = i + rest
    const mid = start + typical * t + interest
    // Good and bad months partly cancel out, so the range widens with the square root of time.
    return { month, mid, low: mid - down * Math.sqrt(t), high: mid + up * Math.sqrt(t) }
  })
  return { ...base, typical, points }
}
export type Forecast = ReturnType<typeof buildForecast>
