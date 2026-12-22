'use client'
import { useEffect, useState } from 'react'
import { format } from 'date-fns'
import Skeleton from '@/components/ui/Skeleton'
import type { Review } from '@/lib/review'
import { compactAmount, fullAmount } from './format'

const nameOf = (month: string) => format(new Date(`${month}-01T12:00:00`), 'MMMM yyyy')

function versus(cur: number, usual: number | null) {
  if (!usual) return null
  const pct = Math.round((cur / usual - 1) * 100)
  return Math.abs(pct) < 3 ? 'about the same as usual' : `${Math.abs(pct)}% ${pct > 0 ? 'more' : 'less'} than usual`
}

/** The month the report ends in, against the three months before it. */
export function MonthReview({ month, walletIds }: { month: string; walletIds: string[] }) {
  const [data, setData] = useState<Review | null>(null)
  const [failed, setFailed] = useState(false)
  const current = format(new Date(), 'yyyy-MM')
  const shown = month > current ? current : month
  const key = walletIds.join(',')

  useEffect(() => {
    const ctrl = new AbortController()
    setFailed(false)
    const p = new URLSearchParams({ month: shown, tz: String(new Date().getTimezoneOffset()) })
    if (key) p.set('walletIds', key)
    fetch(`/api/reports/review?${p}`, { signal: ctrl.signal })
      .then(r => (r.ok ? r.json() : Promise.reject(r)))
      .then(setData)
      .catch(e => { if (e?.name !== 'AbortError') setFailed(true) })
    return () => ctrl.abort()
  }, [shown, key])

  if (failed) return null // the rest of the report says that it could not load
  if (!data) return <Skeleton className="h-40 rounded-[var(--radius-lg)]" />
  if (data.count === 0) return null

  const kept = data.income - data.expense
  const spent = versus(data.expense, data.usualExpense)
  return (
    <section className="rounded-[var(--radius-lg)] bg-surface p-4 shadow-[var(--shadow-card)]">
      <h2 className="text-sm font-semibold text-text-secondary">
        {nameOf(data.month)} in review{data.partial ? ` · to day ${data.day}` : ''}
      </h2>
      <p className="mt-2 text-base text-text-primary">
        You spent <strong className="tabular-nums">{fullAmount(data.expense)}</strong>
        {spent && `, ${spent}`}. {kept >= 0 ? 'You kept ' : 'You spent more than you earned by '}
        <strong className="tabular-nums">{fullAmount(Math.abs(kept))}</strong>
        {kept >= 0 && data.income > 0 ? ` of ${fullAmount(data.income)} income` : ''}.
      </p>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {data.changes.length > 0 && (
          <div>
            <h3 className="mb-1 text-xs text-text-secondary">Changed most, compared with usual</h3>
            <ul>
              {data.changes.map(c => (
                <li key={c.id} className="flex items-baseline gap-2 py-1 text-sm">
                  <span className="min-w-0 flex-1 truncate text-text-primary">{c.name}</span>
                  <span className="text-xs tabular-nums text-text-secondary">{compactAmount(c.amount)}</span>
                  <span className={`w-20 text-right font-medium tabular-nums ${c.diff > 0 ? 'text-danger' : 'text-success'}`}>
                    {c.diff > 0 ? '+' : '−'}{compactAmount(Math.abs(c.diff))}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {data.biggest.length > 0 && (
          <div>
            <h3 className="mb-1 text-xs text-text-secondary">Biggest expenses</h3>
            <ul>
              {data.biggest.map(b => (
                <li key={b.id} className="flex items-baseline gap-2 py-1 text-sm">
                  <span className="min-w-0 flex-1 truncate text-text-primary">{b.name}</span>
                  <span className="text-xs text-text-secondary">{format(new Date(`${b.day}T12:00:00`), 'd MMM')}</span>
                  <span className="w-20 text-right font-medium tabular-nums text-text-primary">{compactAmount(b.amount)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <p className="mt-3 text-xs text-text-secondary">
        {data.quietDays > 0 && `${data.quietDays} day${data.quietDays === 1 ? '' : 's'} without spending. `}
        {data.usualExpense !== null && `Usual is the average of the 3 months before${data.partial ? ', up to the same day' : ''}.`}
      </p>
    </section>
  )
}
