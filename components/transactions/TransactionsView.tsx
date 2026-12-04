'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Plus, Search, SlidersHorizontal, X, Wallet as WalletIcon } from 'lucide-react'
import { format } from 'date-fns'
import { useRouter } from 'next/navigation'
import { motion, AnimatePresence } from 'motion/react'
import { TransactionRow } from '@/components/transactions/TransactionRow'
import { TransactionModal } from '@/components/transactions/TransactionModal'
import { QuickAdd } from '@/components/transactions/QuickAdd'
import { FilterPanel } from '@/components/transactions/FilterPanel'
import Skeleton from '@/components/ui/Skeleton'
import EmptyState from '@/components/shared/EmptyState'
import { formatAmount } from '@/lib/currency'
import {
  EMPTY_FILTERS, countActiveFilters, filtersToParams, periodLabel, shiftMonth, type TxFilters,
} from '@/lib/txn-query'
import type { CategoryWithUsage, LabelRef, TransactionWithRelations, Wallet } from '@/types'

const PAGE = 50
const BASE_CURRENCY = 'VND'

interface Stats { count: number; income: number; expense: number }

function TransactionSkeleton() {
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <Skeleton className="w-10 h-10 rounded-[var(--radius-md)] shrink-0" />
      <div className="flex-1 space-y-1.5">
        <Skeleton className="h-3.5 w-24" />
        <Skeleton className="h-3 w-16" />
      </div>
      <Skeleton className="h-4 w-16" />
    </div>
  )
}

export interface TransactionsViewProps {
  initialTransactions: TransactionWithRelations[]
  initialWallets: Wallet[]
}

export function TransactionsView({ initialTransactions, initialWallets }: TransactionsViewProps) {
  const router = useRouter()
  const [transactions, setTransactions] = useState<TransactionWithRelations[]>(initialTransactions)
  const [wallets, setWallets] = useState<Wallet[]>(initialWallets)
  const [categories, setCategories] = useState<CategoryWithUsage[]>([])
  const [labels, setLabels] = useState<LabelRef[]>([])
  const [filters, setFilters] = useState<TxFilters>(EMPTY_FILTERS)
  const [stats, setStats] = useState<Stats | null>(null)
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(initialTransactions.length >= PAGE)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [modal, setModal] = useState<{ tx: TransactionWithRelations | null } | null>(null)

  const params = useMemo(() => new URLSearchParams(filtersToParams(filters)).toString(), [filters])
  const firstLoad = useRef(true)

  const refreshWallets = useCallback(async () => {
    try {
      const ws = await fetch('/api/wallets').then(r => r.json())
      if (Array.isArray(ws)) { setWallets(ws); return ws as Wallet[] }
    } catch {}
    return null
  }, [])

  useEffect(() => {
    // The router may serve this page from its cache, so wallets created elsewhere can be missing.
    refreshWallets()
    fetch('/api/categories').then(r => r.json()).then(d => { if (Array.isArray(d)) setCategories(d) }).catch(() => {})
    fetch('/api/labels').then(r => r.json()).then(d => { if (Array.isArray(d)) setLabels(d) }).catch(() => {})
  }, [refreshWallets])

  // Filters apply as soon as they change; a short debounce keeps typing from firing a request per key.
  useEffect(() => {
    const ctrl = new AbortController()
    const skipList = firstLoad.current && params === ''
    firstLoad.current = false
    const t = setTimeout(async () => {
      if (!skipList) setLoading(true)
      try {
        const [list, s] = await Promise.all([
          skipList ? null : fetch(`/api/transactions?${params}${params ? '&' : ''}limit=${PAGE}`, { signal: ctrl.signal }).then(r => r.json()),
          fetch(`/api/transactions/stats?${params}`, { signal: ctrl.signal }).then(r => r.json()),
        ])
        if (Array.isArray(list)) { setTransactions(list); setHasMore(list.length >= PAGE) }
        if (s && typeof s.count === 'number') setStats(s)
      } catch {
        // aborted or offline: keep what is on screen
      } finally {
        if (!ctrl.signal.aborted) setLoading(false)
      }
    }, 250)
    return () => { clearTimeout(t); ctrl.abort() }
  }, [params])

  async function loadMore() {
    setLoadingMore(true)
    try {
      const more = await fetch(`/api/transactions?${params}${params ? '&' : ''}limit=${PAGE}&offset=${transactions.length}`).then(r => r.json())
      if (Array.isArray(more)) {
        setTransactions(prev => [...prev, ...more.filter((m: TransactionWithRelations) => !prev.some(p => p.id === m.id))])
        setHasMore(more.length >= PAGE)
      }
    } finally {
      setLoadingMore(false)
    }
  }

  async function openAdd() {
    if (wallets.length === 0) await refreshWallets()
    setModal({ tx: null })
  }

  function handleSave(tx: TransactionWithRelations) {
    setTransactions(prev => {
      if (prev.some(p => p.id === tx.id)) return prev.map(p => (p.id === tx.id ? tx : p))
      // Insert in date order (desc) so a backdated entry lands in the correct day group.
      const at = prev.findIndex(p => new Date(p.date).getTime() < new Date(tx.date).getTime())
      if (at === -1) {
        // Older than every loaded row while more pages exist: appending would
        // shift loadMore's offset — leave the row for Load more to fetch.
        return hasMore ? prev : [...prev, tx]
      }
      return [...prev.slice(0, at), tx, ...prev.slice(at)]
    })
    refreshAfterWrite()
  }

  function handleDelete(id: string) {
    setTransactions(prev => prev.filter(p => p.id !== id))
    refreshAfterWrite()
  }

  function refreshAfterWrite() {
    // Drop cached server-rendered pages (dashboard balances, budgets…) so other screens show the new data.
    router.refresh()
    refreshWallets()
    fetch(`/api/transactions/stats?${params}`).then(r => r.json()).then(s => { if (typeof s?.count === 'number') setStats(s) }).catch(() => {})
  }

  const grouped = useMemo(() => {
    const days: { day: string; txs: TransactionWithRelations[]; net: number }[] = []
    for (const tx of transactions) {
      const day = format(new Date(tx.date), 'yyyy-MM-dd')
      let g = days[days.length - 1]
      if (!g || g.day !== day) { g = { day, txs: [], net: 0 }; days.push(g) }
      g.txs.push(tx)
      g.net += tx.type === 'INCOME' ? tx.convertedAmount : -tx.convertedAmount
    }
    return days
  }, [transactions])

  const activeCount = countActiveFilters(filters)
  const hasAnyFilter = activeCount > 0 || filters.q.trim() !== ''
  const step = (delta: number) => setFilters(f => ({ ...f, ...shiftMonth(f.from, f.to, delta) }))

  // Removable chips summarising the active filters (shown where the panel is hidden).
  const chips: { key: string; label: string; clear: () => void }[] = []
  if (filters.type) chips.push({ key: 'type', label: filters.type === 'INCOME' ? 'Income' : 'Expense', clear: () => setFilters(f => ({ ...f, type: '' })) })
  for (const id of filters.walletIds) {
    chips.push({ key: `w${id}`, label: wallets.find(w => w.id === id)?.name ?? 'Wallet', clear: () => setFilters(f => ({ ...f, walletIds: f.walletIds.filter(x => x !== id) })) })
  }
  if (filters.categoryIds.length) {
    const one = filters.categoryIds.length === 1 ? categories.find(c => c.id === filters.categoryIds[0])?.name : null
    chips.push({ key: 'cat', label: one ?? `${filters.categoryIds.length} categories`, clear: () => setFilters(f => ({ ...f, categoryIds: [] })) })
  }
  for (const id of filters.labelIds) {
    chips.push({ key: `l${id}`, label: `#${labels.find(l => l.id === id)?.name ?? 'label'}`, clear: () => setFilters(f => ({ ...f, labelIds: f.labelIds.filter(x => x !== id) })) })
  }
  if (filters.minAmount || filters.maxAmount) {
    chips.push({ key: 'amt', label: `${filters.minAmount || '0'} – ${filters.maxAmount || '∞'}`, clear: () => setFilters(f => ({ ...f, minAmount: '', maxAmount: '' })) })
  }

  const panel = (
    <FilterPanel filters={filters} onChange={setFilters} wallets={wallets} categories={categories} labels={labels} />
  )

  return (
    <div className="max-w-6xl mx-auto px-4 lg:px-6 pt-6 pb-32 lg:grid lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-6">
      {/* ── Filters, always visible on desktop ── */}
      <aside className="hidden lg:block sticky top-6 self-start max-h-[calc(100dvh-3rem)] overflow-y-auto bg-surface rounded-[var(--radius-lg)] shadow-[var(--shadow-card)] p-4">
        {panel}
      </aside>

      <div className="min-w-0">
        <h1 className="text-2xl font-bold text-text-primary mb-4">Transactions</h1>

        <div className="mb-3">
          <QuickAdd wallets={wallets} onSaved={handleSave} onUndone={handleDelete} />
        </div>

        <div className="flex gap-2 mb-3">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary" />
            <input
              placeholder="Search notes or categories…"
              value={filters.q}
              onChange={e => setFilters(f => ({ ...f, q: e.target.value }))}
              className="w-full bg-surface-2 border border-hairline rounded-full pl-9 pr-8 py-2 text-sm text-text-primary outline-none focus:border-primary placeholder:text-text-secondary/70"
            />
            {filters.q && (
              <button type="button" aria-label="Clear search" onClick={() => setFilters(f => ({ ...f, q: '' }))}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-text-secondary hover:text-text-primary">
                <X size={14} />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            className="lg:hidden relative flex items-center gap-1.5 px-3 bg-surface-2 border border-hairline rounded-full text-sm font-medium text-text-primary"
          >
            <SlidersHorizontal size={15} />
            Filters
            {activeCount > 0 && (
              <span className="min-w-5 h-5 px-1 rounded-full bg-primary text-white text-[11px] leading-5 text-center">{activeCount}</span>
            )}
          </button>
        </div>

        {/* ── Period + summary ── */}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-1 bg-surface rounded-full border border-hairline p-0.5">
            <button type="button" aria-label="Previous month" onClick={() => step(-1)}
              className="p-1.5 rounded-full text-text-secondary hover:text-text-primary hover:bg-surface-2">
              <ChevronLeft size={16} />
            </button>
            <span className="min-w-[8.5rem] text-center text-sm font-semibold text-text-primary">
              {periodLabel(filters.from, filters.to)}
            </span>
            <button type="button" aria-label="Next month" onClick={() => step(1)}
              className="p-1.5 rounded-full text-text-secondary hover:text-text-primary hover:bg-surface-2">
              <ChevronRight size={16} />
            </button>
          </div>
          {stats && (
            <div className="flex items-center gap-3 text-xs tabular-nums">
              <span className="text-text-secondary">{stats.count.toLocaleString('en-US')} {stats.count === 1 ? 'record' : 'records'}</span>
              <span className="text-success font-semibold">+{formatAmount(stats.income, BASE_CURRENCY)}</span>
              <span className="text-danger font-semibold">-{formatAmount(stats.expense, BASE_CURRENCY)}</span>
            </div>
          )}
        </div>

        {chips.length > 0 && (
          <div className="lg:hidden flex flex-wrap gap-1.5 mb-3">
            {chips.map(c => (
              <span key={c.key} className="flex items-center gap-1 pl-2.5 pr-1.5 py-1 bg-primary/10 text-primary text-xs font-medium rounded-full">
                {c.label}
                <button type="button" onClick={c.clear} aria-label={`Remove ${c.label}`} className="hover:text-primary/70">
                  <X size={13} />
                </button>
              </span>
            ))}
          </div>
        )}

        {/* ── List ── */}
        {loading && transactions.length === 0 ? (
          <div className="bg-surface rounded-[var(--radius-lg)] shadow-[var(--shadow-card)] overflow-hidden divide-y divide-[var(--color-border-hairline)]">
            {[...Array(5)].map((_, i) => <TransactionSkeleton key={i} />)}
          </div>
        ) : transactions.length === 0 ? (
          <EmptyState
            icon={WalletIcon}
            title={hasAnyFilter ? 'No matching transactions' : 'No transactions yet'}
            subtitle={hasAnyFilter ? 'Try adjusting your filters.' : 'Tap + to record your first transaction.'}
          />
        ) : (
          <div className={`transition-opacity ${loading ? 'opacity-50' : ''}`}>
            {grouped.map(({ day, txs, net }) => (
              <div key={day}>
                <div className="flex items-center justify-between px-1 py-2">
                  <p className="text-xs text-text-secondary font-semibold uppercase tracking-wide">
                    {format(new Date(`${day}T00:00:00`), 'EEEE, MMM d')}
                  </p>
                  <p className={`text-xs font-semibold tabular-nums ${net >= 0 ? 'text-success' : 'text-text-secondary'}`}>
                    {net >= 0 ? '+' : '-'}{formatAmount(Math.abs(net), BASE_CURRENCY)}
                  </p>
                </div>
                <div className="bg-surface rounded-[var(--radius-lg)] shadow-[var(--shadow-card)] mb-3 overflow-hidden divide-y divide-[var(--color-border-hairline)]">
                  {txs.map(tx => (
                    <TransactionRow key={tx.id} tx={tx} onClick={t => setModal({ tx: t })} />
                  ))}
                </div>
              </div>
            ))}
            {hasMore && (
              <button
                type="button"
                onClick={loadMore}
                disabled={loadingMore}
                className="w-full py-2.5 text-sm font-medium text-primary bg-surface rounded-[var(--radius-lg)] shadow-[var(--shadow-card)] hover:bg-surface-2 disabled:opacity-60"
              >
                {loadingMore ? 'Loading…' : 'Load more'}
              </button>
            )}
          </div>
        )}
      </div>

      {/* ── FAB ── */}
      <motion.button
        onClick={openAdd}
        className="fixed bottom-24 right-6 lg:bottom-8 w-14 h-14 bg-primary text-white rounded-full flex items-center justify-center shadow-[var(--shadow-elevated)] z-40"
        whileTap={{ scale: 0.92 }}
        whileHover={{ scale: 1.06 }}
        transition={{ type: 'spring', stiffness: 400, damping: 20 }}
        aria-label="Add transaction"
      >
        <Plus size={24} />
      </motion.button>

      {/* ── Add / edit modal ── */}
      {modal && (
        wallets.length > 0 ? (
          <TransactionModal
            key={modal.tx?.id ?? 'new'}
            open
            onClose={() => setModal(null)}
            onSave={handleSave}
            onDelete={handleDelete}
            wallets={wallets}
            transaction={modal.tx}
          />
        ) : (
          <p className="fixed bottom-32 left-1/2 -translate-x-1/2 bg-surface text-sm px-4 py-2 rounded-full border border-white/10 text-text-primary z-50">
            Add a wallet first in Settings
          </p>
        )
      )}

      {/* ── Mobile filter sheet (same panel, applies instantly) ── */}
      <AnimatePresence>
        {sheetOpen && (
          <>
            <motion.div className="lg:hidden fixed inset-0 bg-black/40 z-40"
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={() => setSheetOpen(false)} />
            <motion.div
              role="dialog" aria-modal="true" aria-label="Filters"
              className="lg:hidden fixed inset-x-0 bottom-0 z-50 bg-surface rounded-t-[var(--radius-lg)] max-h-[85dvh] flex flex-col"
              initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 320, damping: 32 }}
            >
              <div className="overflow-y-auto p-4">{panel}</div>
              <div className="p-3 border-t border-hairline pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
                <button type="button" onClick={() => setSheetOpen(false)}
                  className="w-full py-2.5 rounded-full bg-primary text-white text-sm font-semibold">
                  Show {stats ? stats.count.toLocaleString('en-US') : ''} results
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  )
}
