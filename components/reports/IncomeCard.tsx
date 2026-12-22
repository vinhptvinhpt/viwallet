'use client'
import { useEffect, useMemo, useState } from 'react'
import dynamic from 'next/dynamic'
import { format } from 'date-fns'
import Skeleton from '@/components/ui/Skeleton'
import { buildIncome, type IncomeRow } from '@/lib/income'
import { compactAmount, fullAmount } from './format'
import { seriesColor } from './series'

const IncomeChart = dynamic(() => import('./ReportCharts').then(m => ({ default: m.IncomeChart })), {
  ssr: false, loading: () => <Skeleton className="h-[240px] w-full rounded-[var(--radius-md)]" />,
})
const IncomeSheet = dynamic(() => import('./IncomeSheet'), { ssr: false })

export default function IncomeCard() {
  const [rows, setRows] = useState<IncomeRow[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [editing, setEditing] = useState(false)
  useEffect(() => {
    fetch('/api/income').then(r => (r.ok ? r.json() : Promise.reject(r))).then(setRows).catch(() => setFailed(true))
  }, [])
  const data = useMemo(() => buildIncome(rows ?? []), [rows])
  const all = data.sources.reduce((s, x) => s + x.total, 0)

  return (
    <section className="rounded-[var(--radius-lg)] bg-surface p-4 shadow-[var(--shadow-card)]">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-text-primary">Income by source</h2>
          {data.average > 0 && (
            <p className="mt-0.5 text-xs text-text-secondary">
              <span className="text-base font-bold tabular-nums text-text-primary">{fullAmount(Math.round(data.average / 100) * 100)}</span> a month on average
            </p>
          )}
        </div>
        {rows && (
          <button type="button" onClick={() => setEditing(true)} className="min-h-9 shrink-0 whitespace-nowrap rounded-[var(--radius-pill)] bg-surface-2 px-3 text-xs font-medium text-text-primary">
            Add or edit
          </button>
        )}
      </div>
      {failed ? <p className="py-8 text-center text-sm text-text-secondary">Could not load your income.</p>
        : !rows ? <Skeleton className="h-[240px] w-full rounded-[var(--radius-md)]" />
        : data.months.length === 0 ? <p className="py-8 text-center text-sm text-text-secondary">Record what you earn from each source, month by month.</p>
        : (
          <>
            <IncomeChart data={data} />
            <ul className="mt-3 grid gap-x-6 sm:grid-cols-2">
              {data.sources.map((s, i) => (
                <li key={s.name} className="flex items-center gap-2 py-1 text-sm">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: seriesColor(i) }} />
                  <span className="min-w-0 flex-1 truncate text-text-primary">{s.name}</span>
                  <span className="text-xs tabular-nums text-text-secondary">{all ? Math.round((s.total / all) * 100) : 0}%</span>
                  <span className="w-20 text-right tabular-nums text-text-primary">{compactAmount(s.total)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-text-secondary">
              {format(new Date(`${data.months[0].month}-01T12:00:00`), 'MMM yyyy')} to {format(new Date(`${data.months[data.months.length - 1].month}-01T12:00:00`), 'MMM yyyy')}.
              Kept separately: it changes no balance and adds no transaction.
            </p>
          </>
        )}
      {editing && rows && <IncomeSheet rows={rows} onClose={() => setEditing(false)} onSaved={setRows} />}
    </section>
  )
}
