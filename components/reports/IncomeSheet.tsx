'use client'
import { useMemo, useState } from 'react'
import { format } from 'date-fns'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { BottomSheet } from '@/components/shared/BottomSheet'
import { centsToTypedAmount, formatTypedAmount, typedAmountToCents } from '@/lib/amount-input'
import type { IncomeRow } from '@/lib/income'
import { MONTH } from '@/lib/months'
import { fullAmount } from './format'

/** One month's income, source by source. Saving replaces that month. */
export default function IncomeSheet({ rows, onClose, onSaved }: { rows: IncomeRow[]; onClose: () => void; onSaved: (rows: IncomeRow[]) => void }) {
  const known = useMemo(() => [...new Set(rows.map(r => r.source))], [rows])
  const valuesOf = (m: string) => Object.fromEntries(rows.filter(r => r.month === m).map(r => [r.source, centsToTypedAmount(r.amount, 0)]))
  const [month, setMonth] = useState(() => format(new Date(), 'yyyy-MM'))
  const [values, setValues] = useState<Record<string, string>>(() => valuesOf(month))
  const [extra, setExtra] = useState<string[]>([])
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const sources = [...known, ...extra]
  const total = sources.reduce((s, x) => s + typedAmountToCents(values[x] ?? ''), 0)

  function pick(m: string) {
    if (!MONTH.test(m)) return
    setMonth(m)
    setValues(valuesOf(m))
    setError('')
  }
  function addSource() {
    const n = name.trim()
    if (!n) return
    if (sources.some(s => s.toLowerCase() === n.toLowerCase())) { setError(`${n} is already listed`); return }
    setExtra(e => [...e, n])
    setName('')
    setError('')
  }
  async function save() {
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/income', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ month, items: sources.map(source => ({ source, amount: typedAmountToCents(values[source] ?? '') })).filter(i => i.amount > 0) }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(data?.error ?? 'Could not save')
      onSaved(data)
      toast.success(`Income for ${format(new Date(`${month}-01T12:00:00`), 'MMMM yyyy')} saved`)
      onClose()
    } catch (e) {
      setError(e instanceof TypeError ? 'No connection. Try again.' : (e as Error).message)
    } finally { setBusy(false) }
  }

  return (
    <BottomSheet open onClose={onClose} title="Income by source">
      <div className="space-y-4">
        <label className="block text-xs text-text-secondary">Month
          <Input type="month" value={month} onChange={e => pick(e.target.value)} className="mt-1" />
        </label>
        <ul className="space-y-2">
          {sources.map(s => (
            <li key={s}>
              <label className="flex items-center gap-3 text-sm text-text-primary">
                <span className="min-w-0 flex-1 truncate">{s}</span>
                <Input inputMode="numeric" autoComplete="off" placeholder="0" value={values[s] ?? ''} className="w-40 text-right tabular-nums"
                  onChange={e => setValues(v => ({ ...v, [s]: formatTypedAmount(e.target.value, 0) }))} />
              </label>
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <Input aria-label="New source" placeholder="New source" value={name} maxLength={40} onChange={e => setName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); addSource() } }} />
          <Button type="button" variant="outline" onClick={addSource}>Add</Button>
        </div>
        <p className="flex justify-between text-sm text-text-secondary">Total <strong className="tabular-nums text-text-primary">{fullAmount(total)}</strong></p>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <Button type="button" className="h-11 w-full" disabled={busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save month'}</Button>
      </div>
    </BottomSheet>
  )
}
