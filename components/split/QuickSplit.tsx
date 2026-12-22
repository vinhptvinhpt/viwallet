'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { format } from 'date-fns'
import { UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { formatAmount } from '@/lib/currency'
import { haptic } from '@/lib/haptics'
import { parseQuickAdd } from '@/lib/quick-add'
import { calculateSplits } from '@/lib/split/calculator'
import { WalletPick, useSplitWallet, type SplitWallet } from './WalletPick'

interface Member { id: string; displayName: string }

/** One line for a shared meal: "210k bún chả", tap who ate, done. Always an equal split. */
export function QuickSplit({ groupId, currency, members, currentMemberId, wallets }: {
  groupId: string; currency: string; members: Member[]; currentMemberId: string; wallets: SplitWallet[]
}) {
  const router = useRouter()
  const key = `viwallet:split-people:${groupId}`
  const [text, setText] = useState('')
  const [added, setAdded] = useState<Member[]>([])
  const [people, setPeople] = useState<string[]>(() => members.map(m => m.id))
  const [payer, setPayer] = useState(currentMemberId)
  const [walletId, setWalletId] = useSplitWallet(wallets)
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const inFlight = useRef(false)

  // The router refresh after adding someone brings them in `members` as well.
  const all = useMemo(() => [...members, ...added.filter(a => !members.some(m => m.id === a.id))], [members, added])

  useEffect(() => {
    try {
      const last: unknown = JSON.parse(localStorage.getItem(key) ?? 'null')
      const known = Array.isArray(last) ? members.filter(m => last.includes(m.id)).map(m => m.id) : []
      if (known.length) setPeople(known)
    } catch { /* first visit or private mode */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const parsed = useMemo(() => parseQuickAdd(text, { wallets, categories: [] }), [text, wallets])
  const usedWallet = parsed.walletMatched && parsed.walletId ? parsed.walletId : walletId
  const each = parsed.amount > 0 && people.length ? calculateSplits({ amount: parsed.amount, memberIds: people, mode: 'EQUAL' }).shares : null
  const today = format(new Date(), 'yyyy-MM-dd')

  function toggle(id: string) {
    setPeople(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]))
    setError(null)
  }

  async function send(url: string, method: string, body?: unknown) {
    const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
    const data = await res.json().catch(() => null)
    if (!res.ok || !data?.success) throw new Error(data?.error || 'Could not save. Try again.')
    return data
  }

  async function once(work: () => Promise<void>) {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setError(null)
    try { await work() }
    catch (e) { setError(e instanceof TypeError ? 'No connection. Try again.' : (e as Error).message) }
    finally { inFlight.current = false; setBusy(false) }
  }

  const save = () => once(async () => {
    if (parsed.amount <= 0) throw new Error('Type an amount, e.g. 210k bún chả')
    if (people.length === 0) throw new Error('Tap who joined')
    const data = await send('/api/split/expenses', 'POST', {
      groupId, description: (parsed.note || 'Lunch').slice(0, 100), amount: parsed.amount, paidByMemberId: payer,
      splitMode: 'EQUAL', expenseDate: parsed.date, memberIds: people, walletId: usedWallet || undefined,
    })
    try { localStorage.setItem(key, JSON.stringify(people)) } catch { /* private mode */ }
    setText('')
    haptic()
    const r = data.recorded as { share: number; category: string | null; wallet: string } | null
    toast.success(
      `Split ${formatAmount(parsed.amount, currency)} between ${people.length}` +
        (r?.category ? ` · your ${formatAmount(r.share, currency)} in ${r.category} · ${r.wallet}` : r ? ` · ${r.wallet}` : ''),
      { action: { label: 'Undo', onClick: () => void undo(data.expense.id) } },
    )
    router.refresh()
  })

  async function undo(id: string) {
    try {
      await send(`/api/split/expenses/${id}`, 'DELETE')
      router.refresh()
    } catch { toast.error('Could not undo') }
  }

  const addPerson = () => once(async () => {
    if (!name.trim()) { setNaming(false); return }
    const { member } = await send(`/api/split/groups/${groupId}/members`, 'POST', { name: name.trim() })
    setAdded(a => [...a, member])
    setPeople(p => [...p, member.id])
    setName('')
    setNaming(false)
    router.refresh()
  })

  return (
    <form onSubmit={e => { e.preventDefault(); void save() }} aria-busy={busy}
      className="p-4 rounded-2xl bg-surface border border-hairline shadow-[var(--shadow-card)] space-y-3">
      <div>
        <label htmlFor="quick-split" className="block text-xs font-bold text-text-secondary uppercase tracking-wider mb-1.5">Quick split</label>
        <input id="quick-split" value={text} placeholder="210k bún chả" autoComplete="off" enterKeyHint="done"
          onChange={e => { setText(e.target.value); setError(null) }}
          onKeyDown={e => { if (e.key === 'Enter' && e.nativeEvent.isComposing) e.preventDefault() }}
          className="w-full px-3.5 py-2.5 rounded-xl bg-surface-2 border border-hairline text-text-primary text-sm focus:outline-none focus:border-primary" />
      </div>

      <div role="group" aria-label="Who joined" className="flex flex-wrap gap-2">
        {all.map(m => {
          const on = people.includes(m.id)
          return (
            <button key={m.id} type="button" aria-pressed={on} onClick={() => toggle(m.id)}
              className={`min-h-9 px-3 rounded-full text-xs font-semibold border transition-colors ${on ? 'bg-primary border-primary text-white' : 'bg-surface-2 border-hairline text-text-secondary'}`}>
              {m.id === currentMemberId ? 'Me' : m.displayName}
            </button>
          )
        })}
        {naming ? (
          <input autoFocus aria-label="New person's name" value={name} maxLength={50} placeholder="Name"
            onChange={e => setName(e.target.value)} onBlur={() => { if (!name.trim()) setNaming(false) }}
            onKeyDown={e => {
              if (e.key === 'Escape') { setName(''); setNaming(false) }
              if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
              e.preventDefault()
              void addPerson()
            }}
            className="min-h-9 w-28 px-3 rounded-full text-xs bg-surface-2 border border-primary text-text-primary focus:outline-none" />
        ) : (
          <button type="button" onClick={() => setNaming(true)}
            className="min-h-9 px-3 rounded-full text-xs font-semibold border border-dashed border-hairline text-text-secondary inline-flex items-center gap-1">
            <UserPlus size={13} aria-hidden /> Person
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor="quick-split-payer" className="block text-xs font-semibold text-text-secondary mb-1">Paid by</label>
          <select id="quick-split-payer" value={payer} onChange={e => setPayer(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-surface-2 border border-hairline text-text-primary text-sm focus:outline-none focus:border-primary">
            {all.map(m => <option key={m.id} value={m.id}>{m.id === currentMemberId ? 'Me' : m.displayName}</option>)}
          </select>
        </div>
        <WalletPick wallets={wallets} value={usedWallet} onChange={setWalletId} iPaid={payer === currentMemberId} />
      </div>

      <div className="flex items-center justify-between gap-3">
        <p aria-live="polite" className={`text-xs ${error ? 'text-danger font-semibold' : 'text-text-secondary'}`}>
          {error ?? (each
            ? `${formatAmount(Math.max(...Object.values(each)), currency)} each · ${people.length} ${people.length === 1 ? 'person' : 'people'}${parsed.date === today ? '' : ` · ${format(new Date(`${parsed.date}T12:00:00`), 'MMM d')}`}`
            : '')}
        </p>
        <button type="submit" disabled={busy}
          className="shrink-0 min-h-10 px-5 rounded-xl bg-primary text-white text-sm font-semibold disabled:opacity-50">
          {busy ? 'Saving…' : 'Split'}
        </button>
      </div>
    </form>
  )
}
