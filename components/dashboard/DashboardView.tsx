'use client'
import { useRouter } from 'next/navigation'
import dynamic from 'next/dynamic'
import { useState } from 'react'
import { formatAmount } from '@/lib/currency'
import AnimatedNumber from '@/components/motion/AnimatedNumber'
import Skeleton from '@/components/ui/Skeleton'
import IconTile from '@/components/shared/IconTile'
import { getCategoryIcon } from '@/components/shared/categoryIcon'
import { QuickAdd } from '@/components/transactions/QuickAdd'
import { FavoriteChips } from '@/components/transactions/FavoriteChips'
import { MaturingDeposits, type MaturingDeposit } from '@/components/dashboard/MaturingDeposits'
import { Banknote, CreditCard, Landmark, Smartphone, type LucideIcon } from 'lucide-react'
import type { Wallet, BudgetWithSpent, TransactionWithRelations } from '@/types'

const WALLET_ICONS: Record<string, LucideIcon> = {
  CASH: Banknote,
  CARD: CreditCard,
  BANK: Landmark,
  EWALLET: Smartphone,
}

// Dark text on light wallet colors, white otherwise.
function textOn(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex)
  if (!m) return '#fff'
  const n = parseInt(m[1], 16)
  const lum = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255
  return lum > 0.7 ? '#1a1a1a' : '#fff'
}

function WalletGrid({ wallets }: { wallets: Wallet[] }) {
  if (wallets.length === 0) return null
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
      {wallets.map((w, i) => {
        const Icon = WALLET_ICONS[w.type] ?? Banknote
        return (
          <div
            key={w.id}
            className="rise-in flex items-center gap-3 rounded-[var(--radius-md)] px-3 py-2.5 shadow-[var(--shadow-card)] min-w-0"
            style={{ backgroundColor: w.color, color: textOn(w.color), animationDelay: `${Math.min(i, 3) * 30}ms` }}
          >
            <Icon size={22} className="shrink-0 opacity-90" />
            <div className="min-w-0">
              <p className="text-sm font-semibold truncate">{w.name}</p>
              <p className="text-sm tabular-nums truncate opacity-90">
                {formatAmount(w.currentBalance, w.currency)}
              </p>
            </div>
          </div>
        )
      })}
    </div>
  )
}

const SpendingDonut = dynamic(
  () => import('@/components/reports/SpendingDonut').then(m => ({ default: m.SpendingDonut })),
  { ssr: false, loading: () => <Skeleton className="h-48 w-full rounded-[var(--radius-lg)]" /> }
)

// Loaded on first open, so the dashboard does not carry it.
const ReconcileSheet = dynamic(() => import('@/components/wallets/ReconcileSheet').then(m => m.ReconcileSheet), { ssr: false })

export interface ReportSummary {
  totalIncome: number
  totalExpense: number
  byCategory?: { name: string; icon: string; color: string; amount: number }[]
  byDay?: { date: string; income: number; expense: number }[]
}

export interface DashboardViewProps {
  initialWallets: Wallet[]
  initialBudgets: BudgetWithSpent[]
  initialTransactions: TransactionWithRelations[]
  initialSummary: ReportSummary | null
  maturingDeposits?: MaturingDeposit[]
  /** Server time the widget is computed at, so server and client render the same. */
  maturingAsOf?: string
}

export function DashboardView({
  initialWallets,
  initialBudgets,
  initialTransactions,
  initialSummary,
  maturingDeposits = [],
  maturingAsOf,
}: DashboardViewProps) {
  const router = useRouter()
  const [reconcile, setReconcile] = useState<'unloaded' | 'open' | 'closed'>('unloaded')
  // Read the props directly (no useState copies): after a quick add or undo we
  // call router.refresh(), and stale state copies would ignore the fresh props.
  const wallets = initialWallets
  const budgets = initialBudgets
  const transactions = initialTransactions
  const summary = initialSummary
  const loading = false // Render immediately with 0ms skeleton delay!
  const currency = 'VND'

  const counted = wallets.filter(w => !w.excludeFromTotal)
  const sumOf = (list: Wallet[]) => list.reduce((sum: number, w) => sum + w.currentBalance, 0)
  const spendingTotal = sumOf(counted.filter(w => w.purpose !== 'SAVINGS'))
  const savingsTotal = sumOf(counted.filter(w => w.purpose === 'SAVINGS'))
  const netWorth = spendingTotal + savingsTotal
  // Spending wallets first, then savings, keeping each group's own order.
  const orderedWallets = [
    ...wallets.filter(w => w.purpose !== 'SAVINGS'),
    ...wallets.filter(w => w.purpose === 'SAVINGS'),
  ]

  // Top budget by spend percentage for the quick-stat card
  const topBudget = budgets.length > 0
    ? [...budgets].sort((a, b) => (b.spent / b.amount) - (a.spent / a.amount))[0]
    : null

  // Month spend from summary
  const monthSpend = summary?.totalExpense ?? 0
  const monthIncome = summary?.totalIncome ?? 0

  // Simple trend: income vs expense ratio this month
  const hasTrend = summary !== null && (monthIncome > 0 || monthSpend > 0)
  const trendPositive = monthIncome > monthSpend
  const trendDiff = monthIncome - monthSpend

  const baseCurrency = currency

  return (
    <div className="p-5 max-w-3xl mx-auto space-y-5">
      {/* ── Quick add ── */}
      <div>
        <QuickAdd
          wallets={wallets}
          onSaved={() => router.refresh()}
          onUndone={() => router.refresh()}
        />
        <FavoriteChips onSaved={() => router.refresh()} onUndone={() => router.refresh()} />
      </div>

      {/* ── Wallets overview ── */}
      <WalletGrid wallets={orderedWallets} />

      {/* ── Total Balance Header ── */}
      <div className="rise-in bg-surface rounded-[var(--radius-lg)] shadow-[var(--shadow-card)] p-5" style={{ animationDelay: '60ms' }}>
        <div className="flex items-center justify-between">
          <p className="text-sm font-medium text-text-secondary">Total Balance</p>
          {wallets.length > 0 && (
            <button type="button" onClick={() => setReconcile('open')} className="text-sm font-medium text-primary">Reconcile</button>
          )}
        </div>

        {loading ? (
          <Skeleton className="h-10 w-48 mt-1" />
        ) : (
          <AnimatedNumber
            value={netWorth / 100}
            format={(n) => formatAmount(Math.round(n * 100), baseCurrency)}
            className="text-[34px] font-extrabold tracking-tight text-text-primary mt-1"
          />
        )}

        <div className="grid grid-cols-2 gap-3 mt-3">
          <div className="rounded-[var(--radius-md)] bg-surface-2 px-3 py-2">
            <p className="text-xs text-text-secondary">Spending</p>
            <p className="text-base font-bold tabular-nums text-text-primary truncate">
              {formatAmount(spendingTotal, baseCurrency)}
            </p>
          </div>
          <div className="rounded-[var(--radius-md)] bg-surface-2 px-3 py-2">
            <p className="text-xs text-text-secondary">Savings</p>
            <p className="text-base font-bold tabular-nums text-text-primary truncate">
              {formatAmount(savingsTotal, baseCurrency)}
            </p>
          </div>
        </div>

        {hasTrend && !loading && (
          <div className="flex items-center gap-2 mt-3">
            <span
              className={`text-xs px-2 py-1 rounded-full font-medium ${
                trendPositive
                  ? 'bg-[var(--color-success)]/15 text-success'
                  : 'bg-[var(--color-danger)]/15 text-danger'
              }`}
            >
              {trendPositive ? '↑' : '↓'} {formatAmount(Math.abs(trendDiff), baseCurrency)} this month
            </span>
            <span className="text-xs text-text-secondary">
              +{formatAmount(monthIncome, baseCurrency)} in · -{formatAmount(monthSpend, baseCurrency)} out
            </span>
          </div>
        )}
      </div>

      {reconcile !== 'unloaded' && (
        <ReconcileSheet
          open={reconcile === 'open'}
          onClose={() => setReconcile('closed')}
          wallets={orderedWallets}
          onDone={() => router.refresh()}
        />
      )}

      {/* ── Hero Analytics Card ── */}
      <div className="rise-in bg-hero text-on-hero rounded-[var(--radius-lg)] p-5" style={{ animationDelay: '90ms' }}>
        <p className="text-xs font-semibold uppercase tracking-wider text-on-hero/50 mb-4">
          This Month
        </p>

        {loading ? (
          <div className="space-y-3">
            <Skeleton className="h-[220px] w-full bg-white/10" />
            <Skeleton className="h-4 w-3/4 bg-white/10" />
            <Skeleton className="h-4 w-1/2 bg-white/10" />
          </div>
        ) : summary?.byCategory && summary.byCategory.length > 0 ? (
          <SpendingDonut data={summary.byCategory} currency={currency} />
        ) : (
          <p className="text-on-hero/50 text-sm text-center py-10">No spending data yet.</p>
        )}

        {/* Quick-stat row inside hero card */}
        {!loading && (
          <div className="grid grid-cols-2 gap-3 mt-5">
            {/* Month spend stat */}
            <div className="bg-white/8 rounded-[var(--radius-md)] p-3">
              <p className="text-xs text-on-hero/50 mb-1">Spent</p>
              <p className="text-base font-bold text-on-hero tabular-nums">
                {formatAmount(monthSpend, baseCurrency)}
              </p>
            </div>

            {/* Top budget stat */}
            {topBudget ? (
              <div className="bg-white/8 rounded-[var(--radius-md)] p-3">
                <p className="text-xs text-on-hero/50 mb-1 truncate">{topBudget.name}</p>
                <div className="flex items-end gap-1">
                  <p className="text-base font-bold text-on-hero tabular-nums">
                    {Math.min(100, Math.round((topBudget.spent / topBudget.amount) * 100))}%
                  </p>
                  <p className="text-xs text-on-hero/50 mb-0.5">used</p>
                </div>
                {/* Mini progress bar */}
                <div className="h-1 bg-white/15 rounded-full mt-2 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[var(--color-cat-mint)] transition-all duration-700"
                    style={{
                      width: `${Math.min(100, Math.round((topBudget.spent / topBudget.amount) * 100))}%`,
                    }}
                  />
                </div>
              </div>
            ) : (
              <div className="bg-white/8 rounded-[var(--radius-md)] p-3">
                <p className="text-xs text-on-hero/50 mb-1">Earned</p>
                <p className="text-base font-bold text-on-hero tabular-nums">
                  {formatAmount(monthIncome, baseCurrency)}
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Deposits maturing next ── */}
      <MaturingDeposits deposits={maturingDeposits} now={new Date(maturingAsOf ?? Date.now())} />

      {/* ── Recent Transactions ── */}
      <div className="rise-in" style={{ animationDelay: '120ms' }}>
        <h2 className="text-sm font-semibold text-text-secondary mb-3 px-1">Recent Transactions</h2>
        <div className="bg-surface rounded-[var(--radius-lg)] shadow-[var(--shadow-card)] overflow-hidden divide-y divide-[var(--color-border-hairline)]">
          {loading ? (
            <>
              {[...Array(5)].map((_, i) => (
                <div key={i} className="flex items-center gap-3 px-4 py-3">
                  <Skeleton className="w-10 h-10 rounded-[var(--radius-md)] shrink-0" />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-3.5 w-24" />
                    <Skeleton className="h-3 w-16" />
                  </div>
                  <Skeleton className="h-4 w-16" />
                </div>
              ))}
            </>
          ) : transactions.length === 0 ? (
            <p className="text-center text-text-secondary py-8 text-sm">No transactions yet.</p>
          ) : (
            <ul>
              {transactions.map((tx) => {
                const isIncome = tx.type === 'INCOME'
                return (
                  <li
                    key={tx.id}
                    className="flex items-center justify-between py-3 px-4"
                  >
                    <div className="flex items-center gap-3">
                      <IconTile icon={getCategoryIcon(tx.category.icon)} color={tx.category.color} size={40} />
                      <div>
                        <p className="text-sm font-medium text-text-primary">{tx.category.name}</p>
                        <p className="text-xs text-text-secondary">{tx.note || tx.wallet.name}</p>
                      </div>
                    </div>
                    <p
                      className={`font-semibold tabular-nums text-sm ${
                        isIncome ? 'text-success' : 'text-danger'
                      }`}
                    >
                      {isIncome ? '+' : '-'}{formatAmount(tx.amount, tx.currency)}
                    </p>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}
