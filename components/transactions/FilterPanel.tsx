'use client'
import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Check, ChevronDown, Search, X } from 'lucide-react'
import { buildCategoryItems } from '@/components/shared/CategoryPicker'
import { getCategoryIcon } from '@/components/shared/categoryIcon'
import { countActiveFilters, periodLabel, presetRange, type PeriodPreset, type TxFilters } from '@/lib/txn-query'
import { useAppReducedMotion } from '@/components/motion/useReducedMotion'
import type { CategoryWithUsage, LabelRef, Wallet } from '@/types'

interface FilterPanelProps {
  filters: TxFilters
  onChange: (next: TxFilters) => void
  wallets: Wallet[]
  categories: CategoryWithUsage[]
  labels: LabelRef[]
}

const TYPES: { value: TxFilters['type']; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'EXPENSE', label: 'Expense' },
  { value: 'INCOME', label: 'Income' },
]

const PRESETS: { value: PeriodPreset; label: string }[] = [
  { value: 'all', label: 'All time' },
  { value: 'thisMonth', label: 'This month' },
  { value: 'lastMonth', label: 'Last month' },
  { value: 'last30', label: 'Last 30 days' },
  { value: 'thisYear', label: 'This year' },
]

type SectionId = 'period' | 'wallets' | 'categories' | 'labels' | 'amount'

const field =
  'w-full min-w-0 bg-surface-2 border border-hairline rounded-[var(--radius-md)] px-3 py-1.5 text-sm text-text-primary outline-none focus:border-primary placeholder:text-text-secondary/60'

const chip = (active: boolean) =>
  `inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
    active ? 'bg-primary text-white border-primary' : 'bg-surface-2 text-text-primary border-hairline hover:border-primary/50'
  }`

/** One collapsible filter row: title + a summary of what's selected; only one is open at a time. */
function Section({
  title, summary, active, open, onToggle, onClear, children,
}: {
  title: string
  summary: string
  active: boolean
  open: boolean
  onToggle: () => void
  onClear?: () => void
  children: React.ReactNode
}) {
  const reduced = useAppReducedMotion()
  return (
    <section className="border-t border-hairline first:border-t-0">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-center gap-2 py-2.5 text-left"
        >
          <span className="text-xs font-semibold uppercase tracking-wide text-text-secondary">{title}</span>
          <span className={`ml-auto truncate text-xs ${active ? 'font-semibold text-primary' : 'text-text-secondary'}`}>{summary}</span>
          <ChevronDown size={14} className={`shrink-0 text-text-secondary transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
        </button>
        {onClear && (
          <button type="button" onClick={onClear} aria-label={`Clear ${title.toLowerCase()} filter`}
            className="shrink-0 rounded-full p-1 text-text-secondary hover:bg-surface-2 hover:text-text-primary">
            <X size={12} />
          </button>
        )}
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={reduced ? { duration: 0 } : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="space-y-2 pb-3">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  )
}

const groupDigits = (s: string) => {
  const digits = s.replace(/\D/g, '').replace(/^0+(?=\d)/, '')
  return digits ? Number(digits).toLocaleString('en-US') : ''
}

function pickSummary(names: string[], total: number, none = 'All') {
  if (names.length === 0 || names.length === total) return none
  return names.length <= 2 ? names.join(', ') : `${names.length} selected`
}

export function FilterPanel({ filters, onChange, wallets, categories, labels }: FilterPanelProps) {
  const [catQuery, setCatQuery] = useState('')
  const [open, setOpen] = useState<SectionId | null>('period')
  const toggleOpen = (id: SectionId) => setOpen(o => (o === id ? null : id))
  const set = (patch: Partial<TxFilters>) => onChange({ ...filters, ...patch })
  const toggle = (key: 'walletIds' | 'labelIds', id: string) => {
    const list = filters[key]
    set({ [key]: list.includes(id) ? list.filter(x => x !== id) : [...list, id] })
  }

  // Only categories of the chosen type; a parent row selects its whole group.
  const scoped = useMemo(
    () => (filters.type ? categories.filter(c => c.type === filters.type) : categories),
    [categories, filters.type]
  )
  const items = useMemo(() => buildCategoryItems(scoped, catQuery), [scoped, catQuery])
  const childrenOf = useMemo(() => {
    const m = new Map<string, string[]>()
    for (const c of scoped) if (c.parentCategoryId) m.set(c.parentCategoryId, [...(m.get(c.parentCategoryId) ?? []), c.id])
    return m
  }, [scoped])

  function toggleCategory(id: string) {
    const group = [id, ...(childrenOf.get(id) ?? [])]
    const selected = new Set(filters.categoryIds)
    const allOn = group.every(g => selected.has(g))
    group.forEach(g => (allOn ? selected.delete(g) : selected.add(g)))
    set({ categoryIds: [...selected] })
  }

  const activePreset = PRESETS.find(p => {
    const r = presetRange(p.value)
    return r.from === filters.from && r.to === filters.to
  })?.value

  const hasPeriod = !!(filters.from || filters.to)
  const hasAmount = !!(filters.minAmount || filters.maxAmount)
  const amountSummary = !hasAmount
    ? 'Any'
    : filters.minAmount && filters.maxAmount
      ? `${filters.minAmount} – ${filters.maxAmount}`
      : filters.minAmount ? `≥ ${filters.minAmount}` : `≤ ${filters.maxAmount}`
  const catNames = categories.filter(c => filters.categoryIds.includes(c.id)).map(c => c.name)

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-base font-semibold text-text-primary">Filters</h2>
        {countActiveFilters(filters) > 0 && (
          <button
            type="button"
            onClick={() => onChange({ ...filters, type: '', walletIds: [], categoryIds: [], labelIds: [], minAmount: '', maxAmount: '', from: '', to: '' })}
            className="text-xs font-medium text-primary hover:underline"
          >
            Reset all
          </button>
        )}
      </div>

      <div className="relative mb-2 grid grid-cols-3 gap-1 rounded-[var(--radius-md)] bg-surface-2 p-1">
        {TYPES.map(t => (
          <button
            key={t.label}
            type="button"
            onClick={() => set({ type: t.value, categoryIds: [] })}
            className={`relative py-1.5 text-xs font-semibold transition-colors ${
              filters.type === t.value ? 'text-text-primary' : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            <span className={`absolute inset-0 rounded-[calc(var(--radius-md)-2px)] bg-surface shadow-sm transition-opacity duration-150 ${filters.type === t.value ? "opacity-100" : "opacity-0"}`} />
            <span className="relative">{t.label}</span>
          </button>
        ))}
      </div>

      <Section
        title="Period"
        summary={periodLabel(filters.from, filters.to)}
        active={hasPeriod}
        open={open === 'period'}
        onToggle={() => toggleOpen('period')}
        onClear={hasPeriod ? () => set({ from: '', to: '' }) : undefined}
      >
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map(p => (
            <button key={p.value} type="button" onClick={() => set(presetRange(p.value))} className={chip(activePreset === p.value)}>
              {p.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <input type="date" aria-label="From date" value={filters.from} max={filters.to || undefined}
            onChange={e => set({ from: e.target.value })} className={field} />
          <input type="date" aria-label="To date" value={filters.to} min={filters.from || undefined}
            onChange={e => set({ to: e.target.value })} className={field} />
        </div>
      </Section>

      {wallets.length > 0 && (
        <Section
          title="Wallets"
          summary={pickSummary(wallets.filter(w => filters.walletIds.includes(w.id)).map(w => w.name), wallets.length)}
          active={filters.walletIds.length > 0}
          open={open === 'wallets'}
          onToggle={() => toggleOpen('wallets')}
          onClear={filters.walletIds.length ? () => set({ walletIds: [] }) : undefined}
        >
          <div className="flex flex-wrap gap-1.5">
            {wallets.map(w => (
              <button key={w.id} type="button" onClick={() => toggle('walletIds', w.id)} className={chip(filters.walletIds.includes(w.id))}>
                <span className="h-2 w-2 rounded-full" style={{ background: w.color }} />
                {w.name}
              </button>
            ))}
          </div>
        </Section>
      )}

      <Section
        title="Categories"
        summary={pickSummary(catNames, -1)}
        active={filters.categoryIds.length > 0}
        open={open === 'categories'}
        onToggle={() => toggleOpen('categories')}
        onClear={filters.categoryIds.length ? () => set({ categoryIds: [] }) : undefined}
      >
        <div className="relative">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-text-secondary" />
          <input
            value={catQuery}
            onChange={e => setCatQuery(e.target.value)}
            placeholder="Search categories…"
            className={`${field} pl-8 pr-7`}
          />
          {catQuery && (
            <button type="button" onClick={() => setCatQuery('')} aria-label="Clear category search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-text-secondary hover:text-text-primary">
              <X size={14} />
            </button>
          )}
        </div>
        <ul className="max-h-[min(18rem,40dvh)] overflow-y-auto rounded-[var(--radius-md)] border border-hairline divide-y divide-[var(--color-border-hairline)]">
          {items.length === 0 && <li className="px-3 py-2 text-xs text-text-secondary">No categories match.</li>}
          {items.map(({ cat, parent, isGroup }) => {
            const group = [cat.id, ...(isGroup ? childrenOf.get(cat.id) ?? [] : [])]
            const on = group.every(g => filters.categoryIds.includes(g))
            const partial = !on && group.some(g => filters.categoryIds.includes(g))
            const Icon = getCategoryIcon(cat.icon)
            return (
              <li key={cat.id}>
                <button
                  type="button"
                  onClick={() => toggleCategory(cat.id)}
                  className={`flex w-full items-center gap-2 py-1.5 pr-2 text-left text-sm hover:bg-surface-2 ${parent ? 'pl-7' : 'pl-2'}`}
                >
                  <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                    on ? 'border-primary bg-primary text-white' : partial ? 'border-primary bg-primary/30' : 'border-hairline'
                  }`}>
                    {on && <Check size={12} />}
                  </span>
                  <Icon size={14} style={{ color: cat.color }} className="shrink-0" />
                  <span className={`truncate ${isGroup ? 'font-semibold' : ''} text-text-primary`}>{cat.name}</span>
                </button>
              </li>
            )
          })}
        </ul>
      </Section>

      {labels.length > 0 && (
        <Section
          title="Labels"
          summary={pickSummary(labels.filter(l => filters.labelIds.includes(l.id)).map(l => l.name), labels.length, 'Any')}
          active={filters.labelIds.length > 0}
          open={open === 'labels'}
          onToggle={() => toggleOpen('labels')}
          onClear={filters.labelIds.length ? () => set({ labelIds: [] }) : undefined}
        >
          <div className="flex flex-wrap gap-1.5">
            {labels.map(l => (
              <button key={l.id} type="button" onClick={() => toggle('labelIds', l.id)} className={chip(filters.labelIds.includes(l.id))}>
                <span className="h-2 w-2 rounded-full" style={{ background: l.color }} />
                {l.name}
              </button>
            ))}
          </div>
        </Section>
      )}

      <Section
        title="Amount"
        summary={amountSummary}
        active={hasAmount}
        open={open === 'amount'}
        onToggle={() => toggleOpen('amount')}
        onClear={hasAmount ? () => set({ minAmount: '', maxAmount: '' }) : undefined}
      >
        <div className="grid grid-cols-2 gap-2">
          <input inputMode="numeric" placeholder="Min" value={filters.minAmount}
            onChange={e => set({ minAmount: groupDigits(e.target.value) })} className={field} aria-label="Minimum amount" />
          <input inputMode="numeric" placeholder="Max" value={filters.maxAmount}
            onChange={e => set({ maxAmount: groupDigits(e.target.value) })} className={field} aria-label="Maximum amount" />
        </div>
      </Section>
    </div>
  )
}
