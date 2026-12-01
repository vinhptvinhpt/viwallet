/**
 * Report aggregation. Pure functions so the API route stays thin and the maths is testable.
 *
 * Times: the client sends its timezone offset (`Date#getTimezoneOffset`, minutes, e.g. -420 for UTC+7).
 * "Local" dates below are shifted instants read with UTC getters, so days, weeks and months
 * line up with the user's calendar whatever timezone the server runs in.
 */

export type Granularity = 'day' | 'week' | 'month'

const DAY = 86_400_000

export interface CategoryRef {
  id: string
  name: string
  icon: string
  color: string
}

export interface ReportTx {
  id: string
  type: string
  convertedAmount: number
  date: Date
  note: string | null
  walletId: string
  category: CategoryRef & { parentCategory: CategoryRef | null }
}

export interface PrevTx {
  type: string
  convertedAmount: number
  category: { id: string; parentCategoryId: string | null }
}

export interface WalletRef {
  id: string
  name: string
  color: string
}

/** A change to the balance of the wallets in scope (minor units, + adds). */
export interface Effect {
  date: Date
  delta: number
}

export interface ReportInput {
  from: Date
  to: Date
  tz: number
  now: Date
  txs: ReportTx[]
  prevTxs: PrevTx[]
  wallets: WalletRef[]
  /** Sum of current balances of the wallets the balance trend covers. */
  balanceNow: number
  /** Every balance change in those wallets dated after `from` (including after `to`). */
  effects: Effect[]
}

const toLocal = (d: Date, tz: number) => new Date(d.getTime() - tz * 60_000)
const fromLocal = (d: Date, tz: number) => new Date(d.getTime() + tz * 60_000)
const localDay = (l: Date) => new Date(Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate()))

export function pickGranularity(from: Date, to: Date): Granularity {
  const days = (to.getTime() - from.getTime()) / DAY
  if (days <= 45) return 'day'
  if (days <= 200) return 'week'
  return 'month'
}

function bucketStart(l: Date, g: Granularity): Date {
  const d = localDay(l)
  if (g === 'week') return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * DAY)
  if (g === 'month') return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1))
  return d
}

function nextBucket(s: Date, g: Granularity): Date {
  if (g === 'month') return new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + 1, 1))
  return new Date(s.getTime() + (g === 'week' ? 7 : 1) * DAY)
}

const keyOf = (s: Date) => s.toISOString().slice(0, 10)

export interface Bucket {
  /** Local start date, yyyy-MM-dd. */
  key: string
  income: number
  expense: number
  net: number
  /** Balance of the wallets in scope at the end of the bucket; null for the future. */
  balance: number | null
}

export function buildBuckets(from: Date, to: Date, tz: number, g: Granularity) {
  const out: { key: string; start: Date; end: Date }[] = []
  const last = toLocal(to, tz)
  for (let s = bucketStart(toLocal(from, tz), g); s <= last; s = nextBucket(s, g)) {
    out.push({ key: keyOf(s), start: s, end: nextBucket(s, g) })
  }
  return out
}

export interface CategorySlice extends CategoryRef {
  amount: number
  prevAmount: number
  children: (CategoryRef & { amount: number })[]
}

function topOf(c: ReportTx['category']): CategoryRef {
  const p = c.parentCategory
  return p ? { id: p.id, name: p.name, icon: p.icon, color: p.color } : { id: c.id, name: c.name, icon: c.icon, color: c.color }
}

function byCategory(txs: ReportTx[], prevTxs: PrevTx[], type: 'INCOME' | 'EXPENSE'): CategorySlice[] {
  const map = new Map<string, CategorySlice>()
  for (const t of txs) {
    if (t.type !== type) continue
    const top = topOf(t.category)
    let slice = map.get(top.id)
    if (!slice) map.set(top.id, (slice = { ...top, amount: 0, prevAmount: 0, children: [] }))
    slice.amount += t.convertedAmount
    const c = t.category
    let child = slice.children.find(x => x.id === c.id)
    if (!child) slice.children.push((child = { id: c.id, name: c.name, icon: c.icon, color: c.color, amount: 0 }))
    child.amount += t.convertedAmount
  }
  for (const t of prevTxs) {
    if (t.type !== type) continue
    const slice = map.get(t.category.parentCategoryId ?? t.category.id)
    if (slice) slice.prevAmount += t.convertedAmount
  }
  const list = [...map.values()].sort((a, b) => b.amount - a.amount)
  for (const s of list) s.children.sort((a, b) => b.amount - a.amount)
  return list
}

const sumType = (txs: { type: string; convertedAmount: number }[], type: string) =>
  txs.reduce((s, t) => (t.type === type ? s + t.convertedAmount : s), 0)

export function buildReport(input: ReportInput) {
  const { from, to, tz, now, txs, prevTxs } = input
  const granularity = pickGranularity(from, to)
  const buckets = buildBuckets(from, to, tz, granularity)

  // Cash flow per bucket.
  const index = new Map(buckets.map((b, i) => [b.key, i]))
  const trend: Bucket[] = buckets.map(b => ({ key: b.key, income: 0, expense: 0, net: 0, balance: null }))
  for (const t of txs) {
    const i = index.get(keyOf(bucketStart(toLocal(t.date, tz), granularity)))
    if (i === undefined) continue
    if (t.type === 'INCOME') trend[i].income += t.convertedAmount
    else if (t.type === 'EXPENSE') trend[i].expense += t.convertedAmount
  }
  for (const b of trend) b.net = b.income - b.expense

  // Balance at each bucket end = balance now − every change dated after that end.
  const effects = [...input.effects].sort((a, b) => b.date.getTime() - a.date.getTime())
  let after = 0
  let k = 0
  for (let i = buckets.length - 1; i >= 0; i--) {
    const end = fromLocal(buckets[i].end, tz)
    const startInstant = fromLocal(buckets[i].start, tz)
    if (startInstant > now) continue
    // The last bucket can run past `to` (a range ending mid-week/month): measure it at `to`, inclusive.
    const capped = end.getTime() > to.getTime() + 1 ? new Date(to.getTime() + 1) : end
    const cutoff = capped > now ? now : capped
    while (k < effects.length && effects[k].date >= cutoff) after += effects[k++].delta
    trend[i].balance = input.balanceNow - after
  }

  // Totals and the same-length period just before.
  const income = sumType(txs, 'INCOME')
  const expense = sumType(txs, 'EXPENSE')
  const elapsedEnd = to > now ? now : to
  const days = Math.max(1, Math.ceil((elapsedEnd.getTime() - from.getTime()) / DAY))
  const prevIncome = sumType(prevTxs, 'INCOME')
  const prevExpense = sumType(prevTxs, 'EXPENSE')

  // Spending by weekday (Mon..Sun): total and average per occurrence of that weekday so far.
  const weekday = Array.from({ length: 7 }, (_, d) => ({ day: d, total: 0, occurrences: 0, average: 0 }))
  const firstDay = localDay(toLocal(from, tz))
  const lastDay = localDay(toLocal(elapsedEnd, tz))
  for (let d = firstDay; d <= lastDay; d = new Date(d.getTime() + DAY)) weekday[(d.getUTCDay() + 6) % 7].occurrences++
  for (const t of txs) {
    if (t.type !== 'EXPENSE') continue
    weekday[(toLocal(t.date, tz).getUTCDay() + 6) % 7].total += t.convertedAmount
  }
  for (const w of weekday) w.average = w.occurrences ? Math.round(w.total / w.occurrences) : 0

  // By wallet.
  const walletMap = new Map(input.wallets.map(w => [w.id, { ...w, income: 0, expense: 0 }]))
  for (const t of txs) {
    const w = walletMap.get(t.walletId)
    if (!w) continue
    if (t.type === 'INCOME') w.income += t.convertedAmount
    else if (t.type === 'EXPENSE') w.expense += t.convertedAmount
  }
  const byWallet = [...walletMap.values()]
    .filter(w => w.income || w.expense)
    .sort((a, b) => b.expense - a.expense)

  const topExpenses = txs
    .filter(t => t.type === 'EXPENSE')
    .sort((a, b) => b.convertedAmount - a.convertedAmount)
    .slice(0, 5)
    .map(t => ({
      id: t.id,
      date: t.date.toISOString(),
      note: t.note,
      amount: t.convertedAmount,
      category: { name: t.category.name, icon: t.category.icon, color: t.category.color },
      wallet: input.wallets.find(w => w.id === t.walletId)?.name ?? '',
    }))

  return {
    granularity,
    totals: {
      income,
      expense,
      net: income - expense,
      count: txs.filter(t => t.type === 'INCOME' || t.type === 'EXPENSE').length,
      savingsRate: income > 0 ? (income - expense) / income : null,
      avgDailyExpense: Math.round(expense / days),
      days,
    },
    previous: { income: prevIncome, expense: prevExpense, net: prevIncome - prevExpense },
    trend,
    expenseByCategory: byCategory(txs, prevTxs, 'EXPENSE'),
    incomeByCategory: byCategory(txs, prevTxs, 'INCOME'),
    byWeekday: weekday,
    byWallet,
    topExpenses,
  }
}

export type Report = ReturnType<typeof buildReport>

/** The period of the same length that ends right before `from`. */
export function previousRange(from: Date, to: Date) {
  const len = to.getTime() - from.getTime()
  return { from: new Date(from.getTime() - len - 1), to: new Date(from.getTime() - 1) }
}
