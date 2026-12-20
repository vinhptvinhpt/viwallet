'use client'
import { useEffect, useMemo, useState } from 'react'
import { format } from 'date-fns'
import { Button } from '@/components/ui/button'
import { formatAmount } from '@/lib/currency'
import { interestOf, parseDepositTable, type ParsedDeposit } from '@/lib/deposits'
import { BottomSheet } from '@/components/shared/BottomSheet'
import { findBank, type BankWallet, type Deposit } from './types'

export function ImportSheet({
  open, onClose, onImported, wallets,
}: { open: boolean; onClose: () => void; onImported: (d: Deposit[]) => void; wallets: BankWallet[] }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // A row counts only if its bank is one of the user's wallets.
  const { rows, errors } = useMemo(() => {
    const parsed = parseDepositTable(text)
    const rows: (ParsedDeposit & { walletId: string; color: string })[] = []
    const errors = [...parsed.errors]
    parsed.rows.forEach((r, i) => {
      const w = findBank(wallets, r.bank)
      if (w) rows.push({ ...r, bank: w.name, walletId: w.id, color: w.color })
      else errors.push({ line: parsed.lines[i], reason: `Unknown bank "${r.bank}": add it in Settings → Wallets, or use one of: ${wallets.map(x => x.name).join(', ')}` })
    })
    errors.sort((a, b) => a.line - b.line)
    return { rows, errors }
  }, [text, wallets])

  useEffect(() => { if (open) { setText(''); setError('') } }, [open])

  async function submit() {
    setBusy(true)
    setError('')
    try {
      const res = await fetch('/api/deposits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: rows.map(({ bank: _bank, color: _color, ...r }) => ({ ...r, currency: 'VND' })) }),
      })
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? 'Import failed')
      onImported(await res.json())
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Import failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <BottomSheet open={open} onClose={onClose} title="Import from a spreadsheet">
      <p className="mb-2 text-xs text-text-secondary">
        Copy the rows from Excel or Google Sheets and paste them here. The bank must be one of your wallets. Columns in order:
        <span className="font-medium text-text-primary"> Bank · Name · Start · Maturity · Amount · Rate % · Term (months) · Interest</span>.
        Dates as dd/mm/yyyy; one of the two dates is enough. Header and total rows are skipped.
      </p>
      <textarea
        value={text}
        onChange={e => setText(e.target.value)}
        rows={5}
        placeholder={'Bank A\t6 tháng\t01/03/2026\t01/09/2026\t50.000.000 đ\t6,5\t6'}
        className="w-full resize-y rounded-[var(--radius-md)] border border-hairline bg-surface-2 p-3 font-mono text-xs text-text-primary outline-none focus:border-primary"
      />

      {(rows.length > 0 || errors.length > 0) && (
        <div className="mt-3 max-h-[38dvh] overflow-y-auto rounded-[var(--radius-md)] border border-hairline">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-surface-2 text-left text-text-secondary">
              <tr>
                <th className="px-2 py-1.5 font-medium">Deposit</th>
                <th className="px-2 py-1.5 text-right font-medium">Amount</th>
                <th className="px-2 py-1.5 text-right font-medium">Rate</th>
                <th className="px-2 py-1.5 text-right font-medium">Matures</th>
                <th className="px-2 py-1.5 text-right font-medium">Interest</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {rows.map((r, i) => (
                <tr key={i} className="border-t border-hairline">
                  <td className="px-2 py-1.5"><span className="inline-flex items-center gap-1 font-medium text-text-primary"><span className="h-2 w-2 rounded-full" style={{ background: r.color }} />{r.bank}</span> <span className="text-text-secondary">{r.name}</span></td>
                  <td className="px-2 py-1.5 text-right">{formatAmount(r.principal, 'VND')}</td>
                  <td className="px-2 py-1.5 text-right">{r.rate}% · {r.termMonths}m</td>
                  <td className="px-2 py-1.5 text-right">{format(new Date(r.maturityDate), 'dd/MM/yy')}</td>
                  <td className="px-2 py-1.5 text-right">{formatAmount(interestOf(r), 'VND')}</td>
                </tr>
              ))}
              {errors.map(e => (
                <tr key={`e${e.line}`} className="border-t border-hairline text-danger">
                  <td colSpan={5} className="px-2 py-1.5">Line {e.line}: {e.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {error && <p className="mt-3 text-sm text-danger">{error}</p>}
      <Button onClick={submit} disabled={busy || rows.length === 0} className="mt-4 w-full">
        {busy ? 'Importing…' : rows.length ? `Import ${rows.length} deposit${rows.length > 1 ? 's' : ''}` : 'Import'}
      </Button>
    </BottomSheet>
  )
}
