/** @jest-environment jsdom */
import '@testing-library/jest-dom'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { DepositSheet } from '@/components/deposits/DepositSheet'
import type { BankWallet } from '@/components/deposits/types'

const wallets = [
  { id: 'w1', name: 'Demo Bank', color: '#123456', purpose: 'SAVINGS' },
  { id: 'w2', name: 'Other Bank', color: '#654321', purpose: 'SAVINGS' },
] as unknown as BankWallet[]
const noop = () => {}

function open(draft = {}) {
  const onSaved = jest.fn()
  render(<DepositSheet open onClose={noop} wallets={wallets} draft={draft} onSaved={onSaved} onDeleted={noop} onRenew={noop} onSettle={noop} />)
  return { onSaved, add: () => fireEvent.click(screen.getByRole('button', { name: 'Add deposit' })) }
}

beforeEach(() => {
  global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ id: 'd1' }) })) as unknown as typeof fetch
})

test('a missing rate is named under its field, focused, and nothing is sent', async () => {
  const { add, onSaved } = open({ walletId: 'w1', name: 'Test', principal: 100_000_000, termMonths: 12, startDate: '2026-01-10' })
  expect(screen.queryByText('Enter the interest rate')).toBeNull()
  add()
  const rate = screen.getByLabelText('Rate (% / year)')
  expect(screen.getByText('Enter the interest rate')).toBeInTheDocument()
  expect(screen.queryByText('Enter a name')).toBeNull()
  expect(rate).toHaveFocus()
  expect(rate).toHaveAttribute('aria-invalid', 'true')
  expect(fetch).not.toHaveBeenCalled()

  fireEvent.change(rate, { target: { value: '8,7' } })
  expect(screen.queryByText('Enter the interest rate')).toBeNull()
  add()
  await waitFor(() => expect(onSaved).toHaveBeenCalled())
  expect(JSON.parse((fetch as jest.Mock).mock.calls[0][1].body)).toMatchObject({ rate: 8.7, walletId: 'w1', termMonths: 12, interest: null })
})

test('an empty form names every missing field', () => {
  const { add } = open()
  add()
  for (const text of ['Choose a bank', 'Enter a name', 'Enter the amount', 'Enter the interest rate']) {
    expect(screen.getByText(text)).toBeInTheDocument()
  }
  expect(fetch).not.toHaveBeenCalled()
})

test('a maturity before the start date is refused under its field', () => {
  const { add } = open({ walletId: 'w1', name: 'Test', principal: 100_000_000, rate: 8, startDate: '2026-01-10' })
  fireEvent.change(screen.getByLabelText('Maturity date'), { target: { value: '2025-12-01' } })
  add()
  expect(screen.getByText('Must be after the start date')).toBeInTheDocument()
  expect(fetch).not.toHaveBeenCalled()
})
