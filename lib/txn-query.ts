import { addMonths, endOfMonth, endOfYear, format, startOfMonth, startOfYear, subDays } from 'date-fns'

/** Transactions-screen filters as the UI holds them. Dates are local `yyyy-MM-dd`; amounts are whole currency units as typed. */
export interface TxFilters {
  q: string
  type: '' | 'EXPENSE' | 'INCOME'
  walletIds: string[]
  categoryIds: string[]
  labelIds: string[]
  minAmount: string
  maxAmount: string
  from: string
  to: string
}

export const EMPTY_FILTERS: TxFilters = {
  q: '', type: '', walletIds: [], categoryIds: [], labelIds: [],
  minAmount: '', maxAmount: '', from: '', to: '',
}

const ymd = (d: Date) => format(d, 'yyyy-MM-dd')

/** Query-string params for /api/transactions and /api/transactions/stats. */
export function filtersToParams(f: TxFilters): Record<string, string> {
  const p: Record<string, string> = {}
  const q = f.q.trim()
  if (q) p.q = q
  if (f.type) p.type = f.type
  if (f.walletIds.length) p.walletIds = f.walletIds.join(',')
  if (f.categoryIds.length) p.categoryIds = f.categoryIds.join(',')
  if (f.labelIds.length) p.labelIds = f.labelIds.join(',')
  // Stored amounts are minor units (x100).
  const min = parseInt(f.minAmount.replace(/\D/g, ''), 10)
  const max = parseInt(f.maxAmount.replace(/\D/g, ''), 10)
  if (!Number.isNaN(min)) p.minAmount = String(min * 100)
  if (!Number.isNaN(max)) p.maxAmount = String(max * 100)
  // Whole local days, sent as instants so the server's timezone doesn't matter.
  if (f.from) p.from = new Date(`${f.from}T00:00:00`).toISOString()
  if (f.to) p.to = new Date(`${f.to}T23:59:59.999`).toISOString()
  return p
}

export function countActiveFilters(f: TxFilters): number {
  return [
    f.type, f.walletIds.length, f.categoryIds.length, f.labelIds.length,
    f.minAmount || f.maxAmount, f.from || f.to,
  ].filter(Boolean).length
}

export type PeriodPreset = 'all' | 'thisMonth' | 'lastMonth' | 'last30' | 'thisYear'

export function presetRange(preset: PeriodPreset, now = new Date()): { from: string; to: string } {
  switch (preset) {
    case 'thisMonth': return { from: ymd(startOfMonth(now)), to: ymd(endOfMonth(now)) }
    case 'lastMonth': {
      const m = addMonths(now, -1)
      return { from: ymd(startOfMonth(m)), to: ymd(endOfMonth(m)) }
    }
    case 'last30': return { from: ymd(subDays(now, 29)), to: ymd(now) }
    case 'thisYear': return { from: ymd(startOfYear(now)), to: ymd(endOfYear(now)) }
    default: return { from: '', to: '' }
  }
}

/** The month the range covers exactly, or null. */
export function fullMonthOf(from: string, to: string): Date | null {
  if (!from || !to) return null
  const start = new Date(`${from}T00:00:00`)
  return ymd(startOfMonth(start)) === from && ymd(endOfMonth(start)) === to ? start : null
}

/** Step a month at a time; from "all time" or a custom range, the first step lands on the current month. */
export function shiftMonth(from: string, to: string, delta: number, now = new Date()) {
  const month = fullMonthOf(from, to)
  const target = month ? addMonths(month, delta) : now
  return { from: ymd(startOfMonth(target)), to: ymd(endOfMonth(target)) }
}

export function periodLabel(from: string, to: string): string {
  if (!from && !to) return 'All time'
  const month = fullMonthOf(from, to)
  if (month) return format(month, 'MMMM yyyy')
  const fmt = (s: string) => format(new Date(`${s}T00:00:00`), 'd MMM yyyy')
  if (from && to) return `${fmt(from)} – ${fmt(to)}`
  return from ? `From ${fmt(from)}` : `Until ${fmt(to)}`
}
