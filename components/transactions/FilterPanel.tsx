'use client'
import { useMemo, useState } from 'react'
import { Check, Search, X } from 'lucide-react'
import { buildCategoryItems } from '@/components/shared/CategoryPicker'
import { getCategoryIcon } from '@/components/shared/categoryIcon'
import { countActiveFilters, presetRange, type PeriodPreset, type TxFilters } from '@/lib/txn-query'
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

const field =
  'w-full min-w-0 bg-surface-2 border border-hairline rounded-[var(--radius-md)] px-3 py-1.5 text-sm text-text-primary outline-none focus:border-primary placeholder:text-text-secondary/60'

const chip = (active: boolean) =>
  `inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
    active ? 'bg-primary text-white border-primary' : 'bg-surface-2 text-text-primary border-hairline hover:border-primary/50'
  }`

function Section({ title, onClear, children }: { title: string; onClear?: () => void; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold text-text-secondary uppercase tracking-wide">{title}</h3>
        {onClear && (
          <button type="button" onClick={onClear} className="text-[11px] text-primary hover:underline">
            Clear
          </button>
        )}
      </div>
      {children}
    </section>
  )
}

const groupDigits = (s: string) => {
  const digits = s.replace(/\D/g, '').replace(/^0+(?=\d)/, '')
  return digits ? Number(digits).toLocaleString('en-US') : ''
}

export function FilterPanel({ filters, onChange, wallets, categories, labels }: FilterPanelProps) {
  const [catQuery, setCatQuery] = useState('')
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

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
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

      <Section title="Type">
        <div className="grid grid-cols-3 gap-1 p-1 bg-surface-2 rounded-[var(--radius-md)]">
          {TYPES.map(t => (
            <button
              key={t.label}
              type="button"
              onClick={() => set({ type: t.value, categoryIds: [] })}
              className={`py-1.5 rounded-[calc(var(--radius-md)-2px)] text-xs font-semibold transition-colors ${
                filters.type === t.value ? 'bg-surface text-text-primary shadow-sm' : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </Section>

      <Section title="Period" onClear={filters.from || filters.to ? () => set({ from: '', to: '' }) : undefined}>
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
        <Section title="Wallets" onClear={filters.walletIds.length ? () => set({ walletIds: [] }) : undefined}>
          <div className="flex flex-wrap gap-1.5">
            {wallets.map(w => (
              <button key={w.id} type="button" onClick={() => toggle('walletIds', w.id)} className={chip(filters.walletIds.includes(w.id))}>
                <span className="w-2 h-2 rounded-full" style={{ background: w.color }} />
                {w.name}
              </button>
            ))}
          </div>
        </Section>
      )}

      <Section title="Categories" onClear={filters.categoryIds.length ? () => set({ categoryIds: [] }) : undefined}>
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
        <ul className="max-h-60 overflow-y-auto rounded-[var(--radius-md)] border border-hairline divide-y divide-[var(--color-border-hairline)]">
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
                  className={`w-full flex items-center gap-2 py-1.5 pr-2 text-left text-sm hover:bg-surface-2 ${parent ? 'pl-7' : 'pl-2'}`}
                >
                  <span className={`w-4 h-4 shrink-0 rounded border flex items-center justify-center ${
                    on ? 'bg-primary border-primary text-white' : partial ? 'border-primary bg-primary/30' : 'border-hairline'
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
        <Section title="Labels" onClear={filters.labelIds.length ? () => set({ labelIds: [] }) : undefined}>
          <div className="flex flex-wrap gap-1.5">
            {labels.map(l => (
              <button key={l.id} type="button" onClick={() => toggle('labelIds', l.id)} className={chip(filters.labelIds.includes(l.id))}>
                <span className="w-2 h-2 rounded-full" style={{ background: l.color }} />
                {l.name}
              </button>
            ))}
          </div>
        </Section>
      )}

      <Section title="Amount" onClear={filters.minAmount || filters.maxAmount ? () => set({ minAmount: '', maxAmount: '' }) : undefined}>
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
