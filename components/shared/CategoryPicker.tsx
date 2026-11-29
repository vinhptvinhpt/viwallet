'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, Search } from 'lucide-react'
import type { CategoryWithUsage } from '@/types'
import { cn } from '@/lib/utils'
import { matchesSearch } from '@/lib/search'
import IconTile from '@/components/shared/IconTile'
import { getCategoryIcon } from '@/components/shared/categoryIcon'

interface CategoryPickerProps {
  value: string
  onChange: (categoryId: string) => void
  type: 'EXPENSE' | 'INCOME'
}

type Item = { cat: CategoryWithUsage; parent: CategoryWithUsage | null; isGroup: boolean }

export function buildCategoryItems(categories: CategoryWithUsage[], query: string): Item[] {
  const byId = new Map(categories.map((c) => [c.id, c]))
  const isTop = (c: CategoryWithUsage) => !c.parentCategoryId || !byId.has(c.parentCategoryId)
  const children = new Map<string, CategoryWithUsage[]>()
  for (const c of categories) {
    if (isTop(c)) continue
    const list = children.get(c.parentCategoryId!) ?? []
    list.push(c)
    children.set(c.parentCategoryId!, list)
  }
  const tops = categories.filter(isTop).sort((a, b) => a.name.localeCompare(b.name))
  const items: Item[] = []
  for (const top of tops) {
    const kids = (children.get(top.id) ?? []).sort((a, b) => a.name.localeCompare(b.name))
    const topMatches = matchesSearch(top.name, query)
    const kidMatches = kids.filter((k) => topMatches || matchesSearch(`${top.name} ${k.name}`, query))
    if (!topMatches && kidMatches.length === 0) continue
    items.push({ cat: top, parent: null, isGroup: kids.length > 0 })
    for (const k of kidMatches) items.push({ cat: k, parent: top, isGroup: false })
  }
  return items
}

export function CategoryPicker({ value, onChange, type }: CategoryPickerProps) {
  const [categories, setCategories] = useState<CategoryWithUsage[]>([])
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false
    fetch('/api/categories?type=' + type)
      .then((r) => r.json())
      .then((data) => { if (!cancelled && Array.isArray(data)) setCategories(data) })
    return () => { cancelled = true }
  }, [type])

  const items = useMemo(() => buildCategoryItems(categories, query), [categories, query])
  const frequent = useMemo(
    () => categories.filter((c) => c.usage > 0).sort((a, b) => b.usage - a.usage).slice(0, 6),
    [categories],
  )
  const selected = categories.find((c) => c.id === value)
  const selectedParent = selected?.parentCategoryId ? categories.find((c) => c.id === selected.parentCategoryId) : null

  useEffect(() => { setActive(0) }, [query])
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  function pick(id: string) {
    onChange(id)
    setOpen(false)
    setQuery('')
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(i + 1, items.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)) }
    else if (e.key === 'Enter') { e.preventDefault(); if (items[active]) pick(items[active].cat.id) }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); setQuery('') }
  }

  return (
    <div>
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="w-full flex items-center gap-3 bg-surface-2 border border-hairline rounded-[var(--radius-md)] px-3 py-2 text-left hover:border-primary transition-colors"
        >
          {selected ? (
            <>
              <IconTile icon={getCategoryIcon(selected.icon)} color={selected.color} size={28} />
              <span className="flex-1 min-w-0 truncate text-sm text-text-primary">
                {selectedParent && <span className="text-text-secondary">{selectedParent.name} › </span>}
                {selected.name}
              </span>
            </>
          ) : (
            <span className="flex-1 text-sm text-text-secondary py-1">Choose category</span>
          )}
          <ChevronDown size={16} className="text-text-secondary" />
        </button>
      ) : (
        <div className="bg-surface-2 border border-primary rounded-[var(--radius-md)] overflow-hidden">
          <div className="flex items-center gap-2 px-3 border-b border-hairline">
            <Search size={16} className="text-text-secondary shrink-0" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder="Search categories…"
              aria-label="Search categories"
              role="combobox"
              aria-expanded="true"
              aria-controls="category-listbox"
              className="flex-1 bg-transparent py-2.5 text-sm text-text-primary outline-none placeholder:text-text-secondary"
            />
            <button type="button" onClick={() => { setOpen(false); setQuery('') }} className="text-xs text-text-secondary hover:text-primary">
              Close
            </button>
          </div>
          <div ref={listRef} id="category-listbox" role="listbox" className="max-h-64 overflow-y-auto py-1">
            {items.length === 0 && <p className="px-3 py-4 text-sm text-text-secondary text-center">No category found</p>}
            {items.map((item, i) => {
              const Ic = getCategoryIcon(item.cat.icon)
              return (
                <button
                  key={item.cat.id}
                  type="button"
                  role="option"
                  aria-selected={item.cat.id === value}
                  data-index={i}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => pick(item.cat.id)}
                  className={cn(
                    'w-full flex items-center gap-2.5 py-1.5 pr-3 text-left text-sm',
                    item.parent ? 'pl-10' : 'pl-3',
                    item.isGroup && !item.parent && 'font-semibold',
                    i === active && 'bg-primary-soft',
                    item.cat.id === value ? 'text-primary' : 'text-text-primary',
                  )}
                >
                  <IconTile icon={Ic} color={item.cat.color} size={item.parent ? 22 : 26} />
                  <span className="truncate">{item.cat.name}</span>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {!open && frequent.length > 0 && (
        <div className="flex gap-1.5 mt-2 overflow-x-auto no-scrollbar">
          {frequent.map((c) => {
            const Ic = getCategoryIcon(c.icon)
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => onChange(c.id)}
                className={cn(
                  'flex items-center gap-1 shrink-0 px-2.5 py-1 rounded-full text-xs border transition-colors',
                  c.id === value
                    ? 'bg-primary text-white border-primary'
                    : 'bg-surface-2 border-hairline text-text-secondary hover:text-text-primary',
                )}
              >
                <Ic size={12} />
                {c.name}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
