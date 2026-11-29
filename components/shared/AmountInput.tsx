'use client'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { centsToTypedAmount, currencyDecimals, formatTypedAmount, typedAmountToCents } from '@/lib/amount-input'

interface AmountInputProps {
  value: number // cents
  onChange: (cents: number) => void
  currency: string
  autoFocus?: boolean
  label?: string
}

function digitsBefore(s: string, pos: number) {
  return s.slice(0, pos).replace(/[^0-9.]/g, '').length
}

function caretForDigits(s: string, count: number) {
  if (count === 0) return 0
  let seen = 0
  for (let i = 0; i < s.length; i++) {
    if (/[0-9.]/.test(s[i])) seen++
    if (seen === count) return i + 1
  }
  return s.length
}

export function AmountInput({ value, onChange, currency, autoFocus, label = 'Amount' }: AmountInputProps) {
  const decimals = currencyDecimals(currency)
  const [display, setDisplay] = useState(() => centsToTypedAmount(value, decimals))
  const inputRef = useRef<HTMLInputElement>(null)
  const caretRef = useRef<number | null>(null)

  useEffect(() => {
    if (typedAmountToCents(display) !== value) setDisplay(centsToTypedAmount(value, decimals))
  }, [value, decimals]) // eslint-disable-line react-hooks/exhaustive-deps

  useLayoutEffect(() => {
    if (caretRef.current === null || !inputRef.current) return
    inputRef.current.setSelectionRange(caretRef.current, caretRef.current)
    caretRef.current = null
  }, [display])

  function update(raw: string, caret: number) {
    const next = formatTypedAmount(raw, decimals)
    caretRef.current = caretForDigits(next, digitsBefore(raw, caret))
    setDisplay(next)
    onChange(typedAmountToCents(next))
  }

  return (
    <div className="bg-surface-2 rounded-[var(--radius-lg)] border border-hairline px-4 py-2.5 focus-within:border-primary transition-colors">
      <label htmlFor="amount-input" className="block text-[11px] font-medium text-text-secondary uppercase tracking-wide">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input
          id="amount-input"
          ref={inputRef}
          autoFocus={autoFocus}
          inputMode={decimals === 0 ? 'numeric' : 'decimal'}
          autoComplete="off"
          placeholder="0"
          value={display}
          onChange={(e) => update(e.target.value, e.target.selectionStart ?? e.target.value.length)}
          className="min-w-0 flex-1 bg-transparent text-3xl font-bold tabular-nums text-text-primary placeholder:text-text-secondary/50 outline-none"
        />
        {decimals === 0 && (
          <button
            type="button"
            onClick={() => {
              if (!display) return
              update(display + '000', display.length + 3)
              inputRef.current?.focus()
            }}
            className="px-2 py-1 rounded-[var(--radius-md)] bg-surface text-xs font-semibold text-text-secondary hover:text-primary"
            aria-label="Append three zeros"
          >
            ,000
          </button>
        )}
        <span className="text-sm font-semibold text-text-secondary">{currency}</span>
      </div>
    </div>
  )
}
