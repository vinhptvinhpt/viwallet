'use client'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { AmountInput } from '@/components/shared/AmountInput'
import { formatAmount } from '@/lib/currency'
import { addMonths, dayAt, expectedInterest, interestOf, isoDay } from '@/lib/deposits'
import { BottomSheet } from '@/components/shared/BottomSheet'
import type { Deposit } from './types'

export type DepositDraft = Partial<Pick<Deposit, 'bank' | 'name' | 'principal' | 'rate' | 'termMonths' | 'startDate' | 'note'>>

const field = 'bg-surface-2 border-hairline'
const Label = ({ htmlFor, children }: { htmlFor: string; children: React.ReactNode }) => (
  <label htmlFor={htmlFor} className="mb-1 block text-xs text-text-secondary">{children}</label>
)

export function DepositSheet({
  open, onClose, deposit, draft, banks, onSaved, onDeleted, onRenew,
}: {
  open: boolean
  onClose: () => void
  /** Editing this deposit; absent = create. */
  deposit?: Deposit | null
  /** Prefill for a new deposit (renewal). */
  draft?: DepositDraft | null
  banks: string[]
  onSaved: (d: Deposit, replaced?: boolean) => void
  onDeleted: (id: string) => void
  onRenew: (d: Deposit) => void
}) {
  const [bank, setBank] = useState('')
  const [name, setName] = useState('')
  const [principal, setPrincipal] = useState(0)
  const [rate, setRate] = useState('')
  const [term, setTerm] = useState('6')
  const [start, setStart] = useState('')
  const [maturity, setMaturity] = useState('')
  const [maturityTouched, setMaturityTouched] = useState(false)
  const [interest, setInterest] = useState(0)
  const [interestTouched, setInterestTouched] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    const src = deposit ?? draft ?? {}
    setBank(src.bank ?? '')
    setName(src.name ?? '')
    setPrincipal(src.principal ?? 0)
    setRate(src.rate != null ? String(src.rate) : '')
    setTerm(String(src.termMonths ?? 6))
    setStart(src.startDate ? isoDay(src.startDate) : isoDay(new Date()))
    setMaturity(deposit ? isoDay(deposit.maturityDate) : '')
    setMaturityTouched(!!deposit)
    setInterest(deposit ? interestOf(deposit) : 0)
    setInterestTouched(deposit?.interest != null)
    setNote(src.note ?? '')
    setError('')
  }, [open, deposit, draft])

  const r = Number(rate.replace(',', '.'))
  const months = Number(term)
  const valid = bank.trim() && name.trim() && principal > 0 && r > 0 && r < 100 && Number.isInteger(months) && months >= 1 && months <= 120 && start

  // Maturity follows start + term until the user sets it; interest follows the formula until edited.
  const autoMaturity = start && months > 0 ? isoDay(addMonths(dayAt(start), months)) : ''
  const effMaturity = maturityTouched && maturity ? maturity : autoMaturity
  const formula = valid ? expectedInterest(principal, r, months) : 0
  const effInterest = interestTouched ? interest : formula

  async function save() {
    if (!valid) return
    if (effMaturity <= start) return setError('Maturity must be after the start date')
    setBusy(true)
    setError('')
    const payload = {
      bank: bank.trim(), name: name.trim(), principal, rate: r, termMonths: months,
      startDate: start, maturityDate: effMaturity,
      interest: interestTouched && interest !== formula ? interest : null,
      note: note.trim() || null,
    }
    try {
      const res = await fetch(deposit ? `/api/deposits/${deposit.id}` : '/api/deposits', {
        method: deposit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? 'Could not save')
      onSaved(await res.json(), !!deposit)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save')
    } finally {
      setBusy(false)
    }
  }

  async function setStatus(status: 'ACTIVE' | 'CLOSED') {
    if (!deposit) return
    setBusy(true)
    const res = await fetch(`/api/deposits/${deposit.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }),
    }).catch(() => null)
    setBusy(false)
    if (res?.ok) { onSaved(await res.json(), true); onClose() }
  }

  async function remove() {
    if (!deposit || !confirm(`Delete "${deposit.name}" (${deposit.bank})? This cannot be undone.`)) return
    setBusy(true)
    const res = await fetch(`/api/deposits/${deposit.id}`, { method: 'DELETE' }).catch(() => null)
    setBusy(false)
    if (res?.ok) { onDeleted(deposit.id); onClose() }
  }

  return (
    <BottomSheet open={open} onClose={onClose} title={deposit ? 'Edit deposit' : draft ? 'Renew deposit' : 'New deposit'}>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="dep-bank">Bank</Label>
          <Input id="dep-bank" list="dep-banks" value={bank} onChange={e => setBank(e.target.value)} placeholder="Bank name" className={field} />
          <datalist id="dep-banks">{banks.map(b => <option key={b} value={b} />)}</datalist>
        </div>
        <div>
          <Label htmlFor="dep-name">Name</Label>
          <Input id="dep-name" value={name} onChange={e => setName(e.target.value)} placeholder="6 tháng" className={field} />
        </div>
      </div>

      <div className="mt-3">
        <AmountInput value={principal} onChange={setPrincipal} currency="VND" label="Principal" />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="dep-rate">Rate (% / year)</Label>
          <Input id="dep-rate" inputMode="decimal" value={rate} onChange={e => setRate(e.target.value)} placeholder="8.7" className={field} />
        </div>
        <div>
          <Label htmlFor="dep-term">Term (months)</Label>
          <Input id="dep-term" inputMode="numeric" value={term} onChange={e => setTerm(e.target.value.replace(/\D/g, ''))} className={field} />
        </div>
        <div>
          <Label htmlFor="dep-start">Start date</Label>
          <Input id="dep-start" type="date" value={start} onChange={e => setStart(e.target.value)} className={`${field} text-text-primary`} />
        </div>
        <div>
          <Label htmlFor="dep-maturity">Maturity date</Label>
          <Input
            id="dep-maturity" type="date" value={effMaturity}
            onChange={e => { setMaturity(e.target.value); setMaturityTouched(!!e.target.value) }}
            className={`${field} text-text-primary`}
          />
        </div>
      </div>

      <div className="mt-3">
        <AmountInput
          value={effInterest}
          onChange={v => { setInterest(v); setInterestTouched(true) }}
          currency="VND"
          label="Interest at maturity"
        />
        {interestTouched && interest !== formula && valid ? (
          <button type="button" onClick={() => setInterestTouched(false)} className="mt-1 text-xs text-primary">
            Use formula ({formatAmount(formula, 'VND')})
          </button>
        ) : (
          <p className="mt-1 text-xs text-text-secondary">Principal × rate × months ÷ 12. Edit it if the bank shows a different figure.</p>
        )}
      </div>

      <div className="mt-3">
        <Label htmlFor="dep-note">Note (optional)</Label>
        <Input id="dep-note" value={note} onChange={e => setNote(e.target.value)} className={field} />
      </div>

      {error && <p className="mt-3 text-sm text-danger">{error}</p>}

      <Button onClick={save} disabled={busy || !valid} className="mt-4 w-full">
        {busy ? 'Saving…' : deposit ? 'Save' : 'Add deposit'}
      </Button>

      {deposit && (
        <div className="mt-3 grid grid-cols-3 gap-2">
          {deposit.status === 'ACTIVE' ? (
            <>
              <Button variant="outline" size="sm" disabled={busy} onClick={() => setStatus('CLOSED')}>Settle</Button>
              <Button variant="outline" size="sm" disabled={busy} onClick={() => onRenew(deposit)}>Renew</Button>
            </>
          ) : (
            <Button variant="outline" size="sm" disabled={busy} onClick={() => setStatus('ACTIVE')} className="col-span-2">Reopen</Button>
          )}
          <Button variant="outline" size="sm" disabled={busy} onClick={remove} className="text-danger">Delete</Button>
        </div>
      )}
    </BottomSheet>
  )
}
