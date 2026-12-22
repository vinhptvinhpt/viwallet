'use client'
import { useEffect, useMemo, useState } from 'react'
import { format } from 'date-fns'
import { Plus, Landmark, ClipboardPaste, BellRing } from 'lucide-react'
import { Button } from '@/components/ui/button'
import Skeleton from '@/components/ui/Skeleton'
import PillToggle from '@/components/ui/PillToggle'
import EmptyState from '@/components/shared/EmptyState'
import AnimatedNumber from '@/components/motion/AnimatedNumber'
import { formatAmount } from '@/lib/currency'
import { daysUntil, interestOf, progressOf, summarize } from '@/lib/deposits'
import { DepositSheet, type DepositDraft } from '@/components/deposits/DepositSheet'
import { SettleSheet } from '@/components/deposits/SettleSheet'
import { ImportSheet } from '@/components/deposits/ImportSheet'
import type { BankWallet, Deposit } from '@/components/deposits/types'

const vnd = (n: number) => formatAmount(Math.round(n), 'VND')
const dmy = (d: string) => format(new Date(d), 'dd/MM/yyyy')

function dueText(days: number) {
  if (days < 0) return `Matured ${-days} day${days === -1 ? '' : 's'} ago`
  if (days === 0) return 'Matures today'
  return `${days} day${days === 1 ? '' : 's'} left`
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-text-secondary">{label}</p>
      <p className="truncate text-sm font-semibold tabular-nums text-text-primary">{value}</p>
      {sub && <p className="text-xs text-text-secondary">{sub}</p>}
    </div>
  )
}

function DepositRow({ d, color, now, onClick }: { d: Deposit; color: string; now: Date; onClick: () => void }) {
  const days = daysUntil(d.maturityDate, now)
  const progress = progressOf(d.startDate, d.maturityDate, now)
  const active = d.status === 'ACTIVE'
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full rounded-[var(--radius-lg)] border border-hairline bg-surface p-4 text-left shadow-[var(--shadow-card)] transition-transform active:scale-[0.99]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-xs font-medium text-text-secondary">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} />
            {d.bank}
          </p>
          <p className="truncate font-semibold text-text-primary">{d.name}</p>
        </div>
        <div className="shrink-0 text-right">
          <p className="font-semibold tabular-nums text-text-primary">{vnd(d.principal)}</p>
          <p className="text-xs tabular-nums text-success">+{vnd(interestOf(d))}</p>
        </div>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-2">
        <div
          className="h-full rounded-full"
          style={{ width: `${Math.round(progress * 100)}%`, background: active && days <= 0 ? 'var(--color-cat-amber)' : color }}
        />
      </div>
      <div className="mt-2 flex items-center justify-between gap-2 text-xs text-text-secondary tabular-nums">
        <span>{d.rate}% · {d.termMonths} months · {dmy(d.startDate)} → {dmy(d.maturityDate)}</span>
        <span className={active && days <= 7 ? 'shrink-0 font-medium text-[var(--color-cat-amber)]' : 'shrink-0'}>
          {active ? dueText(days) : `Settled${d.closedAt ? ` ${dmy(d.closedAt)}` : ''}`}
        </span>
      </div>
    </button>
  )
}

export default function DepositsPage() {
  const [deposits, setDeposits] = useState<Deposit[]>([])
  const [wallets, setWallets] = useState<BankWallet[]>([])
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<'ACTIVE' | 'CLOSED'>('ACTIVE')
  const [bankFilter, setBankFilter] = useState<string | null>(null)
  const [editing, setEditing] = useState<Deposit | null>(null)
  const [draft, setDraft] = useState<DepositDraft | null>(null)
  const [settling, setSettling] = useState<{ deposit: Deposit; renew: boolean } | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const now = useMemo(() => new Date(), [])

  useEffect(() => {
    fetch('/api/deposits')
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        setDeposits(Array.isArray(data?.deposits) ? data.deposits : [])
        setWallets(Array.isArray(data?.wallets) ? data.wallets : [])
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  const summary = useMemo(() => summarize(deposits, now), [deposits, now])
  const banks = useMemo(() => [...new Set(deposits.map(d => d.bank))].sort(), [deposits])
  // Each bank shows in its wallet's colour from Settings > Wallets.
  const colorOf = useMemo(() => {
    const map = new Map<string, string>()
    for (const w of wallets) map.set(w.name, w.color)
    for (const d of deposits) if (d.wallet) map.set(d.bank, d.wallet.color)
    return (bank: string) => map.get(bank) ?? 'var(--color-text-secondary)'
  }, [wallets, deposits])

  const counts = { ACTIVE: summary.count, CLOSED: deposits.length - summary.count }
  const list = deposits
    .filter(d => d.status === tab && (!bankFilter || d.bank === bankFilter))
    .sort((a, b) => tab === 'ACTIVE'
      ? a.maturityDate.localeCompare(b.maturityDate)
      : (b.closedAt ?? b.maturityDate).localeCompare(a.closedAt ?? a.maturityDate))

  const openNew = () => { setEditing(null); setDraft(null); setFormOpen(true) }
  const openEdit = (d: Deposit) => { setEditing(d); setDraft(null); setFormOpen(true) }

  // Settling asks for the amount really received; renewing settles first, then
  // opens a new deposit on the same terms with that amount.
  function startSettle(d: Deposit, renew: boolean) {
    setFormOpen(false)
    setSettling({ deposit: d, renew })
  }

  function handleSettled(closed: Deposit, received: number, day: string) {
    const renew = settling?.renew
    setSettling(null)
    setDeposits(prev => prev.map(d => (d.id === closed.id ? closed : d)))
    if (!renew) return
    setEditing(null)
    setDraft({ walletId: closed.walletId, name: closed.name, principal: received, rate: closed.rate, termMonths: closed.termMonths, startDate: day })
    setTimeout(() => setFormOpen(true), 180)
  }

  function handleSaved(saved: Deposit, replaced?: boolean) {
    setDeposits(prev => (replaced ? prev.map(d => (d.id === saved.id ? saved : d)) : [...prev, saved]))
  }

  return (
    <div className="mx-auto max-w-3xl p-5">
      <div className="mb-5 flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold text-text-primary">Deposits</h1>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => setImportOpen(true)}>
            <ClipboardPaste size={16} className="mr-1.5" /> Import
          </Button>
          <Button size="sm" onClick={openNew}>
            <Plus size={16} className="mr-1.5" /> New
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-40 w-full rounded-[var(--radius-lg)]" />
          <Skeleton className="h-24 w-full rounded-[var(--radius-lg)]" />
          <Skeleton className="h-24 w-full rounded-[var(--radius-lg)]" />
        </div>
      ) : deposits.length === 0 ? (
        <EmptyState
          icon={Landmark}
          title="No deposits yet"
          subtitle="Track your term deposits: principal, rate, maturity date and the interest you will earn. Paste them from a spreadsheet to add them all at once."
          actionLabel="Import from a spreadsheet"
          onAction={() => setImportOpen(true)}
        />
      ) : (
        <div className="space-y-5">
          {/* Summary */}
          <section className="rounded-[var(--radius-lg)] border border-hairline bg-surface p-5 shadow-[var(--shadow-card)]">
            <p className="text-xs text-text-secondary">Total deposited · {summary.count} active</p>
            <AnimatedNumber value={summary.principal} format={vnd} className="text-2xl font-bold tabular-nums text-text-primary" />
            <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Stat label="Interest at maturity" value={vnd(summary.interest)} />
              <Stat label="Earned so far" value={vnd(summary.accrued)} sub="pro rata" />
              <Stat label="Average rate" value={`${summary.avgRate.toFixed(2)}%`} sub="weighted" />
              <Stat label="Total at maturity" value={vnd(summary.atMaturity)} />
            </div>

            {summary.byBank.length > 0 && (
              <div className="mt-5">
                <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full">
                  {summary.byBank.map(b => (
                    <div key={b.bank} style={{ flexGrow: b.principal, background: colorOf(b.bank) }} title={`${b.bank}: ${vnd(b.principal)}`} />
                  ))}
                </div>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-secondary">
                  {summary.byBank.map(b => (
                    <span key={b.bank} className="flex items-center gap-1.5 tabular-nums">
                      <span className="h-2 w-2 rounded-full" style={{ background: colorOf(b.bank) }} />
                      <span className="text-text-primary">{b.bank}</span>
                      {vnd(b.principal)} · {Math.round((b.principal / summary.principal) * 100)}%
                    </span>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Maturing soon */}
          {summary.dueSoon.length > 0 && (
            <section className="rounded-[var(--radius-lg)] border border-[var(--color-cat-amber)]/40 bg-[var(--color-cat-amber)]/10 p-4">
              <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-text-primary">
                <BellRing size={16} className="text-[var(--color-cat-amber)]" /> Maturing within 30 days
              </p>
              <ul className="space-y-1.5">
                {summary.dueSoon.map(d => (
                  <li key={d.id}>
                    <button type="button" onClick={() => openEdit(d)} className="flex w-full items-center justify-between gap-3 text-left text-sm">
                      <span className="min-w-0 truncate"><span className="font-medium text-text-primary">{d.bank}</span> <span className="text-text-secondary">{d.name}</span></span>
                      <span className="shrink-0 tabular-nums text-text-secondary">
                        {vnd(d.principal + interestOf(d))} · <span className="font-medium text-text-primary">{dueText(daysUntil(d.maturityDate, now))}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-text-secondary">Tap one to settle or renew it.</p>
            </section>
          )}

          {/* List */}
          <section>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <div className="w-56">
                <PillToggle
                  options={[{ label: `Active ${counts.ACTIVE}`, value: 'ACTIVE' }, { label: `Settled ${counts.CLOSED}`, value: 'CLOSED' }]}
                  value={tab}
                  onChange={v => setTab(v as 'ACTIVE' | 'CLOSED')}
                />
              </div>
              {banks.length > 1 && (
                <div className="flex flex-wrap gap-1.5">
                  {[null, ...banks].map(b => (
                    <button
                      key={b ?? 'all'}
                      type="button"
                      onClick={() => setBankFilter(b)}
                      className={`rounded-[var(--radius-pill)] border px-3 py-1 text-xs font-medium transition-colors ${
                        bankFilter === b ? 'border-primary bg-primary text-white' : 'border-hairline text-text-secondary hover:text-text-primary'
                      }`}
                    >
                      {b ?? 'All banks'}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {list.length === 0 ? (
              <p className="py-10 text-center text-sm text-text-secondary">
                {tab === 'ACTIVE' ? 'No active deposits.' : 'Nothing settled yet.'}
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {list.map(d => (
                  <DepositRow key={d.id} d={d} color={colorOf(d.bank)} now={now} onClick={() => openEdit(d)} />
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      <DepositSheet
        open={formOpen}
        onClose={() => setFormOpen(false)}
        deposit={editing}
        draft={draft}
        wallets={wallets}
        onSaved={handleSaved}
        onDeleted={id => setDeposits(prev => prev.filter(d => d.id !== id))}
        onRenew={d => startSettle(d, true)}
        onSettle={d => startSettle(d, false)}
      />
      <SettleSheet
        deposit={settling?.deposit ?? null}
        renew={settling?.renew ?? false}
        wallets={wallets}
        onClose={() => setSettling(null)}
        onSettled={handleSettled}
      />
      <ImportSheet open={importOpen} wallets={wallets} onClose={() => setImportOpen(false)} onImported={items => setDeposits(prev => [...prev, ...items])} />
    </div>
  )
}
