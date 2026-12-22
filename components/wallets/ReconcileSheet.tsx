'use client'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import type { Wallet } from '@/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { BottomSheet } from '@/components/shared/BottomSheet'
import { formatAmount } from '@/lib/currency'
import { currencyDecimals, formatTypedAmount, typedAmountToCents } from '@/lib/amount-input'
import { defaultReconcileMode, reconcileEntry, type ReconcileMode } from '@/lib/settle'

interface Row { typed: string; negative: boolean; mode: ReconcileMode }

/** Type the real balance of any wallet; blank ones are left alone. */
export function ReconcileSheet({
  open, onClose, wallets, onDone,
}: { open: boolean; onClose: () => void; wallets: Wallet[]; onDone: () => void }) {
  const [rows, setRows] = useState<Record<string, Row>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    setRows(Object.fromEntries(wallets.map(w => [w.id, {
      typed: '', negative: w.currentBalance < 0, mode: defaultReconcileMode(w.purpose),
    }])))
    setError('')
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps

  const set = (id: string, patch: Partial<Row>) => setRows(prev => ({ ...prev, [id]: { ...prev[id], ...patch } }))

  const items = wallets.flatMap(w => {
    const row = rows[w.id]
    if (!row || row.typed === '') return []
    const actual = typedAmountToCents(row.typed) * (row.negative ? -1 : 1)
    const entry = reconcileEntry(w.currentBalance, actual)
    return entry ? [{ wallet: w, actual, entry, mode: row.mode }] : []
  })

  async function save() {
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/wallets/reconcile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: items.map(i => ({ walletId: i.wallet.id, seen: Math.round(i.wallet.currentBalance), actual: i.actual, mode: i.mode })),
        }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(data?.error ?? 'Could not reconcile')
      toast.success(`${data.changed} wallet${data.changed === 1 ? '' : 's'} updated`)
      onDone()
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not reconcile')
    } finally {
      setBusy(false)
    }
  }

  return (
    <BottomSheet open={open} onClose={onClose} title="Reconcile balances">
      <p className="mb-4 text-sm text-text-secondary">Type the real balance. Leave a wallet blank to skip it.</p>
      <ul className="space-y-4">
        {wallets.map(w => {
          const row = rows[w.id]
          if (!row) return null
          const item = items.find(i => i.wallet.id === w.id)
          return (
            <li key={w.id}>
              <label htmlFor={`rec-${w.id}`} className="mb-1 flex items-center justify-between gap-2 text-sm">
                <span className="flex min-w-0 items-center gap-1.5 font-medium text-text-primary">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: w.color }} />
                  <span className="truncate">{w.name}</span>
                </span>
                <span className="shrink-0 text-xs tabular-nums text-text-secondary">App: {formatAmount(w.currentBalance, w.currency)}</span>
              </label>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => set(w.id, { negative: !row.negative })}
                  aria-label={`${w.name} balance is ${row.negative ? 'negative' : 'positive'}, tap to switch`}
                  className={`w-9 shrink-0 rounded-[var(--radius-md)] border font-semibold ${row.negative ? 'border-danger text-danger' : 'border-hairline text-text-secondary'}`}
                >
                  {row.negative ? '−' : '+'}
                </button>
                <Input
                  id={`rec-${w.id}`}
                  inputMode={currencyDecimals(w.currency) === 0 ? 'numeric' : 'decimal'}
                  autoComplete="off"
                  placeholder="Real balance"
                  value={row.typed}
                  onChange={e => set(w.id, { typed: formatTypedAmount(e.target.value, currencyDecimals(w.currency)) })}
                  className="bg-surface-2 border-hairline tabular-nums"
                />
              </div>
              {item && (
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                  <span className={`mr-1 font-semibold tabular-nums ${item.entry.diff > 0 ? 'text-success' : 'text-danger'}`}>
                    {item.entry.diff > 0 ? '+' : '-'}{formatAmount(item.entry.amount, w.currency)}
                  </span>
                  {([['RECORD', item.entry.diff > 0 ? 'Record as income' : 'Record as expense'], ['ADJUST', 'Only fix the balance']] as const).map(([mode, label]) => (
                    <button
                      key={mode} type="button" aria-pressed={row.mode === mode} onClick={() => set(w.id, { mode })}
                      className={`rounded-[var(--radius-pill)] border px-2.5 py-1 font-medium ${row.mode === mode ? 'border-primary bg-primary text-white' : 'border-hairline text-text-secondary'}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {error && <p className="mt-3 text-sm text-danger">{error}</p>}
      <Button onClick={save} disabled={busy || items.length === 0} className="mt-5 w-full">
        {busy ? 'Saving…' : items.length === 0 ? 'Nothing to change' : `Update ${items.length} wallet${items.length === 1 ? '' : 's'}`}
      </Button>
    </BottomSheet>
  )
}
