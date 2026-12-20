import Link from 'next/link'
import { ChevronRight, Landmark } from 'lucide-react'
import { formatAmount } from '@/lib/currency'
import { daysUntil, interestOf, progressOf } from '@/lib/deposits'

export interface MaturingDeposit {
  id: string
  bank: string
  name: string
  principal: number
  currency: string
  rate: number
  termMonths: number
  interest: number | null
  startDate: string
  maturityDate: string
  wallet: { name: string; color: string } | null
}

function when(days: number) {
  if (days < 0) return { text: `Matured ${-days}d ago`, urgent: true }
  if (days === 0) return { text: 'Today', urgent: true }
  if (days <= 7) return { text: `In ${days} day${days === 1 ? '' : 's'}`, urgent: true }
  return { text: `In ${days} days`, urgent: false }
}

/** The next deposits to mature. Rendered only when the user has active deposits. */
export function MaturingDeposits({ deposits, now }: { deposits: MaturingDeposit[]; now: Date }) {
  if (deposits.length === 0) return null
  return (
    <div className="rise-in" style={{ animationDelay: '105ms' }}>
      <div className="mb-3 flex items-center justify-between px-1">
        <h2 className="text-sm font-semibold text-text-secondary">Deposits maturing next</h2>
        <Link href="/deposits" className="flex items-center text-xs font-medium text-primary">
          All deposits <ChevronRight size={14} />
        </Link>
      </div>
      <ul className="divide-y divide-[var(--color-border-hairline)] overflow-hidden rounded-[var(--radius-lg)] bg-surface shadow-[var(--shadow-card)]">
        {deposits.map(d => {
          const color = d.wallet?.color ?? 'var(--color-text-secondary)'
          const w = when(daysUntil(d.maturityDate, now))
          const total = d.principal + interestOf(d)
          return (
            <li key={d.id}>
              <Link href="/deposits" className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)]" style={{ background: `color-mix(in srgb, ${color} 18%, transparent)` }}>
                  <Landmark size={18} style={{ color }} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-text-primary">
                    {d.wallet?.name ?? d.bank} <span className="font-normal text-text-secondary">· {d.name}</span>
                  </span>
                  <span className="mt-1 block h-1 overflow-hidden rounded-full bg-surface-2">
                    <span className="block h-full rounded-full" style={{ width: `${Math.round(progressOf(d.startDate, d.maturityDate, now) * 100)}%`, background: color }} />
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-sm font-semibold tabular-nums text-text-primary">{formatAmount(total, d.currency)}</span>
                  <span className={`block text-xs ${w.urgent ? 'font-medium text-[var(--color-cat-amber)]' : 'text-text-secondary'}`}>{w.text}</span>
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
