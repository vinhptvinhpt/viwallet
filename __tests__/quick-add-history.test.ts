import {
  buildHistoryModel,
  noteFeatures,
  suggestCategory,
  type NoteHistoryRow,
} from '@/lib/quick-add-history'

const row = (note: string, categoryId: string, count: number): NoteHistoryRow => ({
  note,
  categoryId,
  count,
})
const allowAll = () => true

it('treats words that exist on Object.prototype as ordinary words', () => {
  const model = buildHistoryModel([row('constructor', 'a', 3)])
  expect(suggestCategory(model, 'constructor', allowAll)).toBe('a')
  expect(suggestCategory(buildHistoryModel([]), 'constructor', allowAll)).toBeNull()
  expect(Object.keys(Object)).toEqual([])
})

describe('noteFeatures', () => {
  it('produces the exact note, every word and every adjacent pair', () => {
    expect(noteFeatures('đổ xăng')).toEqual(['=do xang', 'do', 'xang', 'do xang'])
  })

  it('is case-insensitive', () => {
    expect(noteFeatures('ĐỔ XĂNG')).toEqual(['=do xang', 'do', 'xang', 'do xang'])
  })

  it('drops tokens containing digits', () => {
    expect(noteFeatures('đổ xăng 70k')).toEqual(['=do xang', 'do', 'xang', 'do xang'])
    expect(noteFeatures('35k')).toEqual([])
    expect(noteFeatures('70 80')).toEqual([])
  })

  it('returns nothing for a blank note', () => {
    expect(noteFeatures('')).toEqual([])
    expect(noteFeatures('   ')).toEqual([])
  })

  it('is unique per note', () => {
    expect(noteFeatures('cafe cafe')).toEqual(['=cafe cafe', 'cafe', 'cafe cafe'])
  })
})

describe('buildHistoryModel', () => {
  it('adds each row count under every one of its features', () => {
    const model = buildHistoryModel([row('đổ xăng', 'c-fuel', 3), row('đổ xăng', 'c-transport', 2)])
    expect(model['=do xang']).toEqual({ 'c-fuel': 3, 'c-transport': 2 })
    expect(model['do']).toEqual({ 'c-fuel': 3, 'c-transport': 2 })
    expect(model['xang']).toEqual({ 'c-fuel': 3, 'c-transport': 2 })
    expect(model['do xang']).toEqual({ 'c-fuel': 3, 'c-transport': 2 })
  })

  it('ignores rows whose note has no usable words', () => {
    expect(buildHistoryModel([row('70k', 'c-x', 1), row('   ', 'c-x', 1)])).toEqual({})
  })
})

describe('suggestCategory', () => {
  it('an exact note wins over competing words', () => {
    const model = buildHistoryModel([row('đổ xăng', 'c-fuel', 3), row('xăng máy', 'c-transport', 3)])
    expect(suggestCategory(model, 'đổ xăng', allowAll)).toBe('c-fuel')
  })

  it('a single shared word carries the vote', () => {
    const model = buildHistoryModel([row('cafe sáng', 'c-food', 3), row('cafe trưa', 'c-food', 3)])
    expect(suggestCategory(model, 'cafe tối', allowAll)).toBe('c-food')
  })

  it('a pair outweighs a more frequent single word', () => {
    const model = buildHistoryModel([row('xăng', 'c-word', 9), row('xăng máy cũ', 'c-pair', 3)])
    expect(suggestCategory(model, 'xăng máy', allowAll)).toBe('c-pair')
  })

  it('suggests nothing when the best score stays below MIN_SCORE', () => {
    // "cafe" alone splits 50/50 between two categories — no signal.
    const model = buildHistoryModel([row('cafe ngon', 'c-a', 1), row('cafe đắt', 'c-b', 1)])
    expect(suggestCategory(model, 'cafe', allowAll)).toBeNull()
  })

  it('suggests nothing for an empty model or a note without words', () => {
    expect(suggestCategory({}, 'cafe', allowAll)).toBeNull()
    const model = buildHistoryModel([row('đổ xăng', 'c-fuel', 3)])
    expect(suggestCategory(model, '70k', allowAll)).toBeNull()
  })

  it('digits in the typed note are ignored, so "đổ xăng 70k" matches "đổ xăng"', () => {
    const model = buildHistoryModel([row('đổ xăng', 'c-fuel', 3)])
    expect(suggestCategory(model, 'đổ xăng 70k', allowAll)).toBe('c-fuel')
  })

  it('isAllowed filters the candidates', () => {
    const model = buildHistoryModel([row('lương', 'c-salary', 3)])
    expect(suggestCategory(model, 'lương', allowAll)).toBe('c-salary')
    expect(suggestCategory(model, 'lương', () => false)).toBeNull()
    expect(suggestCategory(model, 'lương', (id) => id === 'c-income')).toBeNull()
  })

  it('disallowed categories still dilute the share', () => {
    // c-gift holds 2 of 6 votes: allowed alone it still clears MIN_SCORE…
    const model = buildHistoryModel([row('quà', 'c-exp', 4), row('quà', 'c-gift', 2)])
    expect(suggestCategory(model, 'quà', (id) => id === 'c-gift')).toBe('c-gift')
    // …but 1 of 10 votes is drowned out by the disallowed bulk.
    const diluted = buildHistoryModel([row('quà', 'c-exp', 9), row('quà', 'c-rare', 1)])
    expect(suggestCategory(diluted, 'quà', (id) => id === 'c-rare')).toBeNull()
  })
})
