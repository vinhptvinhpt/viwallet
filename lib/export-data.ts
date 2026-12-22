/**
 * What the Export dialog can export. Each part loads one feature's data for a user and turns it
 * into one or more sheets. Amounts are written in major units (đồng, dollars) so Excel can sum them.
 */
import { prisma } from '@/lib/prisma'
import { currencyDecimals } from '@/lib/amount-input'
import { interestOf } from '@/lib/deposits'
import type { Cell, Column, SheetData, Typed } from '@/lib/xlsx'

import { EXPORT_PARTS, type ExportPart } from '@/lib/export-parts'

export { isExportPart } from '@/lib/export-parts'

const decimalsCache = new Map<string, number>()
/** Minor units → a money cell with the currency's decimals. */
export function money(minor: number | null | undefined, currency: string): Typed | null {
  if (minor === null || minor === undefined) return null
  let d = decimalsCache.get(currency)
  if (d === undefined) decimalsCache.set(currency, (d = currencyDecimals(currency)))
  return { n: Math.round(minor) / 100, kind: d === 0 ? 'money0' : 'money2' }
}

type Ctx = { userId: string; tz: number }
type Loader = (ctx: Ctx) => Promise<SheetData[]>

const sheet = (name: string, columns: Column[], rows: Cell[][]): SheetData => ({ name, columns, rows })

/** The calendar day in the user's timezone (cells read dates with UTC getters). */
const localDay = (d: Date | null | undefined, tz: number) => (d ? new Date(d.getTime() - tz * 60_000) : null)

const LOADERS: Record<ExportPart, Loader> = {
  async transactions({ userId, tz }) {
    const txs = await prisma.transaction.findMany({
      where: { userId },
      orderBy: { date: 'desc' },
      select: {
        date: true, type: true, amount: true, currency: true, convertedAmount: true, note: true, location: true, withPeople: true,
        category: { select: { name: true, parentCategory: { select: { name: true } } } },
        wallet: { select: { name: true, currency: true } },
        trip: { select: { name: true } },
        labels: { select: { name: true } },
      },
    })
    return [sheet('Transactions', [
      { header: 'Date', kind: 'date' },
      { header: 'Type', width: 10 },
      { header: 'Amount', kind: 'money2' },
      { header: 'Currency', width: 9 },
      { header: 'Converted amount', kind: 'money2', width: 17 },
      { header: 'Category', width: 20 },
      { header: 'Parent category', width: 18 },
      { header: 'Wallet', width: 18 },
      { header: 'Labels', width: 18 },
      { header: 'Trip', width: 16 },
      { header: 'With', width: 16 },
      { header: 'Location', width: 16 },
      { header: 'Note', width: 36 },
    ], txs.map(t => [
      localDay(t.date, tz), t.type, money(t.amount, t.currency), t.currency,
      money(t.convertedAmount, t.wallet.currency), t.category.name, t.category.parentCategory?.name,
      t.wallet.name, t.labels.map(l => l.name).join(', '), t.trip?.name, t.withPeople.join(', '), t.location, t.note,
    ]))]
  },

  async transfers({ userId, tz }) {
    const rows = await prisma.transfer.findMany({
      where: { userId },
      orderBy: { date: 'desc' },
      select: {
        date: true, amount: true, toAmount: true, exchangeRate: true, note: true,
        fromWallet: { select: { name: true, currency: true } },
        toWallet: { select: { name: true, currency: true } },
      },
    })
    return [sheet('Transfers', [
      { header: 'Date', kind: 'date' },
      { header: 'From wallet', width: 18 },
      { header: 'Amount sent', kind: 'money2' },
      { header: 'From currency', width: 9 },
      { header: 'To wallet', width: 18 },
      { header: 'Amount received', kind: 'money2' },
      { header: 'To currency', width: 9 },
      { header: 'Exchange rate', kind: 'number', width: 12 },
      { header: 'Note', width: 36 },
    ], rows.map(t => [
      localDay(t.date, tz), t.fromWallet.name, money(t.amount, t.fromWallet.currency), t.fromWallet.currency,
      t.toWallet.name, money(t.toAmount, t.toWallet.currency), t.toWallet.currency,
      t.exchangeRate ? Number(t.exchangeRate) : null, t.note,
    ]))]
  },

  async deposits({ userId, tz }) {
    const rows = await prisma.termDeposit.findMany({
      where: { userId },
      orderBy: [{ status: 'asc' }, { maturityDate: 'asc' }],
      include: { wallet: { select: { name: true } } },
    })
    return [sheet('Deposits', [
      { header: 'Bank', width: 14 },
      { header: 'Name', width: 20 },
      { header: 'Start date', kind: 'date' },
      { header: 'Maturity date', kind: 'date', width: 13 },
      { header: 'Principal', kind: 'money0' },
      { header: 'Rate %', kind: 'number', width: 8 },
      { header: 'Term (months)', kind: 'number', width: 13 },
      { header: 'Interest', kind: 'money0' },
      { header: 'Total at maturity', kind: 'money0', width: 17 },
      { header: 'Currency', width: 9 },
      { header: 'Status', width: 10 },
      { header: 'Settled on', kind: 'date' },
      { header: 'Note', width: 30 },
    ], rows.map(d => {
      const interest = interestOf(d)
      return [
        d.wallet?.name ?? d.bank, d.name, d.startDate, d.maturityDate, money(d.principal, d.currency), d.rate, d.termMonths,
        money(interest, d.currency), money(d.principal + interest, d.currency), d.currency,
        d.status === 'ACTIVE' ? 'Active' : 'Settled', localDay(d.closedAt, tz), d.note,
      ]
    }))]
  },

  async wallets({ userId }) {
    const rows = await prisma.wallet.findMany({ where: { userId }, orderBy: [{ archived: 'asc' }, { sortOrder: 'asc' }] })
    return [sheet('Wallets', [
      { header: 'Name', width: 20 },
      { header: 'Type', width: 10 },
      { header: 'Purpose', width: 10 },
      { header: 'Currency', width: 9 },
      { header: 'Initial balance', kind: 'money2' },
      { header: 'Current balance', kind: 'money2' },
      { header: 'Excluded from total', kind: 'bool', width: 18 },
      { header: 'Archived', kind: 'bool' },
    ], rows.map(w => [
      w.name, w.type, w.purpose, w.currency, money(w.initialBalance, w.currency), money(w.currentBalance, w.currency),
      w.excludeFromTotal, w.archived,
    ]))]
  },

  async balances({ userId }) {
    const rows = await prisma.balanceSnapshot.findMany({
      where: { userId },
      orderBy: [{ date: 'desc' }, { amount: 'desc' }],
      select: { date: true, label: true, amount: true, currency: true, source: true, wallet: { select: { name: true } } },
    })
    return [sheet('Balance history', [
      { header: 'Date', kind: 'date' },
      { header: 'Account', width: 18 },
      { header: 'Balance', kind: 'money2' },
      { header: 'Currency', width: 9 },
      { header: 'Recorded', width: 11 },
    ], rows.map(r => [
      r.date, r.wallet?.name ?? r.label, money(r.amount, r.currency), r.currency, r.source === 'IMPORT' ? 'Imported' : 'Daily',
    ]))]
  },

  async income({ userId }) {
    const rows = await prisma.incomeRecord.findMany({ where: { userId }, orderBy: [{ month: 'desc' }, { amount: 'desc' }] })
    return [sheet('Income by source', [
      { header: 'Month', width: 10 },
      { header: 'Source', width: 22 },
      { header: 'Amount', kind: 'money2' },
    ], rows.map(r => [r.month, r.source, money(r.amount, 'VND')]))]
  },

  async debts({ userId, tz }) {
    const rows = await prisma.debt.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: { payments: { orderBy: { date: 'asc' } } },
    })
    const wallets = new Map((await prisma.wallet.findMany({ where: { userId }, select: { id: true, name: true } })).map(w => [w.id, w.name]))
    const direction = (d: string) => (d === 'I_OWE' ? 'I owe' : 'Owed to me')
    return [
      sheet('Debts', [
        { header: 'Direction', width: 11 },
        { header: 'Person', width: 18 },
        { header: 'Amount', kind: 'money2' },
        { header: 'Remaining', kind: 'money2' },
        { header: 'Currency', width: 9 },
        { header: 'Due date', kind: 'date' },
        { header: 'Status', width: 10 },
        { header: 'Created', kind: 'date' },
        { header: 'Note', width: 30 },
      ], rows.map(d => [
        direction(d.direction), d.counterparty, money(d.amount, d.currency), money(d.remainingAmount, d.currency), d.currency,
        localDay(d.dueDate, tz), d.status, localDay(d.createdAt, tz), d.note,
      ])),
      sheet('Debt payments', [
        { header: 'Date', kind: 'date' },
        { header: 'Person', width: 18 },
        { header: 'Direction', width: 11 },
        { header: 'Amount', kind: 'money2' },
        { header: 'Currency', width: 9 },
        { header: 'Wallet', width: 18 },
        { header: 'Note', width: 30 },
      ], rows.flatMap(d => d.payments.map(p => [
        localDay(p.date, tz), d.counterparty, direction(d.direction), money(p.amount, d.currency), d.currency,
        p.walletId ? wallets.get(p.walletId) : null, p.note,
      ]))),
    ]
  },

  async goals({ userId, tz }) {
    const rows = await prisma.savingsGoal.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: { contributions: { orderBy: { date: 'asc' } } },
    })
    const wallets = new Map((await prisma.wallet.findMany({ where: { userId }, select: { id: true, name: true } })).map(w => [w.id, w.name]))
    return [
      sheet('Goals', [
        { header: 'Name', width: 20 },
        { header: 'Target', kind: 'money2' },
        { header: 'Saved', kind: 'money2' },
        { header: 'Progress', kind: 'percent' },
        { header: 'Currency', width: 9 },
        { header: 'Deadline', kind: 'date' },
        { header: 'Status', width: 11 },
      ], rows.map(g => [
        g.name, money(g.targetAmount, g.currency), money(g.currentAmount, g.currency),
        g.targetAmount > 0 ? Math.round((g.currentAmount / g.targetAmount) * 10000) / 100 : null,
        g.currency, localDay(g.deadline, tz), g.status,
      ])),
      sheet('Goal contributions', [
        { header: 'Date', kind: 'date' },
        { header: 'Goal', width: 20 },
        { header: 'Amount', kind: 'money2' },
        { header: 'Currency', width: 9 },
        { header: 'Wallet', width: 18 },
        { header: 'Note', width: 30 },
      ], rows.flatMap(g => g.contributions.map(c => [
        localDay(c.date, tz), g.name, money(c.amount, g.currency), g.currency, c.walletId ? wallets.get(c.walletId) : null, c.note,
      ]))),
    ]
  },

  async budgets({ userId, tz }) {
    const rows = await prisma.budget.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: { category: { select: { name: true } } },
    })
    return [sheet('Budgets', [
      { header: 'Name', width: 20 },
      { header: 'Type', width: 10 },
      { header: 'Category', width: 18 },
      { header: 'Amount', kind: 'money2' },
      { header: 'Currency', width: 9 },
      { header: 'Period', width: 10 },
      { header: 'Start date', kind: 'date' },
      { header: 'End date', kind: 'date' },
      { header: 'Rollover', kind: 'bool' },
      { header: 'Alert at %', kind: 'number' },
    ], rows.map(b => [
      b.name, b.type, b.category?.name ?? 'All categories', money(b.amount, b.currency), b.currency, b.period,
      localDay(b.startDate, tz), localDay(b.endDate, tz), b.rollover, b.alertThreshold,
    ]))]
  },

  async trips({ userId, tz }) {
    const rows = await prisma.trip.findMany({ where: { userId }, orderBy: { startDate: 'desc' } })
    const spent = await prisma.transaction.groupBy({
      by: ['tripId'],
      where: { userId, tripId: { not: null }, type: 'EXPENSE' },
      _sum: { convertedAmount: true },
      _count: true,
    })
    const byTrip = new Map(spent.map(s => [s.tripId, s]))
    return [sheet('Trips', [
      { header: 'Name', width: 20 },
      { header: 'Start date', kind: 'date' },
      { header: 'End date', kind: 'date' },
      { header: 'Currency', width: 9 },
      { header: 'Budget', kind: 'money2' },
      { header: 'Spent', kind: 'money2' },
      { header: 'Expenses', kind: 'number' },
      { header: 'People', width: 24 },
    ], rows.map(t => {
      const s = byTrip.get(t.id)
      return [
        t.name, localDay(t.startDate, tz), localDay(t.endDate, tz), t.baseCurrency, money(t.budgetAmount, t.baseCurrency),
        money(s?._sum.convertedAmount ?? 0, t.baseCurrency), s?._count ?? 0, t.people.join(', '),
      ]
    }))]
  },

  async recurring({ userId, tz }) {
    const rows = await prisma.recurringRule.findMany({ where: { userId }, orderBy: { nextDueDate: 'asc' } })
    const [wallets, categories] = await Promise.all([
      prisma.wallet.findMany({ where: { userId }, select: { id: true, name: true } }),
      prisma.category.findMany({ where: { OR: [{ userId }, { userId: null }] }, select: { id: true, name: true } }),
    ])
    const walletName = new Map(wallets.map(w => [w.id, w.name]))
    const categoryName = new Map(categories.map(c => [c.id, c.name]))
    return [sheet('Recurring', [
      { header: 'Name', width: 20 },
      { header: 'Type', width: 10 },
      { header: 'Amount', kind: 'money2' },
      { header: 'Currency', width: 9 },
      { header: 'Category', width: 18 },
      { header: 'Wallet', width: 18 },
      { header: 'Frequency', width: 10 },
      { header: 'Next due', kind: 'date' },
      { header: 'Ends', width: 14 },
      { header: 'Bill', kind: 'bool' },
      { header: 'Note', width: 30 },
    ], rows.map(r => {
      const t = (r.template ?? {}) as { type?: string; amount?: number; currency?: string; categoryId?: string; walletId?: string; note?: string }
      const ends = r.endCondition === 'NEVER' ? 'Never' : r.endCondition === 'AFTER_N' ? `After ${r.endValue} times` : `On ${r.endValue?.slice(0, 10)}`
      return [
        r.name, t.type ?? 'EXPENSE', typeof t.amount === 'number' ? money(t.amount, t.currency ?? 'VND') : null, t.currency,
        t.categoryId ? categoryName.get(t.categoryId) : null, t.walletId ? walletName.get(t.walletId) : null,
        r.frequency, localDay(r.nextDueDate, tz), ends, r.isBill, t.note,
      ]
    }))]
  },

  async categories({ userId }) {
    const rows = await prisma.category.findMany({
      where: { OR: [{ userId }, { userId: null }] },
      orderBy: [{ type: 'asc' }, { sortOrder: 'asc' }, { name: 'asc' }],
      select: { name: true, type: true, userId: true, parentCategory: { select: { name: true } } },
    })
    return [sheet('Categories', [
      { header: 'Name', width: 22 },
      { header: 'Type', width: 10 },
      { header: 'Parent category', width: 20 },
      { header: 'Custom', kind: 'bool' },
    ], rows.map(c => [c.name, c.type, c.parentCategory?.name, c.userId !== null]))]
  },
}

/** Loads the parts in the dialog's order, in parallel. */
export async function loadExport(parts: ExportPart[], ctx: Ctx): Promise<SheetData[]> {
  const ordered = EXPORT_PARTS.map(p => p.key).filter(k => parts.includes(k))
  const results = await Promise.all(ordered.map(k => LOADERS[k](ctx)))
  return results.flat()
}

/** Generic CSV of one sheet, for single-part CSV exports. */
export function sheetToCsv(s: SheetData): string {
  const fmt = (v: Cell): string => {
    if (v === null || v === undefined) return ''
    if (v instanceof Date) return v.toISOString().slice(0, 10)
    if (typeof v === 'object') return String(v.n)
    return String(v)
  }
  const esc = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
  const lines = [s.columns.map(c => esc(c.header)), ...s.rows.map(r => s.columns.map((_, i) => esc(fmt(r[i]))))]
  // BOM so Excel opens Vietnamese text as UTF-8.
  return '\uFEFF' + lines.map(l => l.join(',')).join('\r\n') + '\r\n'
}

/**
 * Transactions as the CSV that Settings > Import reads back: date,type,amount,currency,category,wallet,note
 * with amounts in major units (the importer multiplies by 100).
 */
export function importableTransactionsCsv(s: SheetData): string {
  const at = (h: string) => s.columns.findIndex(c => c.header === h)
  const idx = ['Date', 'Type', 'Amount', 'Currency', 'Category', 'Wallet', 'Note'].map(at)
  return sheetToCsv({
    name: s.name,
    columns: ['date', 'type', 'amount', 'currency', 'category', 'wallet', 'note'].map(header => ({ header })),
    rows: s.rows.map(r => idx.map(i => r[i])),
  }).replace(/^\uFEFF/, '')
}
