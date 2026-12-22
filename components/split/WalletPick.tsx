'use client'

import { useEffect, useId, useState } from 'react'

export interface SplitWallet { id: string; name: string; type: string; purpose: string }

const KEY = 'viwallet:split-wallet'

/** Remembers the last wallet used for splits; '' means "leave my wallets alone". */
export function useSplitWallet(wallets: SplitWallet[]) {
  const fallback = (wallets.find(w => w.purpose === 'SPENDING') ?? wallets[0])?.id ?? ''
  const [value, setValue] = useState(fallback)
  useEffect(() => {
    try {
      const last = localStorage.getItem(KEY)
      if (last === '' || wallets.some(w => w.id === last)) setValue(last!)
    } catch { /* private mode */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const set = (v: string) => {
    setValue(v)
    try { localStorage.setItem(KEY, v) } catch { /* private mode */ }
  }
  return [value, set] as const
}

export function WalletPick({ wallets, value, onChange, label, iPaid }: {
  wallets: SplitWallet[]; value: string; onChange: (v: string) => void; label?: string; iPaid?: boolean
}) {
  const id = useId()
  if (wallets.length === 0) return null
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-semibold text-text-secondary mb-1">
        {label ?? (iPaid ? 'I paid from' : 'Record my share in')}
      </label>
      <select id={id} value={value} onChange={e => onChange(e.target.value)}
        className="w-full px-3.5 py-2.5 rounded-xl bg-surface-2 border border-hairline text-text-primary text-sm focus:outline-none focus:border-primary">
        {wallets.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
        <option value="">Don&apos;t change my wallets</option>
      </select>
      {label === undefined && value !== '' && (
        <p className="text-[11px] text-text-secondary mt-1">
          {iPaid
            ? 'The full amount leaves this wallet. Only your share counts as spending.'
            : 'Your share counts as spending. The balance changes when you settle up.'}
        </p>
      )}
    </div>
  )
}
