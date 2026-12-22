'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { AnimatePresence, motion } from 'motion/react'
import {
  addDays, addMonths, differenceInCalendarDays, differenceInCalendarMonths, endOfMonth, endOfYear,
  format, startOfMonth, startOfYear,
} from 'date-fns'
import { ArrowDownRight, ArrowLeft, ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react'
import type { Report } from '@/lib/report'
import type { Wallet } from '@/types'
import Skeleton from '@/components/ui/Skeleton'
import AnimatedNumber from '@/components/motion/AnimatedNumber'
import { getCategoryIcon } from '@/components/shared/categoryIcon'
import { compactAmount, fullAmount } from '@/components/reports/format'
import type { Slice } from '@/components/reports/ReportCharts'
import { NetWorthCard } from '@/components/reports/NetWorthCard'
import { MonthReview } from '@/components/reports/MonthReview'
import { WhenSeen } from '@/components/reports/WhenSeen'

const ForecastCard = dynamic(() => import('@/components/reports/ForecastCard'), { ssr: false, loading: () => <Skeleton className="h-80 w-full rounded-[var(--radius-lg)]" /> })
const IncomeCard = dynamic(() => import('@/components/reports/IncomeCard'), { ssr: false, loading: () => <Skeleton className="h-80 w-full rounded-[var(--radius-lg)]" /> })

const chart = (name: 'CashFlowChart' | 'BalanceChart' | 'CategoryDonut' | 'WeekdayChart', h: string) =>
  dynamic(() => import('@/components/reports/ReportCharts').then(m => ({ default: m[name] as React.ComponentType<any> })), {
    ssr: false,
    loading: () => <Skeleton className={`w-full ${h}`} />,
  })
const CashFlowChart = chart('CashFlowChart', 'h-[240px]')
const BalanceChart = chart('BalanceChart', 'h-[220px]')
const CategoryDonut = chart('CategoryDonut', 'h-[220px]')
const WeekdayChart = chart('WeekdayChart', 'h-[200px]')

// ── Period ────────────────────────────────────────────────────────────────

type Preset = 'thisMonth' | 'lastMonth' | 'last3' | 'last6' | 'thisYear' | 'last12' | 'custom'
const PRESETS: { id: Preset; label: string }[] = [
  { id: 'thisMonth', label: 'This month' },
  { id: 'lastMonth', label: 'Last month' },
  { id: 'last3', label: '3 months' },
  { id: 'last6', label: '6 months' },
  { id: 'thisYear', label: 'This year' },
  { id: 'last12', label: '12 months' },
  { id: 'custom', label: 'Custom' },
]

const ymd = (d: Date) => format(d, 'yyyy-MM-dd')
const parse = (s: string) => new Date(`${s}T00:00:00`)

function rangeOf(p: Preset, now = new Date()) {
  const months = (n: number) => ({ from: ymd(startOfMonth(addMonths(now, -(n - 1)))), to: ymd(endOfMonth(now)) })
  switch (p) {
    case 'lastMonth': { const m = addMonths(now, -1); return { from: ymd(startOfMonth(m)), to: ymd(endOfMonth(m)) } }
    case 'last3': return months(3)
    case 'last6': return months(6)
    case 'last12': return months(12)
    case 'thisYear': return { from: ymd(startOfYear(now)), to: ymd(endOfYear(now)) }
    default: return months(1)
  }
}

/** Step the range by its own length: whole months stay whole months. */
function shiftRange(from: string, to: string, dir: 1 | -1) {
  const f = parse(from), t = parse(to)
  if (ymd(startOfMonth(f)) === from && ymd(endOfMonth(t)) === to) {
    const n = differenceInCalendarMonths(t, f) + 1
    return { from: ymd(startOfMonth(addMonths(f, n * dir))), to: ymd(endOfMonth(addMonths(t, n * dir))) }
  }
  const n = differenceInCalendarDays(t, f) + 1
  return { from: ymd(addDays(f, n * dir)), to: ymd(addDays(t, n * dir)) }
}

function rangeLabel(from: string, to: string) {
  const f = parse(from), t = parse(to)
  const wholeMonths = ymd(startOfMonth(f)) === from && ymd(endOfMonth(t)) === to
  if (wholeMonths && differenceInCalendarMonths(t, f) === 0) return format(f, 'MMMM yyyy')
  if (wholeMonths) return f.getFullYear() === t.getFullYear()
    ? `${format(f, 'MMM')} – ${format(t, 'MMM yyyy')}`
    : `${format(f, 'MMM yyyy')} – ${format(t, 'MMM yyyy')}`
  return `${format(f, 'd MMM yyyy')} – ${format(t, 'd MMM yyyy')}`
}

// ── Small pieces ──────────────────────────────────────────────────────────

function Card({ title, action, children, className = '' }: { title: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-[var(--radius-lg)] bg-surface p-4 shadow-[var(--shadow-card)] ${className}`}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-text-secondary">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

function Chip({ active, onClick, children, color }: { active: boolean; onClick: () => void; children: React.ReactNode; color?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`relative flex shrink-0 items-center gap-1.5 rounded-[var(--radius-pill)] px-3 py-1.5 text-xs font-medium transition-colors ${
        active ? 'text-on-hero' : 'bg-surface-2 text-text-secondary hover:text-text-primary'
      }`}
    >
      {active && (
        <motion.span layoutId={color ? undefined : 'preset-pill'} className="absolute inset-0 rounded-[var(--radius-pill)] bg-hero" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />
      )}
      {color && <span className="relative h-2 w-2 rounded-full" style={{ background: color }} />}
      <span className="relative">{children}</span>
    </button>
  )
}

/** Change vs the previous period. `goodWhenUp` decides the colour; the arrow always shows direction. */
function Delta({ cur, prev, goodWhenUp }: { cur: number; prev: number; goodWhenUp: boolean }) {
  if (!prev) return <span className="text-xs text-text-secondary">No prior data</span>
  const pct = ((cur - prev) / Math.abs(prev)) * 100
  if (Math.abs(pct) < 0.5) return <span className="text-xs text-text-secondary">Same as before</span>
  const up = pct > 0
  const good = up === goodWhenUp
  const Icon = up ? ArrowUpRight : ArrowDownRight
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-medium ${good ? 'text-success' : 'text-danger'}`}>
      <Icon size={14} />
      {Math.abs(pct) >= 1000 ? '>999' : Math.round(Math.abs(pct))}% <span className="font-normal text-text-secondary">vs prev.</span>
    </span>
  )
}

function Kpi({ label, value, children, tone }: { label: string; value: number; children?: React.ReactNode; tone?: string }) {
  return (
    <div className="rounded-[var(--radius-lg)] bg-surface p-4 shadow-[var(--shadow-card)]">
      <p className="text-xs text-text-secondary">{label}</p>
      <AnimatedNumber value={value / 100} format={n => fullAmount(Math.round(n * 100))} className={`mt-1 block truncate text-lg font-bold tabular-nums sm:text-xl ${tone ?? 'text-text-primary'}`} />
      <div className="mt-1 min-h-4">{children}</div>
    </div>
  )
}

const OTHER_COLOR = '#9B98A8'

function toSlices(items: { id: string; name: string; color: string; amount: number }[], max = 6): Slice[] {
  if (items.length <= max + 1) return items.map(({ id, name, color, amount }) => ({ id, name, color, amount }))
  const head = items.slice(0, max).map(({ id, name, color, amount }) => ({ id, name, color, amount }))
  const rest = items.slice(max).reduce((s, i) => s + i.amount, 0)
  return [...head, { id: 'other', name: `Other (${items.length - max})`, color: OTHER_COLOR, amount: rest }]
}

// ── Page ──────────────────────────────────────────────────────────────────

export default function ReportsPage() {
  const [preset, setPreset] = useState<Preset>('thisMonth')
  const [range, setRange] = useState(() => rangeOf('thisMonth'))
  const [wallets, setWallets] = useState<Wallet[]>([])
  const [walletIds, setWalletIds] = useState<string[]>([])
  const [report, setReport] = useState<Report | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [catType, setCatType] = useState<'EXPENSE' | 'INCOME'>('EXPENSE')
  const [drill, setDrill] = useState<string | null>(null)
  const [hovered, setHovered] = useState<string | null>(null)
  const abort = useRef<AbortController | null>(null)

  useEffect(() => {
    fetch('/api/wallets').then(r => r.json()).then(d => Array.isArray(d) && setWallets(d)).catch(() => {})
  }, [])

  useEffect(() => {
    abort.current?.abort()
    const ctrl = new AbortController()
    abort.current = ctrl
    setLoading(true)
    setError(false)
    const p = new URLSearchParams({
      from: new Date(`${range.from}T00:00:00`).toISOString(),
      to: new Date(`${range.to}T23:59:59.999`).toISOString(),
      tz: String(new Date().getTimezoneOffset()),
    })
    // Compare with the previous period of the same shape (e.g. the previous calendar month).
    const prev = shiftRange(range.from, range.to, -1)
    p.set('prevFrom', new Date(`${prev.from}T00:00:00`).toISOString())
    p.set('prevTo', new Date(`${prev.to}T23:59:59.999`).toISOString())
    if (walletIds.length) p.set('walletIds', walletIds.join(','))
    fetch(`/api/reports/summary?${p}`, { signal: ctrl.signal })
      .then(r => (r.ok ? r.json() : Promise.reject(r)))
      .then((d: Report) => { setReport(d); setLoading(false) })
      .catch(e => { if (e?.name !== 'AbortError') { setError(true); setLoading(false) } })
    return () => ctrl.abort()
  }, [range, walletIds])

  useEffect(() => { setDrill(null); setHovered(null) }, [catType, range, walletIds])

  const spendingIds = wallets.filter(w => w.purpose !== 'SAVINGS').map(w => w.id)
  const savingsIds = wallets.filter(w => w.purpose === 'SAVINGS').map(w => w.id)
  const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every(x => b.includes(x))

  function choosePreset(p: Preset) {
    setPreset(p)
    if (p !== 'custom') setRange(rangeOf(p))
  }
  function toggleWallet(id: string) {
    setWalletIds(ids => (ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]))
  }

  const categories = catType === 'EXPENSE' ? report?.expenseByCategory ?? [] : report?.incomeByCategory ?? []
  const drilled = drill ? categories.find(c => c.id === drill) : null
  const listItems = drilled ? drilled.children.map(c => ({ ...c, prevAmount: undefined as number | undefined })) : categories
  const catTotal = listItems.reduce((s, c) => s + c.amount, 0)
  const slices = useMemo(() => toSlices(listItems), [listItems])
  const maxWallet = Math.max(1, ...(report?.byWallet ?? []).map(w => Math.max(w.expense, w.income)))
  const hasData = !!report && report.totals.count > 0

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-5">
      {/* Header + period */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-text-primary">Reports</h1>
        <div className="flex items-center gap-1 rounded-[var(--radius-pill)] bg-surface-2 p-1">
          <button onClick={() => { setPreset('custom'); setRange(r => shiftRange(r.from, r.to, -1)) }} className="rounded-[var(--radius-pill)] p-1.5 text-text-secondary transition-colors hover:bg-surface hover:text-text-primary" aria-label="Previous period">
            <ChevronLeft size={16} />
          </button>
          <span className="min-w-36 select-none px-1 text-center text-sm font-medium text-text-primary">{rangeLabel(range.from, range.to)}</span>
          <button onClick={() => { setPreset('custom'); setRange(r => shiftRange(r.from, r.to, 1)) }} className="rounded-[var(--radius-pill)] p-1.5 text-text-secondary transition-colors hover:bg-surface hover:text-text-primary" aria-label="Next period">
            <ChevronRight size={16} />
          </button>
        </div>
      </div>

      {/* Filters: always visible, apply instantly */}
      <div className="space-y-2 rounded-[var(--radius-lg)] bg-surface p-3 shadow-[var(--shadow-card)]">
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none]">
          {PRESETS.map(p => (
            <Chip key={p.id} active={preset === p.id} onClick={() => choosePreset(p.id)}>{p.label}</Chip>
          ))}
        </div>
        <AnimatePresence initial={false}>
          {preset === 'custom' && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.18 }} className="overflow-hidden">
              <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-text-secondary">
                <label className="flex items-center gap-1.5">From
                  <input type="date" value={range.from} max={range.to} onChange={e => e.target.value && setRange(r => ({ ...r, from: e.target.value }))} className="rounded-md border border-hairline bg-surface-2 px-2 py-1 text-text-primary" />
                </label>
                <label className="flex items-center gap-1.5">To
                  <input type="date" value={range.to} min={range.from} onChange={e => e.target.value && setRange(r => ({ ...r, to: e.target.value }))} className="rounded-md border border-hairline bg-surface-2 px-2 py-1 text-text-primary" />
                </label>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        {wallets.length > 0 && (
          <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none]">
            <Chip active={walletIds.length === 0} onClick={() => setWalletIds([])} color="var(--color-text-secondary)">All wallets</Chip>
            {spendingIds.length > 0 && savingsIds.length > 0 && (
              <>
                <Chip active={walletIds.length > 0 && sameSet(walletIds, spendingIds)} onClick={() => setWalletIds(spendingIds)} color="var(--color-text-secondary)">Spending</Chip>
                <Chip active={walletIds.length > 0 && sameSet(walletIds, savingsIds)} onClick={() => setWalletIds(savingsIds)} color="var(--color-text-secondary)">Savings</Chip>
              </>
            )}
            <span className="mx-1 w-px shrink-0 bg-[var(--color-border-hairline)]" />
            {wallets.map(w => (
              <Chip key={w.id} active={walletIds.includes(w.id)} onClick={() => toggleWallet(w.id)} color={w.color}>{w.name}</Chip>
            ))}
          </div>
        )}
      </div>

      {error && <p className="text-sm text-danger">Could not load the report. Check your connection and try again.</p>}

      <MonthReview month={range.to.slice(0, 7)} walletIds={walletIds} />

      <NetWorthCard from={range.from} to={range.to} walletIds={walletIds} />

      {!report ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-[var(--radius-lg)]" />)}
          <Skeleton className="col-span-2 h-72 rounded-[var(--radius-lg)] lg:col-span-4" />
        </div>
      ) : (
        <div className={`space-y-4 transition-opacity duration-200 ${loading ? 'opacity-60' : 'opacity-100'}`} aria-busy={loading}>
          {/* KPIs */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Kpi label="Income" value={report.totals.income} tone="text-success">
              <Delta cur={report.totals.income} prev={report.previous.income} goodWhenUp />
            </Kpi>
            <Kpi label="Expense" value={report.totals.expense} tone="text-danger">
              <Delta cur={report.totals.expense} prev={report.previous.expense} goodWhenUp={false} />
            </Kpi>
            <Kpi label="Net cash flow" value={report.totals.net} tone={report.totals.net < 0 ? 'text-danger' : 'text-text-primary'}>
              <Delta cur={report.totals.net} prev={report.previous.net} goodWhenUp />
            </Kpi>
            <div className="rounded-[var(--radius-lg)] bg-surface p-4 shadow-[var(--shadow-card)]">
              <p className="text-xs text-text-secondary">Savings rate</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-text-primary sm:text-xl">
                {report.totals.savingsRate === null ? '—' : `${Math.round(report.totals.savingsRate * 100)}%`}
              </p>
              <p className="mt-1 text-xs text-text-secondary">
                Avg. {compactAmount(report.totals.avgDailyExpense)}/day · {report.totals.count} record{report.totals.count === 1 ? '' : 's'}
              </p>
            </div>
          </div>

          {!hasData ? (
            <div className="rounded-[var(--radius-lg)] bg-surface p-10 text-center text-sm text-text-secondary shadow-[var(--shadow-card)]">
              No income or expenses in this period.
            </div>
          ) : (
            <>
              <div className="grid gap-4 lg:grid-cols-2">
                <Card
                  title="Cash flow"
                  action={
                    <div className="flex items-center gap-3 text-xs text-text-secondary">
                      <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-success" />Income</span>
                      <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-danger" />Expense</span>
                      <span className="flex items-center gap-1"><span className="h-0.5 w-3 rounded bg-primary" />Net</span>
                    </div>
                  }
                >
                  <CashFlowChart data={report.trend} granularity={report.granularity} />
                </Card>
                <Card title={walletIds.length ? 'Balance trend · selected wallets' : 'Balance trend'}>
                  <BalanceChart data={report.trend} granularity={report.granularity} />
                </Card>
              </div>

              {/* Categories */}
              <Card
                title={drilled ? drilled.name : catType === 'EXPENSE' ? 'Spending by category' : 'Income by category'}
                action={
                  <div className="flex items-center gap-2">
                    {drilled && (
                      <button onClick={() => setDrill(null)} className="flex items-center gap-1 rounded-[var(--radius-pill)] px-2 py-1 text-xs text-text-secondary hover:bg-surface-2 hover:text-text-primary">
                        <ArrowLeft size={14} /> All
                      </button>
                    )}
                    <div className="flex rounded-[var(--radius-pill)] bg-surface-2 p-0.5">
                      {(['EXPENSE', 'INCOME'] as const).map(t => (
                        <button key={t} onClick={() => setCatType(t)} className={`relative rounded-[var(--radius-pill)] px-3 py-1 text-xs font-medium ${catType === t ? 'text-on-hero' : 'text-text-secondary'}`}>
                          {catType === t && <motion.span layoutId="cat-type" className="absolute inset-0 rounded-[var(--radius-pill)] bg-hero" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
                          <span className="relative">{t === 'EXPENSE' ? 'Expense' : 'Income'}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                }
              >
                {listItems.length === 0 ? (
                  <p className="py-8 text-center text-sm text-text-secondary">No {catType === 'EXPENSE' ? 'expenses' : 'income'} in this period.</p>
                ) : (
                  <div className="grid items-center gap-4 md:grid-cols-[260px_minmax(0,1fr)]">
                    <CategoryDonut
                      slices={slices}
                      total={catTotal}
                      hovered={hovered}
                      onHover={setHovered}
                      onSelect={(id: string) => !drilled && setDrill(id)}
                      centerLabel={drilled ? drilled.name : 'Total'}
                    />
                    <ul className="flex flex-col">
                      {listItems.map(c => {
                        const Icon = getCategoryIcon(c.icon)
                        const share = catTotal ? (c.amount / catTotal) * 100 : 0
                        const canDrill = !drilled && 'children' in c && (c as { children: unknown[] }).children.length > 1
                        return (
                          <li key={c.id}>
                            <button
                              type="button"
                              onMouseEnter={() => setHovered(c.id)}
                              onMouseLeave={() => setHovered(null)}
                              onClick={() => canDrill && setDrill(c.id)}
                              className={`group w-full rounded-[var(--radius-md)] px-2 py-2 text-left transition-colors hover:bg-surface-2 ${canDrill ? 'cursor-pointer' : 'cursor-default'}`}
                            >
                              <div className="flex items-center gap-2.5">
                                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full" style={{ background: `${c.color}26`, color: c.color }}>
                                  <Icon size={15} />
                                </span>
                                <span className="min-w-0 flex-1 truncate text-sm text-text-primary">{c.name}</span>
                                <span className="text-xs tabular-nums text-text-secondary">{share.toFixed(share < 10 ? 1 : 0)}%</span>
                                <span className="w-28 text-right text-sm font-medium tabular-nums text-text-primary">{fullAmount(c.amount)}</span>
                                {canDrill && <ChevronRight size={14} className="text-text-secondary opacity-0 transition-opacity group-hover:opacity-100" />}
                              </div>
                              <div className="ml-[38px] mt-1.5 flex items-center gap-2">
                                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2">
                                  <motion.div className="h-full rounded-full" style={{ background: c.color }} initial={{ width: 0 }} animate={{ width: `${share}%` }} transition={{ duration: 0.45, ease: 'easeOut' }} />
                                </div>
                                {c.prevAmount !== undefined && (
                                  <span className="w-24 text-right">
                                    <Delta cur={c.amount} prev={c.prevAmount} goodWhenUp={catType === 'INCOME'} />
                                  </span>
                                )}
                              </div>
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                )}
              </Card>

              <div className="grid gap-4 lg:grid-cols-2">
                <Card title="Average spending by weekday">
                  <WeekdayChart data={report.byWeekday} />
                </Card>
                <Card title="By wallet">
                  <ul className="flex flex-col gap-3">
                    {report.byWallet.map(w => (
                      <li key={w.id} className="text-sm">
                        <div className="mb-1 flex items-center gap-2">
                          <span className="h-2.5 w-2.5 rounded-full" style={{ background: w.color }} />
                          <span className="min-w-0 flex-1 truncate text-text-primary">{w.name}</span>
                          <span className="text-xs tabular-nums text-success">+{compactAmount(w.income)}</span>
                          <span className="w-16 text-right text-xs tabular-nums text-danger">−{compactAmount(w.expense)}</span>
                        </div>
                        <div className="flex flex-col gap-0.5" title={`Income ${fullAmount(w.income)} · Expense ${fullAmount(w.expense)}`}>
                          <motion.div className="h-1.5 rounded-full bg-success" initial={{ width: 0 }} animate={{ width: `${(w.income / maxWallet) * 100}%` }} transition={{ duration: 0.45, ease: 'easeOut' }} />
                          <motion.div className="h-1.5 rounded-full bg-danger" initial={{ width: 0 }} animate={{ width: `${(w.expense / maxWallet) * 100}%` }} transition={{ duration: 0.45, ease: 'easeOut' }} />
                        </div>
                      </li>
                    ))}
                  </ul>
                </Card>
              </div>

              {report.topExpenses.length > 0 && (
                <Card title="Largest expenses">
                  <ul className="divide-y divide-[var(--color-border-hairline)]">
                    {report.topExpenses.map(t => {
                      const Icon = getCategoryIcon(t.category.icon)
                      return (
                        <li key={t.id} className="flex items-center gap-3 py-2.5">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full" style={{ background: `${t.category.color}26`, color: t.category.color }}>
                            <Icon size={16} />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm text-text-primary">{t.note || t.category.name}</p>
                            <p className="truncate text-xs text-text-secondary">
                              {format(new Date(t.date), 'd MMM yyyy')} · {t.category.name}{t.wallet ? ` · ${t.wallet}` : ''}
                            </p>
                          </div>
                          <span className="text-sm font-semibold tabular-nums text-danger">−{fullAmount(t.amount)}</span>
                        </li>
                      )
                    })}
                  </ul>
                </Card>
              )}
            </>
          )}
        </div>
      )}

      <WhenSeen><ForecastCard /></WhenSeen>
      <WhenSeen><IncomeCard /></WhenSeen>
    </div>
  )
}
