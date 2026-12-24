'use client'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { AmountInput } from '@/components/shared/AmountInput'
import { formatAmount } from '@/lib/currency'
import { addMonths, dayAt, expectedInterest, interestOf, isoDay } from '@/lib/deposits'
import { BottomSheet } from '@/components/shared/BottomSheet'
import Link from 'next/link'
import { bankChoices, type BankWallet, type Deposit } from './types'

export type DepositDraft = Partial<Pick<Deposit, 'walletId' | 'name' | 'principal' | 'rate' | 'termMonths' | 'startDate' | 'note'>>

const field = 'bg-surface-2 border-hairline'
const Label = ({ htmlFor, children }: { htmlFor: string; children: React.ReactNode }) => (
  <label htmlFor={htmlFor} className="mb-1 block text-xs text-text-secondary">{children}</label>
)

const Problem = ({ id, text }: { id: string; text?: string | false }) =>
  text ? <p id={id} className="mt-1 text-xs text-danger">{text}</p> : null

export function DepositSheet({
  open, onClose, deposit, draft, wallets, onSaved, onDeleted, onRenew, onSettle,
}: {
  open: boolean
  onClose: () => void
  /** Editing this deposit; absent = create. */
  deposit?: Deposit | null
  /** Prefill for a new deposit (renewal). */
  draft?: DepositDraft | null
  /** The user's wallets: the only banks a deposit can be in. */
  wallets: BankWallet[]
  onSaved: (d: Deposit, replaced?: boolean) => void
  onDeleted: (id: string) => void
  onRenew: (d: Deposit) => void
  onSettle: (d: Deposit) => void
}) {
  const [walletId, setWalletId] = useState<string | null>(null)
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
  /** Set by a save that could not go ahead: from then on each field says what it lacks. */
  const [tried, setTried] = useState(false)

  useEffect(() => {
    if (!open) return
    const src = deposit ?? draft ?? {}
    setWalletId(src.walletId ?? (wallets.length === 1 ? wallets[0].id : null))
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
    setTried(false)
  }, [open, deposit, draft]) // eslint-disable-line react-hooks/exhaustive-deps

  const r = Number(rate.replace(',', '.'))
  const months = Number(term)
  const choices = bankChoices(wallets)
  const bankOk = !!walletId && wallets.some(w => w.id === walletId)
  const rateOk = r > 0 && r < 100
  const termOk = Number.isInteger(months) && months >= 1 && months <= 120

  // Maturity follows start + term until the user sets it; interest follows the formula until edited.
  const autoMaturity = start && months > 0 ? isoDay(addMonths(dayAt(start), months)) : ''
  const effMaturity = maturityTouched && maturity ? maturity : autoMaturity
  const formula = principal > 0 && rateOk && termOk ? expectedInterest(principal, r, months) : 0
  const effInterest = interestTouched ? interest : formula

  // In the order of the form: a failed save goes to the first one.
  const problems = {
    bank: !bankOk && 'Choose a bank',
    name: !name.trim() && 'Enter a name',
    principal: !(principal > 0) && 'Enter the amount',
    rate: !rateOk && (rate.trim() ? 'Enter a rate between 0 and 100' : 'Enter the interest rate'),
    term: !termOk && 'Enter 1 to 120 months',
    start: !start && 'Choose the start date',
    maturity: !!start && termOk && effMaturity <= start && 'Must be after the start date',
  }
  const shown: Partial<typeof problems> = tried ? problems : {}
  const mark = (key: keyof typeof problems) =>
    shown[key] ? { 'aria-invalid': true, 'aria-describedby': `dep-${key}-problem` } : {}

  async function save() {
    const first = Object.entries(problems).find(([, text]) => text)?.[0]
    if (first) {
      setTried(true)
      const box = document.getElementById(`dep-${first}-box`)
      box?.scrollIntoView?.({ block: 'center' })
      box?.querySelector<HTMLElement>('input, button, a')?.focus({ preventScroll: true })
      return
    }
    setBusy(true)
    setError('')
    const payload = {
      walletId, name: name.trim(), principal, rate: r, termMonths: months,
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

  async function reopen() {
    if (!deposit || !confirm('Reopen this deposit? Any interest or transfer recorded when it was settled stays: delete it in Transactions if you no longer want it.')) return
    setBusy(true)
    const res = await fetch(`/api/deposits/${deposit.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'ACTIVE' }),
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
      <div id="dep-bank-box">
      <p className="mb-1.5 text-xs text-text-secondary" id="dep-bank">Bank</p>
      {choices.length === 0 ? (
        <p className="rounded-[var(--radius-md)] border border-dashed border-hairline p-3 text-sm text-text-secondary">
          Add your banks as wallets first in <Link href="/settings/wallets" className="font-medium text-primary">Settings → Wallets</Link>.
        </p>
      ) : (
        <div role="radiogroup" aria-labelledby="dep-bank" className="flex flex-wrap gap-1.5">
          {choices.map(w => {
            const on = w.id === walletId
            return (
              <button
                key={w.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setWalletId(w.id)}
                className={`flex items-center gap-1.5 rounded-[var(--radius-pill)] border px-3 py-1.5 text-sm font-medium transition-colors ${
                  on ? 'text-white' : 'border-hairline text-text-secondary hover:text-text-primary'
                }`}
                style={on ? { background: w.color, borderColor: w.color } : undefined}
              >
                <span className="h-2 w-2 rounded-full" style={{ background: on ? '#fff' : w.color }} />
                {w.name}
              </button>
            )
          })}
        </div>
      )}
      <Problem id="dep-bank-problem" text={shown.bank} />
      </div>
      {deposit && !deposit.walletId && !walletId && (
        <p className="mt-1 text-xs text-[var(--color-cat-amber)]">"{deposit.bank}" is not one of your wallets: pick its bank above.</p>
      )}

      <div className="mt-3" id="dep-name-box">
        <Label htmlFor="dep-name">Name</Label>
        <Input id="dep-name" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. 6 tháng" {...mark('name')} className={field} />
        <Problem id="dep-name-problem" text={shown.name} />
      </div>

      <div className="mt-3" id="dep-principal-box">
        <AmountInput value={principal} onChange={setPrincipal} currency="VND" label="Principal" />
        <Problem id="dep-principal-problem" text={shown.principal} />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3">
        <div id="dep-rate-box">
          <Label htmlFor="dep-rate">Rate (% / year)</Label>
          <Input id="dep-rate" inputMode="decimal" value={rate} onChange={e => setRate(e.target.value)} placeholder="e.g. 8.7" {...mark('rate')} className={field} />
          <Problem id="dep-rate-problem" text={shown.rate} />
        </div>
        <div id="dep-term-box">
          <Label htmlFor="dep-term">Term (months)</Label>
          <Input id="dep-term" inputMode="numeric" value={term} onChange={e => setTerm(e.target.value.replace(/\D/g, ''))} {...mark('term')} className={field} />
          <Problem id="dep-term-problem" text={shown.term} />
        </div>
        <div id="dep-start-box">
          <Label htmlFor="dep-start">Start date</Label>
          <Input id="dep-start" type="date" value={start} onChange={e => setStart(e.target.value)} {...mark('start')} className={`${field} text-text-primary`} />
          <Problem id="dep-start-problem" text={shown.start} />
        </div>
        <div id="dep-maturity-box">
          <Label htmlFor="dep-maturity">Maturity date</Label>
          <Input
            id="dep-maturity" type="date" value={effMaturity}
            onChange={e => { setMaturity(e.target.value); setMaturityTouched(!!e.target.value) }}
            {...mark('maturity')}
            className={`${field} text-text-primary`}
          />
          <Problem id="dep-maturity-problem" text={shown.maturity} />
        </div>
      </div>

      <div className="mt-3">
        <AmountInput
          value={effInterest}
          onChange={v => { setInterest(v); setInterestTouched(true) }}
          currency="VND"
          label="Interest at maturity"
        />
        {interestTouched && interest !== formula && formula > 0 ? (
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

      <Button onClick={save} disabled={busy} className="mt-4 w-full">
        {busy ? 'Saving…' : deposit ? 'Save' : 'Add deposit'}
      </Button>

      {deposit && (
        <div className="mt-3 grid grid-cols-3 gap-2">
          {deposit.status === 'ACTIVE' ? (
            <>
              <Button variant="outline" size="sm" disabled={busy} onClick={() => onSettle(deposit)}>Settle</Button>
              <Button variant="outline" size="sm" disabled={busy} onClick={() => onRenew(deposit)}>Renew</Button>
            </>
          ) : (
            <Button variant="outline" size="sm" disabled={busy} onClick={reopen} className="col-span-2">Reopen</Button>
          )}
          <Button variant="outline" size="sm" disabled={busy} onClick={remove} className="text-danger">Delete</Button>
        </div>
      )}
    </BottomSheet>
  )
}
