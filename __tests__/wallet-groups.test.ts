import { WALLET_GROUPS, WALLET_GROUP_VALUES, byWalletGroup, walletGroup } from '@/lib/wallet-groups'
import { defaultReconcileMode } from '@/lib/settle'
import { bankChoices } from '@/components/deposits/types'

test('every group has a label, in the same order as the stored values', () => {
  expect(WALLET_GROUPS.map(g => g.value)).toEqual([...WALLET_GROUP_VALUES])
})

test('wallets are ordered spending, savings, investment; each keeps its own order', () => {
  const list = [['a', 'INVESTMENT'], ['b', 'SAVINGS'], ['c', 'SPENDING'], ['d', 'INVESTMENT'], ['e', 'SPENDING']]
    .map(([id, purpose]) => ({ id, purpose }))
  expect(byWalletGroup(list).map(w => w.id)).toEqual(['c', 'e', 'b', 'a', 'd'])
  expect(walletGroup({ purpose: 'something new' })).toBe('SPENDING')
})

test('investments change value without spending, and come last when choosing a bank', () => {
  expect(['SPENDING', 'SAVINGS', 'INVESTMENT'].map(defaultReconcileMode)).toEqual(['RECORD', 'ADJUST', 'ADJUST'])
  const w = (id: string, purpose: string, type = 'BANK') => ({ id, name: id, color: '#000', purpose, type })
  expect(bankChoices([w('broker', 'INVESTMENT'), w('cash', 'SPENDING', 'CASH'), w('save', 'SAVINGS')]).map(x => x.id)).toEqual(['save', 'cash', 'broker'])
})
