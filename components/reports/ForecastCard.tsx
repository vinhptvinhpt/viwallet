'use client'
import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { format } from 'date-fns'
import Skeleton from '@/components/ui/Skeleton'
import type { Forecast } from '@/lib/forecast'
import { compactAmount, fullAmount } from './format'

const ForecastChart = dynamic(() => import('./ReportCharts').then(m => ({ default: m.ForecastChart })), {
  ssr: false, loading: () => <Skeleton className="h-[240px] w-full rounded-[var(--radius-md)]" />,
})
const label = (m: string) => format(new Date(`${m}-01T12:00:00`), 'MMM yyyy')
const signed = (n: number) => `${n < 0 ? '−' : '+'}${compactAmount(Math.abs(n))}`

export default function ForecastCard() {
  const [data, setData] = useState<Forecast | null>(null)
  const [failed, setFailed] = useState(false)
  const [ahead, setAhead] = useState(6)
  useEffect(() => {
    fetch('/api/reports/forecast').then(r => (r.ok ? r.json() : Promise.reject(r))).then(setData).catch(() => setFailed(true))
  }, [])

  const points = data?.points.slice(0, ahead + 1) ?? []
  const end = points[points.length - 1]
  const lastMonth = end?.month ?? '9999-12'
  const maturing = data?.maturing.filter(m => m.month <= lastMonth) ?? []

  return (
    <section className="rounded-[var(--radius-lg)] bg-surface p-4 shadow-[var(--shadow-card)]">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-text-primary">Forecast</h2>
        <div role="group" aria-label="Months ahead" className="flex rounded-[var(--radius-pill)] bg-surface-2 p-0.5">
          {[3, 6, 12].map(n => (
            <button key={n} type="button" aria-pressed={ahead === n} onClick={() => setAhead(n)}
              className={`rounded-[var(--radius-pill)] px-3 py-1 text-xs font-medium ${ahead === n ? 'bg-hero text-on-hero' : 'text-text-secondary'}`}>
              {n} months
            </button>
          ))}
        </div>
      </div>
      {failed ? <p className="py-8 text-center text-sm text-text-secondary">Could not load the forecast.</p>
        : !data ? <Skeleton className="h-[240px] w-full rounded-[var(--radius-md)]" />
        : (
          <>
            {end && data.typical !== null ? (
              <>
                <p className="text-sm text-text-secondary">
                  Around <span className="text-base font-bold tabular-nums text-text-primary">{fullAmount(Math.round(end.mid / 1e8) * 1e8)}</span> by the end of {label(end.month)},
                  likely between {compactAmount(end.low)} and {compactAmount(end.high)}.
                </p>
                <ForecastChart history={data.history} points={points} />
                <p className="mt-2 text-xs text-text-secondary">
                  An estimate: your net worth usually changes by {signed(data.typical)} a month (the median of the last 12 months),
                  plus interest when deposits mature. Unusual income or large purchases are not predicted.
                </p>
              </>
            ) : <p className="py-6 text-center text-sm text-text-secondary">A forecast needs at least 4 full months of balance history.</p>}
            {maturing.length > 0 && (
              <div className="mt-4">
                <h3 className="mb-1 text-xs text-text-secondary">Deposits paying out</h3>
                <ul className="divide-y divide-[var(--color-border-hairline)]">
                  {maturing.map(m => (
                    <li key={m.month} className="flex items-baseline gap-3 py-2 text-sm">
                      <span className="w-20 shrink-0 text-text-secondary">{label(m.month)}</span>
                      <span className="min-w-0 flex-1 text-text-primary">
                        {m.items.map(i => i.name + (i.overdue ? ' (overdue)' : '')).join(', ')}
                      </span>
                      <span className="shrink-0 text-right font-medium tabular-nums text-text-primary">
                        {fullAmount(m.total)}
                        <span className="block text-xs font-normal text-text-secondary">{signed(m.interest)} interest</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
    </section>
  )
}
