import {
  EMPTY_FILTERS, countActiveFilters, filtersToParams, fullMonthOf, periodLabel, presetRange, shiftMonth,
} from '@/lib/txn-query'

test('empty filters produce no params', () => {
  expect(filtersToParams(EMPTY_FILTERS)).toEqual({})
  expect(countActiveFilters(EMPTY_FILTERS)).toBe(0)
})

test('amounts are typed in currency units and sent in minor units', () => {
  const p = filtersToParams({ ...EMPTY_FILTERS, minAmount: '50,000', maxAmount: '1000000' })
  expect(p.minAmount).toBe('5000000')
  expect(p.maxAmount).toBe('100000000')
})

test('lists are comma joined and the search is trimmed', () => {
  const p = filtersToParams({ ...EMPTY_FILTERS, q: '  pho ', walletIds: ['a', 'b'], categoryIds: ['c'], type: 'EXPENSE' })
  expect(p).toEqual({ q: 'pho', walletIds: 'a,b', categoryIds: 'c', type: 'EXPENSE' })
})

test('date range covers whole local days', () => {
  const p = filtersToParams({ ...EMPTY_FILTERS, from: '2026-11-01', to: '2026-11-30' })
  expect(new Date(p.from).getTime()).toBe(new Date('2026-11-01T00:00:00').getTime())
  expect(new Date(p.to).getTime()).toBe(new Date('2026-11-30T23:59:59.999').getTime())
})

test('month presets, labels and stepping', () => {
  const now = new Date('2026-12-01T10:00:00')
  expect(presetRange('thisMonth', now)).toEqual({ from: '2026-12-01', to: '2026-12-31' })
  expect(presetRange('lastMonth', now)).toEqual({ from: '2026-11-01', to: '2026-11-30' })
  expect(presetRange('last30', now)).toEqual({ from: '2026-11-02', to: '2026-12-01' })
  expect(presetRange('all', now)).toEqual({ from: '', to: '' })
  expect(periodLabel('2026-11-01', '2026-11-30')).toBe('November 2026')
  expect(periodLabel('', '')).toBe('All time')
  expect(fullMonthOf('2026-11-02', '2026-11-30')).toBeNull()
  expect(shiftMonth('2026-01-01', '2026-01-31', -1)).toEqual({ from: '2025-12-01', to: '2025-12-31' })
  expect(shiftMonth('', '', -1, now)).toEqual({ from: '2026-12-01', to: '2026-12-31' })
})

test('active filter count ignores the search text', () => {
  expect(countActiveFilters({ ...EMPTY_FILTERS, q: 'x', walletIds: ['a'], from: '2026-11-01' })).toBe(2)
})
