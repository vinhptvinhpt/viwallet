import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { SettleSheet } from '@/components/deposits/SettleSheet'
import { ReconcileSheet } from '@/components/wallets/ReconcileSheet'
import type { Deposit } from '@/components/deposits/types'
import type { Wallet } from '@/types'

jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }))

const banks = [{ id: 'a', name: 'Bank A', color: '#111111' }, { id: 'b', name: 'Bank B', color: '#222222' }]
const deposit = {
  id: 'd1', walletId: 'a', wallet: banks[0], bank: 'Bank A', name: 'Test', principal: 100_000_000, currency: 'VND', rate: 6, termMonths: 6,
  startDate: '2025-01-01T12:00:00Z', maturityDate: '2025-07-01T12:00:00Z', interest: null, note: null, status: 'ACTIVE', closedAt: null, createdAt: '',
} as Deposit

const mockFetch = jest.fn()
beforeEach(() => {
  mockFetch.mockReset().mockResolvedValue({ ok: true, json: async () => ({ changed: 1 }) })
  global.fetch = mockFetch as unknown as typeof fetch
})
const sent = () => JSON.parse(mockFetch.mock.calls[0][1].body)

test('settle starts at the expected amount and maturity day, and sends the edited amount', async () => {
  const onSettled = jest.fn()
  render(<SettleSheet deposit={deposit} renew={false} wallets={banks} onClose={() => {}} onSettled={onSettled} />)
  const input = screen.getByLabelText('Amount received')
  expect(input).toHaveValue('1,030,000')
  fireEvent.change(input, { target: { value: '1025000' } })
  fireEvent.click(screen.getByRole('radio', { name: 'Bank B' }))
  expect(screen.getByText(/Moves the/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Settle' }))
  await waitFor(() => expect(onSettled).toHaveBeenCalled())
  expect(sent()).toEqual({ received: 102_500_000, walletId: 'b', day: '2025-07-01', record: true })
})

test('settle is blocked below the principal', () => {
  render(<SettleSheet deposit={deposit} renew={false} wallets={banks} onClose={() => {}} onSettled={() => {}} />)
  fireEvent.change(screen.getByLabelText('Amount received'), { target: { value: '999000' } })
  expect(screen.getByRole('button', { name: 'Settle' })).toBeDisabled()
})

test('reconcile sends only the wallets that differ, with the default mode', async () => {
  const wallets = [
    { id: 'a', name: 'Bank A', color: '#111111', currency: 'VND', currentBalance: 50_000_000, purpose: 'SAVINGS' },
    { id: 'b', name: 'Cash', color: '#222222', currency: 'VND', currentBalance: 10_000_000, purpose: 'SPENDING' },
  ] as unknown as Wallet[]
  render(<ReconcileSheet open onClose={() => {}} wallets={wallets} onDone={() => {}} />)
  expect(screen.getByRole('button', { name: 'Nothing to change' })).toBeDisabled()
  fireEvent.change(screen.getByRole('textbox', { name: /^Cash/ }), { target: { value: '80000' } })
  fireEvent.click(screen.getByRole('button', { name: 'Update 1 wallet' }))
  await waitFor(() => expect(mockFetch).toHaveBeenCalled())
  expect(sent()).toEqual({ items: [{ walletId: 'b', seen: 10_000_000, actual: 8_000_000, mode: 'RECORD' }] })
})
