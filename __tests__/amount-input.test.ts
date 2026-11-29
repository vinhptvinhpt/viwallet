import { currencyDecimals, formatTypedAmount, typedAmountToCents, centsToTypedAmount } from '@/lib/amount-input'
import { matchesSearch } from '@/lib/search'

test('currency decimals follow ISO minor units', () => {
  expect(currencyDecimals('VND')).toBe(0)
  expect(currencyDecimals('USD')).toBe(2)
})

test('groups thousands while typing and drops leading zeros', () => {
  expect(formatTypedAmount('1250000', 0)).toBe('1,250,000')
  expect(formatTypedAmount('0045', 0)).toBe('45')
  expect(formatTypedAmount('1,234a5', 0)).toBe('12,345')
})

test('decimal currencies keep an in-progress fraction, zero-decimal ones ignore the dot', () => {
  expect(formatTypedAmount('12.', 2)).toBe('12.')
  expect(formatTypedAmount('1234.567', 2)).toBe('1,234.56')
  expect(formatTypedAmount('.5', 2)).toBe('0.5')
  expect(formatTypedAmount('12.5', 0)).toBe('12')
})

test('converts between typed text and cents', () => {
  expect(typedAmountToCents('1,250,000')).toBe(125000000)
  expect(typedAmountToCents('12.34')).toBe(1234)
  expect(typedAmountToCents('')).toBe(0)
  expect(centsToTypedAmount(125000000, 0)).toBe('1,250,000')
  expect(centsToTypedAmount(1234, 2)).toBe('12.34')
  expect(centsToTypedAmount(0, 2)).toBe('')
})

test('search ignores Vietnamese diacritics, case and word order', () => {
  expect(matchesSearch('Tiền ăn trưa', 'tien an')).toBe(true)
  expect(matchesSearch('Đổ xăng', 'do xang')).toBe(true)
  expect(matchesSearch('Restaurant, fast-food', 'food rest')).toBe(true)
  expect(matchesSearch('Parking', 'fuel')).toBe(false)
})
