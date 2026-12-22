'use client'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { AmountInput } from '@/components/shared/AmountInput'
import { BottomSheet } from '@/components/shared/BottomSheet'
import { formatAmount } from '@/lib/currency'
import { interestOf, isoDay } from '@/lib/deposits'
import { bankChoices, type BankWallet, type Deposit } from './types'

const vnd = (n: number) => formatAmount(n, 'VND')

function localToday() {
  const n = new Date()
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`
}

/** Settles a deposit with the amount the bank really paid. */
export function SettleSheet({
  deposit, renew, wallets, onClose, onSettled,
}: {
  deposit: Deposit | null
  /** Settling as the first step of a renewal. */
  renew: boolean
  wallets: BankWallet[]
  onClose: () => void
  onSettled: (closed: Deposit, received: number, day: string) => void
}) {
  const [received, setReceived] = useState(0)
  const [walletId, setWalletId] = useState<string | null>(null)
  const [day, setDay] = useState('')
  const [record, setRecord] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!deposit) return
    const today = localToday()
    const due = isoDay(deposit.maturityDate)
    setReceived(deposit.principal + interestOf(deposit))
    setWalletId(deposit.walletId)
    setDay(due < today ? due : today)
    setRecord(true)
    setError('')
  }, [deposit])

  if (!deposit) return <BottomSheet open={false} onClose={onClose} title="Settle deposit">{null}</BottomSheet>

  const expected = deposit.principal + interestOf(deposit)
  const diff = received - expected
  const interest = received - deposit.principal
  const wallet = wallets.find(w => w.id === walletId)
  const moves = !!deposit.walletId && !!walletId && deposit.walletId !== walletId
  const valid = !!wallet && !!day && interest >= 0

  async function settle() {
    if (!valid || !deposit) return
    setBusy(true)
    setError('')
    try {
      const res = await fetch(`/api/deposits/${deposit.id}/settle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ received, walletId, day, record }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(data?.error ?? 'Could not settle')
      onSettled(data, received, day)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not settle')
    } finally {
      setBusy(false)
    }
  }

  return (
    <BottomSheet open onClose={onClose} title={renew ? 'Settle, then renew' : 'Settle deposit'}>
      <p className="mb-3 text-sm text-text-secondary">
        <span className="font-medium text-text-primary">{deposit.bank} · {deposit.name}</span>
        {' '}· principal {vnd(deposit.principal)}
      </p>

      <AmountInput value={received} onChange={setReceived} currency="VND" label="Amount received" />
      <p className="mt-1 text-xs tabular-nums text-text-secondary" aria-live="polite">
        Expected {vnd(expected)}
        {diff !== 0 && (
          <span className={diff > 0 ? 'text-success' : 'text-danger'}> · {diff > 0 ? '+' : '-'}{vnd(Math.abs(diff))}</span>
        )}
      </p>
      {interest < 0 && <p className="mt-1 text-xs text-danger">This is less than the principal.</p>}

      <p className="mb-1.5 mt-4 text-xs text-text-secondary" id="settle-wallet">Paid into</p>
      <div role="radiogroup" aria-labelledby="settle-wallet" className="flex flex-wrap gap-1.5">
        {bankChoices(wallets).map(w => {
          const on = w.id === walletId
          return (
            <button
              key={w.id} type="button" role="radio" aria-checked={on} onClick={() => setWalletId(w.id)}
              className={`flex items-center gap-1.5 rounded-[var(--radius-pill)] border px-3 py-1.5 text-sm font-medium transition-colors ${
                on ? 'text-white' : 'border-hairline text-text-secondary hover:text-text-primary'
              }`}
              style={on ? { background: w.color, borderColor: w.color } : undefined}
            >
              <span className="h-2 w-2 rounded-full" style={{ background: on ? '#fff' : w.color }} />
              {w.name}
            </button>
          )
        })}
      </div>

      <div className="mt-4">
        <label htmlFor="settle-day" className="mb-1 block text-xs text-text-secondary">Date</label>
        <Input id="settle-day" type="date" value={day} onChange={e => setDay(e.target.value)} className="bg-surface-2 border-hairline text-text-primary" />
      </div>

      <label className="mt-4 flex items-start gap-2 text-sm text-text-primary">
        <input type="checkbox" checked={record} onChange={e => setRecord(e.target.checked)} className="mt-0.5 accent-[var(--color-primary)]" />
        <span>
          Update my wallets
          <span className="block text-xs text-text-secondary">
            {!record
              ? 'Only marks the deposit as settled. No balance changes.'
              : `Adds ${vnd(Math.max(0, interest))} of interest to ${wallet?.name ?? 'the wallet'} as income.${
                  moves ? ` Moves the ${vnd(deposit.principal)} principal there from ${deposit.bank}.` : ' The principal is already in its balance.'
                }`}
          </span>
        </span>
      </label>

      {error && <p className="mt-3 text-sm text-danger">{error}</p>}
      <Button onClick={settle} disabled={busy || !valid} className="mt-4 w-full">
        {busy ? 'Saving…' : renew ? 'Settle and continue' : 'Settle'}
      </Button>
    </BottomSheet>
  )
}
