'use client'
import { useEffect, useState } from 'react'
import dynamic from 'next/dynamic'
import { format } from 'date-fns'
import Skeleton from '@/components/ui/Skeleton'
import type { NetWorth } from '@/lib/networth'
import { compactAmount, fullAmount } from './format'

const NetWorthChart = dynamic(() => import('./ReportCharts').then(m => ({ default: m.NetWorthChart })), {
  ssr: false,
  loading: () => <Skeleton className="h-[260px] w-full rounded-[var(--radius-md)]" />,
})

/** Net worth over time, from the balance history (imported, then recorded daily). Loads on its own. */
export function NetWorthCard({ from, to, walletIds }: { from: string; to: string; walletIds: string[] }) {
  const [data, setData] = useState<NetWorth | null>(null)
  const [loading, setLoading] = useState(true)
  const [hidden, setHidden] = useState<string[]>([])
  const key = walletIds.join(',')

  useEffect(() => {
    const ctrl = new AbortController()
    setLoading(true)
    const p = new URLSearchParams({
      from: new Date(`${from}T00:00:00`).toISOString(),
      to: new Date(`${to}T23:59:59.999`).toISOString(),
    })
    if (key) p.set('walletIds', key)
    fetch(`/api/reports/networth?${p}`, { signal: ctrl.signal })
      .then(r => (r.ok ? r.json() : null))
      .then(d => { setData(d); setLoading(false) })
      .catch(e => { if (e?.name !== 'AbortError') setLoading(false) })
    return () => ctrl.abort()
  }, [from, to, key])

  const s = data?.summary
  const up = (s?.change ?? 0) >= 0
  const toggle = (k: string) => setHidden(h => (h.includes(k) ? h.filter(x => x !== k) : [...h, k]))

  return (
    <section className="rounded-[var(--radius-lg)] bg-surface p-4 shadow-[var(--shadow-card)]">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-text-primary">{key ? 'Net worth · selected wallets' : 'Net worth'}</h2>
          {s ? (
            <p className="mt-0.5 text-xs text-text-secondary">
              <span className="text-base font-bold tabular-nums text-text-primary">{fullAmount(s.end)}</span>
              {' '}on {format(new Date(s.endT), 'd MMM yyyy')}
              {s.startT !== s.endT && (
                <>
                  {' · '}
                  <span className={`font-medium tabular-nums ${up ? 'text-success' : 'text-danger'}`}>
                    {up ? '+' : '−'}{compactAmount(Math.abs(s.change))}
                    {s.changePct !== null && ` (${up ? '+' : '−'}${Math.abs(s.changePct * 100).toFixed(1)}%)`}
                  </span>
                  {' '}since {format(new Date(s.startT), 'd MMM yyyy')}
                </>
              )}
            </p>
          ) : null}
        </div>
        {s && s.startT !== s.endT && (
          <p className="text-xs text-text-secondary tabular-nums">
            High {compactAmount(s.peak.total)} · Low {compactAmount(s.low.total)}
          </p>
        )}
      </div>

      {!data ? (
        loading ? <Skeleton className="h-[260px] w-full rounded-[var(--radius-md)]" /> : <p className="py-10 text-center text-sm text-text-secondary">Could not load the balance history.</p>
      ) : data.points.length === 0 ? (
        <p className="py-10 text-center text-sm text-text-secondary">
          No balance history in this period. Balances are recorded every night from now on.
        </p>
      ) : (
        <div className={`transition-opacity duration-200 ${loading ? 'opacity-60' : ''}`}>
          <NetWorthChart data={data} hidden={hidden} />
          <div className="mt-3 flex flex-wrap gap-1.5">
            {data.accounts.map(a => {
              const off = hidden.includes(a.key)
              return (
                <button
                  key={a.key}
                  type="button"
                  onClick={() => toggle(a.key)}
                  aria-pressed={!off}
                  className={`flex items-center gap-1.5 rounded-[var(--radius-pill)] border border-hairline px-2.5 py-1 text-xs transition-opacity ${off ? 'opacity-40' : ''}`}
                >
                  <span className="h-2 w-2 rounded-full" style={{ background: a.color }} />
                  <span className="text-text-primary">{a.name}</span>
                  <span className="tabular-nums text-text-secondary">{compactAmount(a.latest)}</span>
                </button>
              )
            })}
          </div>
          <p className="mt-2 text-xs text-text-secondary">
            From your recorded balances (imported history, then one record per night). Tap an account to hide it.
          </p>
        </div>
      )}
    </section>
  )
}
