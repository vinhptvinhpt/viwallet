import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { format } from 'date-fns'
import { QuickAdd } from '@/components/transactions/QuickAdd'
import type { Wallet } from '@/types'

const WALLETS: Wallet[] = [
  {
    id: 'w-cash',
    userId: 'u1',
    name: 'Tiền mặt',
    icon: 'wallet',
    color: '#22c55e',
    currency: 'VND',
    initialBalance: 0,
    currentBalance: 0,
    type: 'CASH',
    purpose: 'SPENDING',
    excludeFromTotal: false,
    archived: false,
    sortOrder: 0,
    createdAt: new Date('2026-01-01T00:00:00Z'),
  },
  {
    id: 'w-mb',
    userId: 'u1',
    name: 'MB Bank',
    icon: 'bank',
    color: '#2563eb',
    currency: 'VND',
    initialBalance: 0,
    currentBalance: 0,
    type: 'BANK',
    purpose: 'SPENDING',
    excludeFromTotal: false,
    archived: false,
    sortOrder: 1,
    createdAt: new Date('2026-01-01T00:00:00Z'),
  },
]

const CATEGORIES = [
  { id: 'c-food', name: 'Food & Dining', type: 'EXPENSE', usage: 0 },
  { id: 'c-other-exp', name: 'Other Expense', type: 'EXPENSE', usage: 0 },
]

// The user always filed "cafe" under Other Expense — Quick add should learn that.
const HISTORY_ROWS = [{ note: 'cafe', categoryId: 'c-other-exp', count: 3 }]

const SAVED_TX = {
  id: 'tx-1',
  amount: 3500000,
  currency: 'VND',
  type: 'EXPENSE',
  date: new Date().toISOString(),
  note: 'cafe',
}

const postBodies: Record<string, unknown>[] = []
let postShouldFail = false
let historyResponse: () => Promise<Response> = () => Promise.resolve(okJson(HISTORY_ROWS))

const okJson = (data: unknown) => ({ ok: true, json: async () => data }) as unknown as Response

const fetchMock = jest.fn(async (url: string, init?: RequestInit): Promise<Response> => {
  if (url === '/api/categories') return okJson(CATEGORIES)
  if (url === '/api/transactions/note-history') return historyResponse()
  if (url === '/api/transactions' && init?.method === 'POST') {
    if (init.body) postBodies.push(JSON.parse(String(init.body)) as Record<string, unknown>)
    return postShouldFail
      ? ({ ok: false, status: 500, json: async () => ({}) } as unknown as Response)
      : okJson(SAVED_TX)
  }
  return okJson([])
})

beforeAll(() => {
  globalThis.fetch = fetchMock as unknown as typeof fetch
})

beforeEach(() => {
  postBodies.length = 0
  postShouldFail = false
  historyResponse = () => Promise.resolve(okJson(HISTORY_ROWS))
})

async function renderQuickAdd() {
  const onSaved = jest.fn()
  const onUndone = jest.fn()
  render(<QuickAdd wallets={WALLETS} onSaved={onSaved} onUndone={onUndone} />)
  await waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/categories'))
  return { onSaved, onUndone, input: screen.getByLabelText('Quick add') }
}

function historyFetchCount(): number {
  return fetchMock.mock.calls.filter((call) => call[0] === '/api/transactions/note-history').length
}

test('Enter posts the learned category and clears the input', async () => {
  const { onSaved, input } = await renderQuickAdd()

  fireEvent.change(input, { target: { value: '35k cafe' } })
  fireEvent.keyDown(input, { key: 'Enter' })

  await waitFor(() => expect(postBodies).toHaveLength(1))
  expect(postBodies[0]).toMatchObject({
    walletId: 'w-cash', // default wallet: first non-savings
    categoryId: 'c-other-exp', // learned: "cafe" was always Other Expense
    type: 'EXPENSE',
    amount: 3500000, // 35k VND in minor units
    currency: 'VND',
    exchangeRate: null,
    convertedAmount: 3500000,
    note: 'cafe',
    photos: [],
    withPeople: [],
    labelIds: [],
  })
  // Today keeps the current time (same dateToIso behaviour as the modal).
  const posted = String(postBodies[0].date)
  expect(format(new Date(posted), 'yyyy-MM-dd')).toBe(format(new Date(), 'yyyy-MM-dd'))

  expect(input).toHaveValue('')
  expect(onSaved).toHaveBeenCalledTimes(1)
  expect(onSaved.mock.calls[0][0]).toMatchObject({ id: 'tx-1' })

  // A successful save reloads the history so the next entry learns from it.
  await waitFor(() => expect(historyFetchCount()).toBe(2))
})

test('Enter while the history is still loading does not post', async () => {
  historyResponse = () => new Promise(() => {}) // never settles
  const { onSaved, input } = await renderQuickAdd()

  fireEvent.change(input, { target: { value: '35k cafe' } })
  fireEvent.keyDown(input, { key: 'Enter' })

  expect(postBodies).toHaveLength(0)
  expect(onSaved).not.toHaveBeenCalled()
  expect(screen.getByText('Loading suggestions…')).toBeInTheDocument()
  expect(input).toHaveValue('35k cafe')
})

test('a failed history request still saves via the keyword table', async () => {
  historyResponse = () =>
    Promise.resolve({ ok: false, status: 500, json: async () => ({}) } as unknown as Response)
  const { onSaved, input } = await renderQuickAdd()

  fireEvent.change(input, { target: { value: '35k cafe' } })
  fireEvent.keyDown(input, { key: 'Enter' })

  await waitFor(() => expect(postBodies).toHaveLength(1))
  expect(postBodies[0]).toMatchObject({ categoryId: 'c-food' }) // keyword fallback
  expect(onSaved).toHaveBeenCalledTimes(1)
})

test('Enter without an amount shows a hint and never posts', async () => {
  const { onSaved, input } = await renderQuickAdd()

  fireEvent.change(input, { target: { value: 'cafe only' } })
  fireEvent.keyDown(input, { key: 'Enter' })

  expect(postBodies).toHaveLength(0)
  expect(onSaved).not.toHaveBeenCalled()
  expect(screen.getByText('Type an amount first, e.g. 35k or 1.2tr')).toBeInTheDocument()
  expect(input).toHaveValue('cafe only')
})

test('a failed POST keeps the typed text and shows an error', async () => {
  postShouldFail = true
  const { onSaved, input } = await renderQuickAdd()

  fireEvent.change(input, { target: { value: '35k cafe' } })
  fireEvent.keyDown(input, { key: 'Enter' })

  await waitFor(() =>
    expect(screen.getByText('Could not save. Check your connection and try again.')).toBeInTheDocument()
  )
  expect(postBodies).toHaveLength(1)
  expect(input).toHaveValue('35k cafe')
  expect(onSaved).not.toHaveBeenCalled()
})
