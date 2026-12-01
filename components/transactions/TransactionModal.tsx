'use client'
import { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence, useDragControls } from 'motion/react'
import { format } from 'date-fns'
import { X, Paperclip, ArrowLeftRight, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { AmountInput } from '@/components/shared/AmountInput'
import { CategoryPicker } from '@/components/shared/CategoryPicker'
import { LabelPicker } from '@/components/shared/LabelPicker'
import { useAppReducedMotion } from '@/components/motion/useReducedMotion'
import SuccessCheck from '@/components/motion/SuccessCheck'
import PillToggle from '@/components/ui/PillToggle'
import { createClient } from '@/lib/supabase/client'
import { validateReceiptFiles } from '@/lib/attachments'
import { haptic } from '@/lib/haptics'
import type { Wallet, TransactionWithRelations, LabelRef } from '@/types'

interface TransactionModalProps {
  open: boolean
  onClose: () => void
  onSave: (tx: TransactionWithRelations) => void
  wallets: Wallet[]
  /** When set, the modal edits this transaction instead of creating one. */
  transaction?: TransactionWithRelations | null
  onDelete?: (id: string) => void
}

type Mode = 'EXPENSE' | 'INCOME' | 'TRANSFER'

const MODE_OPTIONS = [
  { label: 'Expense', value: 'EXPENSE' },
  { label: 'Income', value: 'INCOME' },
  { label: 'Transfer', value: 'TRANSFER' },
]
const EDIT_MODE_OPTIONS = MODE_OPTIONS.slice(0, 2)

const fieldClass =
  'w-full bg-surface-2 border border-hairline rounded-[var(--radius-md)] px-3 py-2 text-sm text-text-primary outline-none focus:border-primary'

const today = () => format(new Date(), 'yyyy-MM-dd')

// Today keeps the current time so same-day entries stay in order; other days use local noon.
function dateToIso(day: string) {
  return day === today() ? new Date().toISOString() : new Date(`${day}T12:00:00`).toISOString()
}

function useIsDesktop() {
  const query = '(min-width: 640px)'
  const [desktop, setDesktop] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const update = () => setDesktop(mq.matches)
    update()
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [])
  return desktop
}

export function TransactionModal({ open, onClose, onSave, wallets, transaction, onDelete }: TransactionModalProps) {
  const editing = !!transaction
  const originalDay = transaction ? format(new Date(transaction.date), 'yyyy-MM-dd') : ''
  const [mode, setMode] = useState<Mode>(transaction?.type === 'INCOME' ? 'INCOME' : 'EXPENSE')
  const [amount, setAmount] = useState(transaction ? Math.round(transaction.amount) : 0)
  const [walletId, setWalletId] = useState(transaction?.wallet.id ?? wallets[0]?.id ?? '')
  const [categoryId, setCategoryId] = useState(transaction?.category.id ?? '')
  const [labels, setLabels] = useState<LabelRef[]>(transaction?.labels ?? [])
  const [note, setNote] = useState(transaction?.note ?? '')
  const [date, setDate] = useState(() => originalDay || today())
  const [exchangeRate, setExchangeRate] = useState<number | null>(
    transaction?.exchangeRate != null ? Number(transaction.exchangeRate) : null
  )
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [entryKey, setEntryKey] = useState(0)

  const [receiptFiles, setReceiptFiles] = useState<File[]>([])
  const [receiptError, setReceiptError] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const [fromWalletId, setFromWalletId] = useState(wallets[0]?.id ?? '')
  const [toWalletId, setToWalletId] = useState(wallets[1]?.id ?? wallets[0]?.id ?? '')

  const reducedMotion = useAppReducedMotion()
  const isDesktop = useIsDesktop()
  const dragControls = useDragControls()
  const panelRef = useRef<HTMLDivElement>(null)
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => { if (closeTimerRef.current) clearTimeout(closeTimerRef.current) }, [])

  // Categories are per type, so switching type clears the choice (but not on first render, which would wipe an edit).
  const modeRef = useRef(mode)
  useEffect(() => {
    if (modeRef.current === mode) return
    modeRef.current = mode
    setExchangeRate(null)
    setCategoryId('')
    setError(null)
  }, [mode])

  useEffect(() => {
    if (!open) {
      setReceiptFiles([])
      setReceiptError(null)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  useEffect(() => {
    if (!open) return
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = '' }
  }, [open])

  useEffect(() => {
    if (!open) return
    const panel = panelRef.current
    if (!panel) return
    function getFocusable(): HTMLElement[] {
      return Array.from(
        panel!.querySelectorAll<HTMLElement>(
          'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'
        )
      ).filter(el => !el.closest('[hidden]'))
    }
    function trapTab(e: KeyboardEvent) {
      if (e.key !== 'Tab') return
      const focusable = getFocusable()
      if (focusable.length === 0) { e.preventDefault(); return }
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (e.shiftKey) {
        if (document.activeElement === first) { e.preventDefault(); last.focus() }
      } else if (document.activeElement === last) { e.preventDefault(); first.focus() }
    }
    panel.addEventListener('keydown', trapTab)
    return () => panel.removeEventListener('keydown', trapTab)
  }, [open])

  const selectedWallet = wallets.find(w => w.id === walletId)
  const currency = selectedWallet?.currency ?? 'VND'
  const fromWallet = wallets.find(w => w.id === fromWalletId)
  const toWallet = wallets.find(w => w.id === toWalletId)
  const transferCurrenciesDiffer = !!(fromWallet && toWallet && fromWallet.currency !== toWallet.currency)
  const toAmount = transferCurrenciesDiffer && exchangeRate ? Math.round(amount * exchangeRate) : amount

  const canSave =
    !saving &&
    amount > 0 &&
    (mode === 'TRANSFER'
      ? !!fromWalletId && !!toWalletId && fromWalletId !== toWalletId && (!transferCurrenciesDiffer || !!exchangeRate)
      : !!categoryId && !!walletId)

  function handleReceiptChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    const result = validateReceiptFiles(files)
    if (!result.ok) {
      setReceiptError(result.error ?? 'Invalid files')
      setReceiptFiles([])
      e.target.value = ''
      return
    }
    setReceiptError(null)
    setReceiptFiles(files)
  }

  async function uploadReceipts(txnId: string, userId: string): Promise<string[]> {
    const supabase = createClient()
    const paths: string[] = []
    for (const file of receiptFiles) {
      const path = `${userId}/${txnId}/${crypto.randomUUID()}-${file.name}`
      const { error } = await supabase.storage.from('receipts').upload(path, file)
      if (!error) paths.push(path)
    }
    return paths
  }

  function finish(addAnother: boolean) {
    haptic()
    setSaved(true)
    if (addAnother) {
      // Keep type, category, wallet and date for quick batch entry; clear the per-entry fields.
      setAmount(0)
      setNote('')
      setLabels([])
      setReceiptFiles([])
      if (fileRef.current) fileRef.current.value = ''
      setEntryKey(k => k + 1)
      closeTimerRef.current = setTimeout(() => setSaved(false), 900)
    } else {
      closeTimerRef.current = setTimeout(() => { setSaved(false); onClose() }, 700)
    }
  }

  async function save(addAnother: boolean) {
    if (!canSave) return
    setSaving(true)
    setError(null)
    try {
      if (mode === 'TRANSFER') {
        const res = await fetch('/api/transfers', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fromWalletId, toWalletId, amount, toAmount,
            exchangeRate: transferCurrenciesDiffer ? exchangeRate : undefined,
            date: dateToIso(date),
            note: note || undefined,
          }),
        })
        if (!res.ok) { setError('Could not save transfer'); return }
        finish(addAnother)
        return
      }

      const convertedAmount = exchangeRate ? Math.round(amount * exchangeRate) : amount
      const common = {
        walletId, categoryId, amount, currency,
        exchangeRate, convertedAmount,
        note: note || null,
        labelIds: labels.map(l => l.id),
      }
      const res = editing
        ? await fetch(`/api/transactions/${transaction!.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...common,
              // Debt/transfer-linked rows keep their own type.
              ...(transaction!.type === 'EXPENSE' || transaction!.type === 'INCOME' ? { type: mode } : {}),
              // An unchanged day keeps the original time so ordering within the day is preserved.
              ...(date !== originalDay ? { date: dateToIso(date) } : {}),
            }),
          })
        : await fetch('/api/transactions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...common, type: mode,
              date: dateToIso(date),
              photos: [], withPeople: [],
            }),
          })
      if (!res.ok) { setError('Could not save transaction'); return }
      let tx: TransactionWithRelations = await res.json()

      if (receiptFiles.length > 0) {
        try {
          const { data: { user } } = await createClient().auth.getUser()
          const paths = user ? await uploadReceipts(tx.id, user.id) : []
          if (paths.length > 0) {
            const patchRes = await fetch(`/api/transactions/${tx.id}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ photos: [...(tx.photos ?? []), ...paths] }),
            })
            if (patchRes.ok) tx = await patchRes.json()
          }
        } catch {
          // Upload failed — transaction is still saved without photos
        }
      }
      onSave(tx)
      finish(addAnother)
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    if (!transaction) return
    if (!confirmDelete) { setConfirmDelete(true); return }
    setDeleting(true)
    setError(null)
    try {
      const res = await fetch(`/api/transactions/${transaction.id}`, { method: 'DELETE' })
      if (!res.ok) { setError('Could not delete transaction'); return }
      haptic()
      onDelete?.(transaction.id)
      onClose()
    } finally {
      setDeleting(false)
    }
  }

  const walletSelect = (value: string, onChange: (v: string) => void, label: string) => (
    <label className="block">
      <span className="text-[11px] font-medium text-text-secondary uppercase tracking-wide">{label}</span>
      <select value={value} onChange={e => onChange(e.target.value)} className={`${fieldClass} mt-1`}>
        {wallets.map(w => <option key={w.id} value={w.id}>{w.name} ({w.currency})</option>)}
      </select>
    </label>
  )

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            className="fixed inset-0 bg-black/40 z-40"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={reducedMotion ? { duration: 0 } : undefined}
            onClick={onClose}
          />
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 pointer-events-none">
            <motion.div
              ref={panelRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="tx-modal-title"
              tabIndex={-1}
              className="pointer-events-auto w-full sm:max-w-[480px] bg-surface rounded-t-[var(--radius-lg)] sm:rounded-[var(--radius-lg)] shadow-[var(--shadow-elevated)] max-h-[92dvh] overflow-y-auto outline-none"
              initial={isDesktop ? { opacity: 0, scale: 0.96, y: 0 } : { y: '100%', opacity: 1, scale: 1 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={isDesktop ? { opacity: 0, scale: 0.96, y: 0 } : { y: '100%', opacity: 1, scale: 1 }}
              transition={reducedMotion ? { duration: 0 } : isDesktop ? { duration: 0.15 } : { type: 'spring', stiffness: 380, damping: 34 }}
              drag={reducedMotion || isDesktop ? false : 'y'}
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={0.2}
              dragListener={false}
              dragControls={dragControls}
              onDragEnd={(_, info) => { if (info.offset.y > 120) onClose() }}
            >
              {!isDesktop && (
                <div
                  onPointerDown={e => dragControls.start(e)}
                  className="flex justify-center pt-2 -mb-2 touch-none cursor-grab"
                  aria-hidden
                >
                  <span className="w-10 h-1 rounded-full bg-text-secondary/30" />
                </div>
              )}
              <form
                onSubmit={e => { e.preventDefault(); save(false) }}
                className="p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h2 id="tx-modal-title" className="text-base font-semibold text-text-primary">
                    {editing ? 'Edit transaction' : 'Add transaction'}
                  </h2>
                  <div className="flex items-center gap-2">
                    {saved && <SuccessCheck show={saved} />}
                    <button
                      type="button"
                      onClick={onClose}
                      aria-label="Close"
                      className="p-1.5 rounded-[var(--radius-md)] text-text-secondary hover:bg-surface-2"
                    >
                      <X size={18} />
                    </button>
                  </div>
                </div>

                {(!editing || transaction!.type === 'EXPENSE' || transaction!.type === 'INCOME') && (
                  <PillToggle options={editing ? EDIT_MODE_OPTIONS : MODE_OPTIONS} value={mode} onChange={v => setMode(v as Mode)} />
                )}

                <AmountInput
                  key={`${mode}-${entryKey}`}
                  autoFocus={!editing}
                  value={amount}
                  onChange={setAmount}
                  currency={mode === 'TRANSFER' ? fromWallet?.currency ?? 'VND' : currency}
                />

                {mode === 'TRANSFER' ? (
                  <>
                    <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
                      {walletSelect(fromWalletId, setFromWalletId, 'From')}
                      <button
                        type="button"
                        aria-label="Swap wallets"
                        onClick={() => { setFromWalletId(toWalletId); setToWalletId(fromWalletId) }}
                        className="mb-1 p-1.5 rounded-full text-text-secondary hover:text-primary hover:bg-surface-2"
                      >
                        <ArrowLeftRight size={16} />
                      </button>
                      {walletSelect(toWalletId, setToWalletId, 'To')}
                    </div>
                    {fromWalletId === toWalletId && (
                      <p className="text-xs text-danger">Choose two different wallets</p>
                    )}
                    {transferCurrenciesDiffer && (
                      <div>
                        <Input
                          type="number"
                          inputMode="decimal"
                          placeholder={`Rate: 1 ${fromWallet?.currency} = ? ${toWallet?.currency}`}
                          onChange={e => setExchangeRate(parseFloat(e.target.value) || null)}
                          className="bg-surface-2 border-hairline"
                        />
                        {exchangeRate && (
                          <p className="text-xs text-text-secondary mt-1">
                            Receives {(toAmount / 100).toLocaleString('en-US')} {toWallet?.currency}
                          </p>
                        )}
                      </div>
                    )}
                    <label className="block">
                      <span className="text-[11px] font-medium text-text-secondary uppercase tracking-wide">Date</span>
                      <input type="date" value={date} onChange={e => setDate(e.target.value)} className={`${fieldClass} mt-1`} />
                    </label>
                  </>
                ) : (
                  <>
                    <CategoryPicker value={categoryId} onChange={setCategoryId} type={mode} />
                    <div className="grid grid-cols-2 gap-2">
                      {walletSelect(walletId, setWalletId, 'Wallet')}
                      <label className="block">
                        <span className="text-[11px] font-medium text-text-secondary uppercase tracking-wide">Date</span>
                        <input type="date" value={date} onChange={e => setDate(e.target.value)} className={`${fieldClass} mt-1`} />
                      </label>
                    </div>
                    <LabelPicker value={labels} onChange={setLabels} />
                  </>
                )}

                <div className="flex gap-2">
                  <input
                    placeholder="Note (optional)"
                    value={note}
                    onChange={e => setNote(e.target.value)}
                    maxLength={500}
                    className={fieldClass}
                  />
                  {mode !== 'TRANSFER' && (
                    <>
                      <button
                        type="button"
                        onClick={() => fileRef.current?.click()}
                        aria-label="Attach receipt"
                        className={`relative shrink-0 px-3 rounded-[var(--radius-md)] border border-hairline bg-surface-2 ${receiptFiles.length ? 'text-primary' : 'text-text-secondary'} hover:text-primary`}
                      >
                        <Paperclip size={16} />
                        {receiptFiles.length > 0 && (
                          <span className="absolute -top-1.5 -right-1.5 min-w-4 h-4 px-1 rounded-full bg-primary text-white text-[10px] leading-4">
                            {receiptFiles.length}
                          </span>
                        )}
                      </button>
                      <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={handleReceiptChange} />
                    </>
                  )}
                </div>
                {receiptError && <p className="text-xs text-danger">{receiptError}</p>}
                {error && <p className="text-xs text-danger">{error}</p>}

                <div className="flex gap-2 pt-1 pb-[env(safe-area-inset-bottom)]">
                  {editing ? (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={deleting || saving}
                      onClick={handleDelete}
                      onBlur={() => setConfirmDelete(false)}
                      className={`flex-1 ${confirmDelete ? 'border-danger bg-danger text-white hover:bg-danger/90' : 'text-danger'}`}
                    >
                      <Trash2 size={15} className="mr-1" />
                      {deleting ? 'Deleting…' : confirmDelete ? 'Confirm delete' : 'Delete'}
                    </Button>
                  ) : (
                    <Button type="button" variant="outline" disabled={!canSave} onClick={() => save(true)} className="flex-1">
                      Save & new
                    </Button>
                  )}
                  <Button type="submit" disabled={!canSave} className="flex-[2]">
                    {saving ? 'Saving…' : mode === 'TRANSFER' ? 'Transfer' : 'Save'}
                  </Button>
                </div>
              </form>
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  )
}
