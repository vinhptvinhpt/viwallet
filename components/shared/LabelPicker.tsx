'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Tag, X, Plus } from 'lucide-react'
import type { LabelRef } from '@/types'
import { cn } from '@/lib/utils'
import { matchesSearch, normalizeSearch } from '@/lib/search'

interface LabelPickerProps {
  value: LabelRef[]
  onChange: (labels: LabelRef[]) => void
}

type Option = { kind: 'label'; label: LabelRef } | { kind: 'create'; name: string }

export function LabelPicker({ value, onChange }: LabelPickerProps) {
  const [labels, setLabels] = useState<LabelRef[]>([])
  const [query, setQuery] = useState('')
  const [focused, setFocused] = useState(false)
  const [active, setActive] = useState(0)
  const [creating, setCreating] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    fetch('/api/labels').then((r) => r.json()).then((d) => { if (Array.isArray(d)) setLabels(d) })
  }, [])

  const options = useMemo<Option[]>(() => {
    const chosen = new Set(value.map((l) => l.id))
    const matches = labels.filter((l) => !chosen.has(l.id) && matchesSearch(l.name, query)).slice(0, 8)
    const opts: Option[] = matches.map((label) => ({ kind: 'label', label }))
    const q = query.trim()
    if (q && !labels.some((l) => normalizeSearch(l.name) === normalizeSearch(q))) opts.push({ kind: 'create', name: q })
    return opts
  }, [labels, value, query])

  useEffect(() => { setActive(0) }, [query])

  async function choose(opt: Option) {
    if (opt.kind === 'label') {
      onChange([...value, opt.label])
    } else {
      setCreating(true)
      try {
        const res = await fetch('/api/labels', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: opt.name }),
        })
        if (!res.ok) return
        const label: LabelRef = await res.json()
        setLabels((prev) => (prev.some((l) => l.id === label.id) ? prev : [...prev, label]))
        if (!value.some((l) => l.id === label.id)) onChange([...value, label])
      } finally {
        setCreating(false)
      }
    }
    setQuery('')
    inputRef.current?.focus()
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(i + 1, options.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)) }
    else if (e.key === 'Enter' && query.trim()) {
      e.preventDefault()
      if (options[active]) choose(options[active])
    } else if (e.key === 'Backspace' && !query && value.length) {
      onChange(value.slice(0, -1))
    } else if (e.key === 'Escape' && (query || focused)) {
      e.preventDefault()
      e.stopPropagation()
      setQuery('')
      inputRef.current?.blur()
    }
  }

  const showMenu = focused && options.length > 0

  return (
    <div className="relative">
      <div
        onClick={() => inputRef.current?.focus()}
        className={cn(
          'flex flex-wrap items-center gap-1.5 bg-surface-2 border rounded-[var(--radius-md)] px-3 py-2 cursor-text transition-colors',
          focused ? 'border-primary' : 'border-hairline',
        )}
      >
        <Tag size={14} className="text-text-secondary shrink-0" />
        {value.map((l) => (
          <span
            key={l.id}
            className="flex items-center gap-1 pl-2 pr-1 py-0.5 rounded-full text-xs font-medium text-white"
            style={{ background: l.color }}
          >
            {l.name}
            <button
              type="button"
              aria-label={`Remove label ${l.name}`}
              onClick={(e) => { e.stopPropagation(); onChange(value.filter((v) => v.id !== l.id)) }}
              className="rounded-full hover:bg-black/20 p-0.5"
            >
              <X size={10} />
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          onFocus={() => setFocused(true)}
          onBlur={() => setTimeout(() => setFocused(false), 120)}
          placeholder={value.length ? '' : 'Add labels…'}
          aria-label="Labels"
          disabled={creating}
          className="flex-1 min-w-[80px] bg-transparent text-sm text-text-primary outline-none placeholder:text-text-secondary"
        />
      </div>
      {showMenu && (
        <div className="absolute z-10 left-0 right-0 mt-1 bg-surface border border-hairline rounded-[var(--radius-md)] shadow-[var(--shadow-elevated)] py-1 max-h-48 overflow-y-auto">
          {options.map((opt, i) => (
            <button
              key={opt.kind === 'label' ? opt.label.id : `create-${opt.name}`}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => choose(opt)}
              className={cn(
                'w-full flex items-center gap-2 px-3 py-1.5 text-sm text-left text-text-primary',
                i === active && 'bg-primary-soft',
              )}
            >
              {opt.kind === 'label' ? (
                <>
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: opt.label.color }} />
                  {opt.label.name}
                </>
              ) : (
                <>
                  <Plus size={14} className="text-primary" />
                  Create “{opt.name}”
                </>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
