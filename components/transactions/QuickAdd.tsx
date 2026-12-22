'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { format, subDays } from 'date-fns'
import { toast } from 'sonner'
import { dateToIso, parseQuickAdd, type QuickAddCategory, type QuickAddResult } from '@/lib/quick-add'
import { buildHistoryModel, type NoteHistoryRow } from '@/lib/quick-add-history'
import { formatAmount } from '@/lib/currency'
import { haptic } from '@/lib/haptics'
import type { TransactionWithRelations, Wallet } from '@/types'

interface QuickAddProps {
  wallets: Wallet[]
  onSaved: (tx: TransactionWithRelations) => void
  onUndone: (id: string) => void
}

function dateLabel(day: string): string {
  const now = new Date()
  if (day === format(now, 'yyyy-MM-dd')) return 'Today'
  if (day === format(subDays(now, 1), 'yyyy-MM-dd')) return 'Yesterday'
  return format(new Date(`${day}T12:00:00`), 'MMM d, yyyy')
}

export function QuickAdd({ wallets, onSaved, onUndone }: QuickAddProps) {
  const [text, setText] = useState('')
  const [categories, setCategories] = useState<QuickAddCategory[]>([])
  const [categoriesFailed, setCategoriesFailed] = useState(false)
  // null = the history is still loading; [] = loaded, nothing learned (or failed).
  const [historyRows, setHistoryRows] = useState<NoteHistoryRow[] | null>(null)
  const [hint, setHint] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const inFlight = useRef(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let cancelled = false
    fetch('/api/categories')
      .then((r) => {
        if (!r.ok) throw new Error('failed')
        return r.json()
      })
      .then((d: unknown) => {
        if (!cancelled && Array.isArray(d)) setCategories(d)
      })
      .catch(() => {
        if (!cancelled) setCategoriesFailed(true)
      })
    fetch('/api/transactions/note-history')
      .then((r) => {
        if (!r.ok) throw new Error('failed')
        return r.json()
      })
      .then((d: unknown) => {
        if (!cancelled) setHistoryRows(Array.isArray(d) ? d : [])
      })
      .catch(() => {
        // Suggestions are optional — Quick add keeps working without them.
        if (!cancelled) setHistoryRows([])
      })
    return () => {
      cancelled = true
    }
  }, [])

  // The app icon's "Add expense" shortcut opens /dashboard?quick=1.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('quick')) inputRef.current?.focus()
  }, [])

  const historyModel = useMemo(
    () => (historyRows === null ? undefined : buildHistoryModel(historyRows)),
    [historyRows]
  )

  const parsed: QuickAddResult = useMemo(
    () => parseQuickAdd(text, { wallets, categories, history: historyModel }),
    [text, wallets, categories, historyModel]
  )

  const wallet = parsed.walletId ? wallets.find((w) => w.id === parsed.walletId) : undefined
  const category = parsed.categoryId ? categories.find((c) => c.id === parsed.categoryId) : undefined
  const currency = wallet?.currency ?? 'VND'
  const categoriesLabel = categoriesFailed
    ? 'Categories unavailable'
    : categories.length === 0
      ? 'Loading categories…'
      : 'Uncategorized'

  // Fire-and-forget history reload after a save or undo — the input never
  // blocks on it, and a failure just keeps the current model.
  async function refreshHistory() {
    try {
      const res = await fetch('/api/transactions/note-history')
      if (!res.ok) return
      const d: unknown = await res.json()
      if (Array.isArray(d)) setHistoryRows(d)
    } catch {
      // Best-effort only.
    }
  }

  async function undo(id: string) {
    try {
      const res = await fetch(`/api/transactions/${id}`, { method: 'DELETE' })
      if (!res.ok) {
        toast.error('Could not undo')
        return
      }
      onUndone(id)
      void refreshHistory()
    } catch {
      toast.error('Could not undo')
    }
  }

  async function submit() {
    if (inFlight.current) return
    if (historyRows === null) {
      setHint('Loading suggestions…')
      return
    }
    if (parsed.amount <= 0) {
      setHint('Type an amount first, e.g. 35k or 1.2tr')
      return
    }
    if (!parsed.walletId) {
      setHint('Add a wallet first in Settings')
      return
    }
    if (!parsed.categoryId) {
      setHint(categories.length === 0 ? (categoriesFailed ? 'Could not load categories' : 'Loading categories…') : 'No category available')
      return
    }
    inFlight.current = true
    setSubmitting(true)
    setError(null)
    setHint(null)
    try {
      const res = await fetch('/api/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          walletId: parsed.walletId,
          categoryId: parsed.categoryId,
          type: parsed.type,
          amount: parsed.amount,
          currency,
          exchangeRate: null,
          convertedAmount: parsed.amount,
          date: dateToIso(parsed.date),
          note: parsed.note || null,
          photos: [],
          withPeople: [],
          labelIds: [],
        }),
      })
      if (!res.ok) {
        setError('Could not save. Check your connection and try again.')
        return
      }
      const tx: TransactionWithRelations = await res.json()
      setText('')
      haptic()
      onSaved(tx)
      void refreshHistory()
      const label = dateLabel(parsed.date)
      const when = label === 'Today' ? '' : ` · ${label}`
      toast.success(
        `Saved ${parsed.type === 'INCOME' ? '+' : '-'}${formatAmount(parsed.amount, currency)} · ${category?.name ?? 'Transaction'} · ${wallet?.name ?? ''}${when}`,
        { action: { label: 'Undo', onClick: () => void undo(tx.id) } }
      )
      inputRef.current?.focus()
    } catch {
      setError('Could not save. Check your connection and try again.')
    } finally {
      inFlight.current = false
      setSubmitting(false)
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
      aria-busy={submitting}
      className="bg-surface rounded-[var(--radius-lg)] shadow-[var(--shadow-card)] p-3 space-y-1.5"
    >
      <label htmlFor="quick-add-input" className="block text-[11px] font-medium text-text-secondary uppercase tracking-wide">
        Quick add
      </label>
      <input
        id="quick-add-input"
        ref={inputRef}
        type="text"
        value={text}
        placeholder="Quick add: 35k cafe, 1.2tr xăng mbbank hôm qua"
        autoComplete="off"
        enterKeyHint="done"
        onChange={(e) => {
          setText(e.target.value)
          setHint(null)
          setError(null)
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return
          // Don't submit mid-composition — on Vietnamese keyboards Enter first
          // confirms the IME suggestion.
          if (e.nativeEvent.isComposing) return
          e.preventDefault()
          void submit()
        }}
        className="w-full bg-surface-2 border border-hairline rounded-[var(--radius-md)] px-3 py-2 text-sm text-text-primary outline-none focus:border-primary placeholder:text-text-secondary/70"
      />
      {text.trim() !== '' && (
        <p aria-live="polite" className="text-xs text-text-secondary truncate">
          {parsed.amount > 0 ? (
            <span className={`font-semibold ${parsed.type === 'INCOME' ? 'text-success' : 'text-danger'}`}>
              {parsed.type === 'INCOME' ? '+' : '-'}
              {formatAmount(parsed.amount, currency)}
            </span>
          ) : (
            <span className="text-danger">No amount yet</span>
          )}
          {' · '}
          {category?.name ?? categoriesLabel}
          {' · '}
          {wallet?.name ?? 'No wallet'}
          {' · '}
          {dateLabel(parsed.date)}
          {parsed.note ? ` · "${parsed.note}"` : ''}
        </p>
      )}
      {hint && <p className="text-xs text-danger">{hint}</p>}
      {error && <p className="text-xs text-danger">{error}</p>}
    </form>
  )
}
