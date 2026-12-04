import { placeTransaction } from '@/lib/txn-list'

const tx = (id: string, day: string, note = '') => ({ id, date: `2026-12-${day}T05:00:00.000Z`, note })
const ids = (list: { id: string }[]) => list.map((t) => t.id)

const list = [tx('taxi', '04'), tx('chao', '04'), tx('dien', '04'), tx('nhau', '03'), tx('old', '01')]

test('an edit to an older date moves the row below the newer days', () => {
  expect(ids(placeTransaction(list, tx('chao', '02'), false))).toEqual(['taxi', 'dien', 'nhau', 'chao', 'old'])
})

test('an edit to a newer date moves the row up', () => {
  expect(ids(placeTransaction(list, tx('nhau', '05'), false))).toEqual(['nhau', 'taxi', 'chao', 'dien', 'old'])
})

test('an edit that keeps the date stays where it was, with the new content', () => {
  const next = placeTransaction(list, tx('chao', '04', 'changed'), false)
  expect(ids(next)).toEqual(ids(list))
  expect(next[1].note).toBe('changed')
})

test('editing the oldest loaded row without changing its date keeps it, even with more pages', () => {
  expect(ids(placeTransaction(list, tx('old', '01', 'changed'), true))).toEqual(ids(list))
})

test('a row moved past the oldest loaded one is left to Load more when more pages exist', () => {
  const older = { ...tx('chao', '01'), date: '2026-11-20T05:00:00.000Z' }
  expect(ids(placeTransaction(list, older, true))).toEqual(['taxi', 'dien', 'nhau', 'old'])
  expect(ids(placeTransaction(list, older, false))).toEqual(['taxi', 'dien', 'nhau', 'old', 'chao'])
})

test('a new row is inserted in date order', () => {
  expect(ids(placeTransaction(list, tx('new', '02'), true))).toEqual(['taxi', 'chao', 'dien', 'nhau', 'new', 'old'])
})
