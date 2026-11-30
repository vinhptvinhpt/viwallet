'use client'

import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import { Wallet } from '@/types'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AmountInput } from '@/components/shared/AmountInput'

interface WalletModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  wallet?: Wallet | null
  onSuccess?: () => void
}

type Purpose = 'SPENDING' | 'SAVINGS'
type WType = 'CASH' | 'CARD' | 'BANK' | 'EWALLET'

export const WALLET_COLORS = [
  '#0D47A1', '#2563EB', '#039BE5', '#00897B', '#43A047', '#7CB342',
  '#F9A825', '#FB8C00', '#E53935', '#AD1457', '#8E24AA', '#5E35B1',
  '#6D4C41', '#546E7A', '#212121',
]

const PURPOSES: { value: Purpose; label: string; hint: string }[] = [
  { value: 'SPENDING', label: 'Spending', hint: 'Day-to-day money' },
  { value: 'SAVINGS', label: 'Savings', hint: 'Money set aside' },
]

const TYPES: { value: WType; label: string }[] = [
  { value: 'CASH', label: 'Cash' },
  { value: 'BANK', label: 'Bank' },
  { value: 'CARD', label: 'Card' },
  { value: 'EWALLET', label: 'E-wallet' },
]

const segBtn = (active: boolean) =>
  `min-w-0 rounded-[var(--radius-md)] border px-2 py-2 text-sm font-medium transition-colors ${
    active ? 'border-primary bg-primary/10 text-primary' : 'border-hairline text-text-secondary hover:bg-surface-2'
  }`

export function WalletModal({ open, onOpenChange, wallet, onSuccess }: WalletModalProps) {
  const [name, setName] = useState('')
  const [currency, setCurrency] = useState('VND')
  const [color, setColor] = useState(WALLET_COLORS[1])
  const [purpose, setPurpose] = useState<Purpose>('SPENDING')
  const [type, setType] = useState<WType>('CASH')
  const [balance, setBalance] = useState(0) // magnitude, minor units
  const [negative, setNegative] = useState(false)
  const [excludeFromTotal, setExcludeFromTotal] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  // The dialog stays mounted, so reload the fields every time it opens.
  useEffect(() => {
    if (!open) return
    const bal = wallet?.currentBalance ?? 0
    setName(wallet?.name ?? '')
    setCurrency(wallet?.currency ?? 'VND')
    setColor(wallet?.color ?? WALLET_COLORS[1])
    setPurpose((wallet?.purpose as Purpose) ?? 'SPENDING')
    setType((wallet?.type as WType) ?? 'CASH')
    setBalance(Math.abs(Math.round(bal)))
    setNegative(bal < 0)
    setExcludeFromTotal(wallet?.excludeFromTotal ?? false)
    setError('')
  }, [open, wallet])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError('')
    const signed = negative ? -balance : balance
    try {
      const res = wallet
        ? await fetch(`/api/wallets/${wallet.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, color, purpose, type, excludeFromTotal, currentBalance: signed }),
          })
        : await fetch('/api/wallets', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, currency: currency.toUpperCase(), color, purpose, type, excludeFromTotal, initialBalance: signed }),
          })
      if (!res.ok) {
        setError('Could not save the wallet. Check the fields and try again.')
        return
      }
      onOpenChange(false)
      onSuccess?.()
    } finally {
      setLoading(false)
    }
  }

  const isSelected = (c: string) => color.toLowerCase() === c.toLowerCase()

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto overflow-x-hidden sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{wallet ? 'Edit Wallet' : 'Add Wallet'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4 min-w-0">
          {/* Live preview of the dashboard tile */}
          <div
            className="rounded-[var(--radius-md)] px-4 py-3 text-white shadow-[var(--shadow-card)]"
            style={{ backgroundColor: color }}
          >
            <p className="text-sm font-semibold truncate">{name || 'Wallet name'}</p>
            <p className="text-xs opacity-80">{purpose === 'SAVINGS' ? 'Savings' : 'Spending'}</p>
          </div>

          <div className="flex gap-3">
            <div className="flex flex-col gap-1.5 flex-1 min-w-0">
              <Label htmlFor="wallet-name">Name</Label>
              <Input
                id="wallet-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Cash, MBBank"
                maxLength={50}
                required
              />
            </div>
            <div className="flex flex-col gap-1.5 w-20 shrink-0">
              <Label htmlFor="wallet-currency">Currency</Label>
              <Input
                id="wallet-currency"
                value={currency}
                onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                maxLength={3}
                minLength={3}
                disabled={!!wallet}
                title={wallet ? 'Currency cannot change once a wallet exists' : undefined}
                required
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label>Wallet group</Label>
            <div className="grid grid-cols-2 gap-2">
              {PURPOSES.map(p => (
                <button key={p.value} type="button" onClick={() => setPurpose(p.value)} className={segBtn(purpose === p.value)}>
                  {p.label}
                  <span className="block text-[11px] font-normal opacity-70">{p.hint}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label>Type</Label>
            <div className="grid grid-cols-4 gap-2">
              {TYPES.map(t => (
                <button key={t.value} type="button" onClick={() => setType(t.value)} className={segBtn(type === t.value)}>
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label>Color</Label>
            <div className="flex flex-wrap gap-2">
              {WALLET_COLORS.map(c => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className="w-8 h-8 rounded-full flex items-center justify-center transition-transform hover:scale-110"
                  style={{
                    backgroundColor: c,
                    boxShadow: isSelected(c) ? `0 0 0 2px var(--color-surface), 0 0 0 4px ${c}` : undefined,
                  }}
                  aria-label={`Color ${c}`}
                  aria-pressed={isSelected(c)}
                >
                  {isSelected(c) && <Check size={16} className="text-white" />}
                </button>
              ))}
              <label
                className="w-8 h-8 rounded-full border border-dashed border-hairline flex items-center justify-center text-sm text-text-secondary cursor-pointer overflow-hidden relative"
                title="Custom color"
                style={!WALLET_COLORS.some(isSelected) ? { backgroundColor: color, borderStyle: 'solid' } : undefined}
              >
                {WALLET_COLORS.some(isSelected) ? '+' : <Check size={16} className="text-white" />}
                <input
                  type="color"
                  value={color}
                  onChange={e => setColor(e.target.value)}
                  className="absolute inset-0 opacity-0 cursor-pointer"
                  aria-label="Custom color"
                />
              </label>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex gap-2 items-stretch">
              <button
                type="button"
                onClick={() => setNegative(n => !n)}
                className={`w-11 shrink-0 rounded-[var(--radius-md)] border text-lg font-semibold ${negative ? 'border-danger text-danger' : 'border-hairline text-text-secondary'}`}
                aria-label={negative ? 'Balance is negative' : 'Balance is positive'}
                title="Toggle negative balance (e.g. credit card debt)"
              >
                {negative ? '−' : '+'}
              </button>
              <div className="flex-1 min-w-0">
                <AmountInput value={balance} onChange={setBalance} currency={currency.length === 3 ? currency : 'VND'} label={wallet ? 'Current balance' : 'Starting balance'} />
              </div>
            </div>
            {wallet && (
              <p className="text-xs text-text-secondary">
                Changing this adjusts the wallet&apos;s opening balance. No transaction is recorded.
              </p>
            )}
          </div>

          <label className="flex items-center gap-2 text-sm text-text-primary">
            <input
              type="checkbox"
              checked={excludeFromTotal}
              onChange={e => setExcludeFromTotal(e.target.checked)}
              className="accent-[var(--color-primary)]"
            />
            Exclude from total balance
          </label>

          {error && <p className="text-sm text-danger">{error}</p>}

          <DialogFooter>
            <Button type="submit" disabled={loading}>
              {wallet ? 'Save' : 'Create'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
