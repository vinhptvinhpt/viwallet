'use client'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Pin, X } from 'lucide-react'
import type { Favorite } from '@/lib/favorites'
import { formatAmount } from '@/lib/currency'
import { haptic } from '@/lib/haptics'
import type { TransactionWithRelations } from '@/types'

/** 3500000 → "35k", 120000000 → "1.2tr" (minor units). */
export function shortVnd(minor: number, currency: string) {
  const n = minor / 100
  if (currency !== 'VND' || n % 1000 !== 0) return formatAmount(minor, currency)
  return n >= 1_000_000 && n % 100_000 === 0 ? `${n / 1_000_000}tr` : `${n / 1000}k`
}

/** One-tap transactions under Quick add: pinned ones, then the user's own habits. */
export function FavoriteChips({ onSaved, onUndone }: { onSaved: (tx: TransactionWithRelations) => void; onUndone: (id: string) => void }) {
  const [items, setItems] = useState<Favorite[]>([])
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const inFlight = useRef(false)

  useEffect(() => {
    let off = false
    fetch('/api/favorites')
      .then(r => (r.ok ? r.json() : []))
      .then(d => { if (!off && Array.isArray(d)) setItems(d) })
      .catch(() => {}) // optional: Quick add works without them
    return () => { off = true }
  }, [])

  async function undo(id: string) {
    const res = await fetch(`/api/transactions/${id}`, { method: 'DELETE' }).catch(() => null)
    if (res?.ok) onUndone(id)
    else toast.error('Could not undo')
  }

  async function add(f: Favorite) {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(f.key)
    try {
      const res = await fetch('/api/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          walletId: f.walletId, categoryId: f.categoryId, type: f.type, amount: f.amount, currency: f.currency,
          convertedAmount: f.amount, date: new Date().toISOString(), note: f.note || null,
        }),
      })
      if (!res.ok) throw new Error()
      const tx = await res.json()
      if (!tx.id) { toast.success('Saved offline. It will sync later.'); return }
      haptic()
      onSaved(tx)
      toast.success(`Saved ${f.label} · ${f.type === 'INCOME' ? '+' : '-'}${formatAmount(f.amount, f.currency)}`, {
        action: { label: 'Undo', onClick: () => void undo(tx.id) },
      })
    } catch {
      toast.error('Could not save. Check your connection.')
    } finally {
      inFlight.current = false
      setBusy(null)
    }
  }

  async function setState(f: Favorite, state: 'pin' | 'hide' | 'auto') {
    const res = await fetch('/api/favorites', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: f.type, amount: f.amount, categoryId: f.categoryId, walletId: f.walletId, note: f.note, state }),
    }).catch(() => null)
    if (!res?.ok) { toast.error('Could not update'); return }
    setItems(await res.json())
    if (state === 'hide') toast(`${f.label} hidden`, { action: { label: 'Undo', onClick: () => void setState(f, f.pinned ? 'pin' : 'auto') } })
  }

  if (items.length === 0) return null
  const chip = 'flex items-center gap-1.5 rounded-[var(--radius-pill)] border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-text-primary'
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5" aria-label="Frequent transactions">
      {items.map(f => editing ? (
        <span key={f.key} className={chip}>
          {f.label} {shortVnd(f.amount, f.currency)}
          <button type="button" aria-pressed={f.pinned} aria-label={`${f.pinned ? 'Unpin' : 'Pin'} ${f.label}`}
            onClick={() => setState(f, f.pinned ? 'auto' : 'pin')} className={`p-1 ${f.pinned ? 'text-primary' : 'text-text-secondary'}`}>
            <Pin size={14} fill={f.pinned ? 'currentColor' : 'none'} />
          </button>
          <button type="button" aria-label={`Hide ${f.label}`} onClick={() => setState(f, 'hide')} className="p-1 text-text-secondary hover:text-danger">
            <X size={14} />
          </button>
        </span>
      ) : (
        <button key={f.key} type="button" disabled={busy !== null} onClick={() => add(f)}
          className={`${chip} transition-transform active:scale-95 disabled:opacity-50`}>
          {f.label}
          <span className={`tabular-nums ${f.type === 'INCOME' ? 'text-success' : 'text-text-secondary'}`}>
            {f.type === 'INCOME' ? '+' : ''}{shortVnd(f.amount, f.currency)}
          </span>
        </button>
      ))}
      <button type="button" onClick={() => setEditing(e => !e)} className="px-2 py-1.5 text-xs font-medium text-primary">
        {editing ? 'Done' : 'Edit'}
      </button>
    </div>
  )
}
