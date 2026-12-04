import React from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { subDays } from 'date-fns'
import { TransactionsView } from '@/components/transactions/TransactionsView'
import type { TransactionWithRelations, Wallet } from '@/types'

jest.mock('next/navigation', () => ({
  useRouter: () => ({
    refresh: jest.fn(),
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    forward: jest.fn(),
    prefetch: jest.fn(),
  }),
}))

const WALLET: Wallet = {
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
}

const CATEGORIES = [
  { id: 'c-food', name: 'Food & Dining', type: 'EXPENSE', icon: 'utensils', color: '#F59E0B', usage: 0 },
]

function row(i: number): TransactionWithRelations {
  return {
    id: `row-${i}`,
    amount: 1000,
    currency: 'VND',
    exchangeRate: null,
    convertedAmount: 1000,
    type: 'EXPENSE',
    date: new Date(Date.now() - (i + 1) * 60000).toISOString(),
    note: null,
    photos: [],
    category: { id: `c-row-${i}`, name: `Existing row ${i}`, icon: 'circle-dot', color: '#64748B' },
    wallet: { id: 'w-cash', name: 'Tiền mặt', currency: 'VND', color: '#22c55e' },
    trip: null,
    labels: [],
  }
}

function savedTx(when: Date): TransactionWithRelations {
  return {
    id: 'tx-saved',
    amount: 3500000,
    currency: 'VND',
    exchangeRate: null,
    convertedAmount: 3500000,
    type: 'EXPENSE',
    date: when.toISOString(),
    note: 'cafe',
    photos: [],
    category: { id: 'c-food', name: 'Saved marker', icon: 'utensils', color: '#F59E0B' },
    wallet: { id: 'w-cash', name: 'Tiền mặt', currency: 'VND', color: '#22c55e' },
    trip: null,
    labels: [],
  }
}

const postBodies: Record<string, unknown>[] = []
let savedWhen: Date

const okJson = (data: unknown) => ({ ok: true, json: async () => data }) as unknown as Response

const fetchMock = jest.fn(async (url: string, init?: RequestInit): Promise<Response> => {
  if (url === '/api/wallets') return okJson([WALLET])
  if (url === '/api/categories') return okJson(CATEGORIES)
  if (url === '/api/labels') return okJson([])
  if (url.startsWith('/api/transactions/stats')) return okJson({ count: 0, income: 0, expense: 0 })
  if (url === '/api/transactions' && init?.method === 'POST') {
    if (init.body) postBodies.push(JSON.parse(String(init.body)) as Record<string, unknown>)
    return okJson(savedTx(savedWhen))
  }
  return okJson([])
})

beforeAll(() => {
  globalThis.fetch = fetchMock as unknown as typeof fetch
})

beforeEach(() => {
  postBodies.length = 0
  savedWhen = subDays(new Date(), 1) // yesterday: older than every loaded row
})

async function quickAddInView(rowCount: number) {
  const rows = Array.from({ length: rowCount }, (_, i) => row(i))
  render(<TransactionsView initialTransactions={rows} initialWallets={[WALLET]} />)
  const input = screen.getByLabelText('Quick add')
  // Categories must be loaded before Enter will submit; keep trying until the POST lands.
  await waitFor(() => {
    if (postBodies.length === 0) {
      fireEvent.change(input, { target: { value: 'hôm qua 35k cafe' } })
      fireEvent.keyDown(input, { key: 'Enter' })
    }
    expect(postBodies.length).toBeGreaterThanOrEqual(1)
  })
  await waitFor(() => expect(input).toHaveValue(''))
}

test('a backdated quick add older than every loaded row is left to Load more when more pages exist', async () => {
  await quickAddInView(50) // 50 rows >= PAGE → hasMore is true
  expect(screen.queryByText('Saved marker')).not.toBeInTheDocument()
})

test('a backdated quick add is appended when the list is fully loaded', async () => {
  await quickAddInView(3) // fewer than PAGE rows → hasMore is false
  expect(screen.getByText('Saved marker')).toBeInTheDocument()
})

test('a same-day quick add is inserted into the list', async () => {
  savedWhen = new Date(Date.now() + 60000) // newer than every loaded row
  await quickAddInView(3)
  expect(screen.getByText('Saved marker')).toBeInTheDocument()
})
