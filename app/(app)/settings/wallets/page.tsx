'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Reorder, useDragControls } from 'motion/react'
import { Wallet } from '@/types'
import { formatAmount } from '@/lib/currency'
import { WalletModal } from '@/components/wallets/WalletModal'
import { ReconcileSheet } from '@/components/wallets/ReconcileSheet'
import { Button } from '@/components/ui/button'
import { GripVerticalIcon, PlusIcon, PencilIcon } from 'lucide-react'

type Group = 'SPENDING' | 'SAVINGS'
const GROUPS: Group[] = ['SPENDING', 'SAVINGS']
const groupOf = (w: Wallet): Group => (w.purpose === 'SAVINGS' ? 'SAVINGS' : 'SPENDING')

/** Spending wallets first, then savings: the order the dashboard shows. */
const byGroup = (list: Wallet[]) => GROUPS.flatMap(g => list.filter(w => groupOf(w) === g))

function WalletItem({
  wallet,
  onEdit,
  onMove,
  onDrop,
}: {
  wallet: Wallet
  onEdit: () => void
  onMove: (delta: -1 | 1) => void
  onDrop: () => void
}) {
  const controls = useDragControls()
  return (
    <Reorder.Item
      value={wallet}
      dragListener={false}
      dragControls={controls}
      onDragEnd={onDrop}
      className="relative flex items-center justify-between rounded-lg bg-surface-2 border border-white/10 pl-1 pr-4 py-3 select-none"
      whileDrag={{ scale: 1.02, boxShadow: '0 8px 24px rgba(0,0,0,0.35)', zIndex: 10 }}
    >
      <div className="flex items-center gap-2 min-w-0">
        <button
          type="button"
          onPointerDown={e => controls.start(e)}
          onKeyDown={e => {
            if (e.key === 'ArrowUp') { e.preventDefault(); onMove(-1) }
            if (e.key === 'ArrowDown') { e.preventDefault(); onMove(1) }
          }}
          className="p-2 rounded-md text-text-secondary hover:text-text-primary cursor-grab active:cursor-grabbing touch-none"
          aria-label={`Reorder ${wallet.name} (drag, or use arrow keys)`}
          title="Drag to reorder"
        >
          <GripVerticalIcon className="w-4 h-4" />
        </button>
        <span className="w-3 h-8 rounded-full shrink-0" style={{ backgroundColor: wallet.color }} />
        <div className="flex flex-col gap-0.5 min-w-0 pl-1">
          <span className="font-medium truncate">{wallet.name}</span>
          <span className="text-sm text-slate-400">
            {formatAmount(wallet.currentBalance, wallet.currency)} · {wallet.currency}
            {wallet.excludeFromTotal && ' · not in total'}
          </span>
        </div>
      </div>
      <Button variant="ghost" size="icon-sm" onClick={onEdit} aria-label={`Edit ${wallet.name}`}>
        <PencilIcon className="w-4 h-4" />
      </Button>
    </Reorder.Item>
  )
}

export default function WalletsSettingsPage() {
  const [wallets, setWallets] = useState<Wallet[]>([])
  const [loading, setLoading] = useState(true)
  const [saveError, setSaveError] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [editingWallet, setEditingWallet] = useState<Wallet | null>(null)
  const [reconcileOpen, setReconcileOpen] = useState(false)
  const router = useRouter()
  const latest = useRef<Wallet[]>([])
  latest.current = wallets

  async function fetchWallets() {
    try {
      const res = await fetch('/api/wallets')
      const data = await res.json()
      if (Array.isArray(data)) setWallets(byGroup(data))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchWallets()
  }, [])

  async function saveOrder() {
    setSaveError(false)
    const res = await fetch('/api/wallets/order', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: latest.current.map(w => w.id) }),
    }).catch(() => null)
    if (!res?.ok) { setSaveError(true); return }
    router.refresh()
  }

  function reorderGroup(group: Group, next: Wallet[]) {
    setWallets(prev => byGroup([...prev.filter(w => groupOf(w) !== group), ...next]))
  }

  function move(wallet: Wallet, delta: -1 | 1) {
    const list = wallets.filter(w => groupOf(w) === groupOf(wallet))
    const i = list.findIndex(w => w.id === wallet.id)
    const j = i + delta
    if (j < 0 || j >= list.length) return
    const next = [...list]
    ;[next[i], next[j]] = [next[j], next[i]]
    reorderGroup(groupOf(wallet), next)
    latest.current = byGroup([...wallets.filter(w => groupOf(w) !== groupOf(wallet)), ...next])
    saveOrder()
  }

  function openCreate() {
    setEditingWallet(null)
    setModalOpen(true)
  }

  function openEdit(wallet: Wallet) {
    setEditingWallet(wallet)
    setModalOpen(true)
  }

  return (
    <div className="p-6 max-w-2xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-semibold">Wallets</h1>
        <div className="flex gap-2">
          <Button onClick={() => setReconcileOpen(true)} size="sm" variant="outline" disabled={wallets.length === 0}>
            Reconcile
          </Button>
          <Button onClick={openCreate} size="sm">
            <PlusIcon className="w-4 h-4 mr-1" />
            Add Wallet
          </Button>
        </div>
      </div>

      {saveError && (
        <p className="mb-4 text-sm text-danger">Could not save the new order. Please try again.</p>
      )}

      {loading ? (
        <p className="text-slate-400">Loading…</p>
      ) : wallets.length === 0 ? (
        <p className="text-slate-400">No wallets yet. Create one to get started.</p>
      ) : (
        <div className="flex flex-col gap-6">
          {GROUPS.map(group => {
            const list = wallets.filter(w => groupOf(w) === group)
            if (list.length === 0) return null
            return (
              <section key={group}>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-text-secondary mb-2">
                  {group === 'SAVINGS' ? 'Savings' : 'Spending'}
                </h2>
                <Reorder.Group
                  axis="y"
                  values={list}
                  onReorder={next => reorderGroup(group, next)}
                  className="flex flex-col gap-3"
                >
                  {list.map(wallet => (
                    <WalletItem
                      key={wallet.id}
                      wallet={wallet}
                      onEdit={() => openEdit(wallet)}
                      onMove={delta => move(wallet, delta)}
                      onDrop={saveOrder}
                    />
                  ))}
                </Reorder.Group>
              </section>
            )
          })}
          <p className="text-xs text-text-secondary">Drag the handle to change the order wallets appear on the dashboard.</p>
        </div>
      )}

      <ReconcileSheet
        open={reconcileOpen}
        onClose={() => setReconcileOpen(false)}
        wallets={wallets}
        onDone={() => { fetchWallets(); router.refresh() }}
      />
      <WalletModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        wallet={editingWallet}
        onSuccess={() => { fetchWallets(); router.refresh() }}
      />
    </div>
  )
}
