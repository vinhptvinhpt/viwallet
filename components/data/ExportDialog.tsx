'use client'
import { useEffect, useState } from 'react'
import { Check, FileSpreadsheet, FileText } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { BottomSheet } from '@/components/shared/BottomSheet'
import { EXPORT_PARTS, type ExportPart } from '@/lib/export-parts'

const STORAGE_KEY = 'viwallet.export.parts'
const ALL = EXPORT_PARTS.map(p => p.key) as ExportPart[]

function savedSelection(): ExportPart[] {
  try {
    const v = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    if (Array.isArray(v)) return ALL.filter(k => v.includes(k))
  } catch {}
  return ALL
}

export function ExportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [selected, setSelected] = useState<ExportPart[]>(ALL)
  const [format, setFormat] = useState<'xlsx' | 'csv'>('xlsx')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => { if (open) { setSelected(savedSelection()); setError('') } }, [open])

  const allOn = selected.length === ALL.length
  const csvAllowed = selected.length === 1
  const effFormat = csvAllowed ? format : 'xlsx'

  const toggle = (k: ExportPart) =>
    setSelected(s => (s.includes(k) ? s.filter(x => x !== k) : ALL.filter(x => x === k || s.includes(x))))

  async function download() {
    setBusy(true)
    setError('')
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(selected))
      const qs = new URLSearchParams({ parts: selected.join(','), format: effFormat, tz: String(new Date().getTimezoneOffset()) })
      const res = await fetch(`/api/export?${qs}`)
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? 'Export failed')
      const name = res.headers.get('Content-Disposition')?.match(/filename="([^"]+)"/)?.[1] ?? `viwallet-export.${effFormat}`
      const url = URL.createObjectURL(await res.blob())
      const a = document.createElement('a')
      a.href = url
      a.download = name
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Export failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <BottomSheet open={open} onClose={onClose} title="Export data">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs text-text-secondary">{selected.length} of {ALL.length} selected</p>
        <button type="button" onClick={() => setSelected(allOn ? [] : ALL)} className="text-xs font-medium text-primary">
          {allOn ? 'Clear all' : 'Select all'}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {EXPORT_PARTS.map(p => {
          const on = selected.includes(p.key)
          return (
            <button
              key={p.key}
              type="button"
              role="checkbox"
              aria-checked={on}
              onClick={() => toggle(p.key)}
              className={`flex items-center gap-3 rounded-[var(--radius-md)] border px-3 py-2 text-left transition-colors ${
                on ? 'border-primary/50 bg-primary/5' : 'border-hairline hover:bg-surface-2'
              }`}
            >
              <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] border transition-colors ${
                on ? 'border-primary bg-primary text-white' : 'border-hairline bg-surface'
              }`}>
                {on && <Check size={14} strokeWidth={3} />}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-medium text-text-primary">{p.label}</span>
                <span className="block truncate text-xs text-text-secondary">{p.desc}</span>
              </span>
            </button>
          )
        })}
      </div>

      <p className="mb-1.5 mt-4 text-xs text-text-secondary">Format</p>
      <div className="grid grid-cols-2 gap-2">
        {([
          { v: 'xlsx', icon: FileSpreadsheet, label: 'Excel', hint: 'One sheet per section' },
          { v: 'csv', icon: FileText, label: 'CSV', hint: csvAllowed ? (selected[0] === 'transactions' ? 'Can be imported back' : 'Plain text') : 'Pick one section' },
        ] as const).map(f => {
          const disabled = f.v === 'csv' && !csvAllowed
          const on = effFormat === f.v
          return (
            <button
              key={f.v}
              type="button"
              disabled={disabled}
              onClick={() => setFormat(f.v)}
              className={`flex items-center gap-2.5 rounded-[var(--radius-md)] border px-3 py-2 text-left transition-colors disabled:opacity-45 ${
                on ? 'border-primary/50 bg-primary/5' : 'border-hairline'
              }`}
            >
              <f.icon size={18} className={on ? 'text-primary' : 'text-text-secondary'} />
              <span>
                <span className="block text-sm font-medium text-text-primary">{f.label}</span>
                <span className="block text-xs text-text-secondary">{f.hint}</span>
              </span>
            </button>
          )
        })}
      </div>

      {error && <p className="mt-3 text-sm text-danger">{error}</p>}
      <Button onClick={download} disabled={busy || selected.length === 0} className="mt-4 w-full">
        {busy ? 'Preparing…' : `Download ${effFormat === 'xlsx' ? 'Excel' : 'CSV'}`}
      </Button>
    </BottomSheet>
  )
}
