import { parseQuickAdd, type QuickAddCategory, type QuickAddWallet } from '@/lib/quick-add'
import { buildHistoryModel, type HistoryModel, type NoteHistoryRow } from '@/lib/quick-add-history'

// Fixed clock: Friday, Dec 4 2026, 10:30 local time.
const NOW = new Date(2026, 11, 4, 10, 30, 0)
const TODAY = '2026-12-04'
const YESTERDAY = '2026-12-03'
const TWO_DAYS_AGO = '2026-12-02'

const WALLETS: QuickAddWallet[] = [
  { id: 'w-cash', name: 'Tiền mặt', type: 'CASH', purpose: 'SPENDING' },
  { id: 'w-mb', name: 'MB Bank', type: 'BANK', purpose: 'SPENDING' },
  { id: 'w-momo', name: 'Ví MoMo', type: 'EWALLET', purpose: 'SPENDING' },
  { id: 'w-save', name: 'Tiết kiệm VCB', type: 'BANK', purpose: 'SAVINGS' },
]

const CATEGORIES: QuickAddCategory[] = [
  { id: 'c-food', name: 'Food & Dining', type: 'EXPENSE' },
  { id: 'c-transport', name: 'Transportation', type: 'EXPENSE' },
  { id: 'c-shopping', name: 'Shopping', type: 'EXPENSE' },
  { id: 'c-entertainment', name: 'Entertainment', type: 'EXPENSE' },
  { id: 'c-health', name: 'Health', type: 'EXPENSE' },
  { id: 'c-housing', name: 'Housing', type: 'EXPENSE' },
  { id: 'c-travel', name: 'Travel', type: 'EXPENSE' },
  { id: 'c-education', name: 'Education', type: 'EXPENSE' },
  { id: 'c-bills', name: 'Bills & Utilities', type: 'EXPENSE' },
  { id: 'c-personal', name: 'Personal Care', type: 'EXPENSE' },
  { id: 'c-other-exp', name: 'Other Expense', type: 'EXPENSE' },
  { id: 'c-salary', name: 'Salary', type: 'INCOME' },
  { id: 'c-freelance', name: 'Freelance', type: 'INCOME' },
  { id: 'c-invest', name: 'Investment', type: 'INCOME' },
  { id: 'c-gift', name: 'Gift', type: 'INCOME' },
  { id: 'c-other-inc', name: 'Other Income', type: 'INCOME' },
]

const histRow = (note: string, categoryId: string, count: number): NoteHistoryRow => ({
  note,
  categoryId,
  count,
})

function parse(
  input: string,
  over?: { wallets?: QuickAddWallet[]; categories?: QuickAddCategory[]; history?: HistoryModel }
) {
  return parseQuickAdd(input, {
    wallets: over?.wallets ?? WALLETS,
    categories: over?.categories ?? CATEGORIES,
    history: over?.history,
    now: NOW,
  })
}

describe('parseQuickAdd — amounts', () => {
  it.each<[string, number]>([
    ['35k', 3500000],
    ['35K', 3500000],
    ['35 k', 3500000],
    ['35 K', 3500000],
    ['35 nghìn', 3500000],
    ['35 ngàn', 3500000],
    ['35ngan', 3500000],
    ['35tr', 3500000000],
    ['1.2tr', 120000000],
    ['1,2tr', 120000000],
    ['1.2 triệu', 120000000],
    ['1,2 trieu', 120000000],
    ['1tr2', 120000000],
    ['1tr25', 125000000],
    ['35000', 3500000],
    ['35.000', 3500000],
    ['35,000', 3500000],
    ['1.200.000', 120000000],
  ])('%s → %d minor units', (input, amount) => {
    expect(parse(input).amount).toBe(amount)
  })

  it('a number with a unit beats a plain number, which stays in the note', () => {
    const r = parse('2 ly cafe 70k')
    expect(r.amount).toBe(7000000)
    expect(r.note).toBe('2 ly cafe')
    expect(r.categoryId).toBe('c-food')
  })

  it('without any unit, the largest plain number wins', () => {
    const r = parse('cafe 35 70')
    expect(r.amount).toBe(7000)
    expect(r.note).toBe('cafe 35')
  })

  it('never reads a unit out of a longer word', () => {
    const milkTea = parse('3 trà sữa 90k')
    expect(milkTea.amount).toBe(9000000)
    expect(milkTea.note).toBe('3 trà sữa')
    expect(milkTea.categoryId).toBe('c-food')
    const rice = parse('5kg gạo 120k')
    expect(rice.amount).toBe(12000000)
    expect(rice.note).toBe('5kg gạo')
  })

  it('digits that belong to a date are never the amount', () => {
    const r = parse('3/12')
    expect(r.amount).toBe(0)
    expect(r.date).toBe('2026-12-03')
    expect(r.note).toBe('')
  })

  it('has no amount when there is no number', () => {
    expect(parse('cafe').amount).toBe(0)
    expect(parse('').amount).toBe(0)
  })
})

describe('parseQuickAdd — dates', () => {
  it.each<[string, string]>([
    ['hôm nay', TODAY],
    ['hom nay', TODAY],
    ['hôm qua', YESTERDAY],
    ['hom qua', YESTERDAY],
    ['hôm kia', TWO_DAYS_AGO],
    ['hom kia', TWO_DAYS_AGO],
    ['3/12', '2026-12-03'],
    ['3-12', '2026-12-03'],
    ['25/11/2026', '2026-11-25'],
    ['25-11-2026', '2026-11-25'],
    // dd/mm without a year is always the current year, today and later included.
    ['4/12', TODAY],
    ['04/12', TODAY],
    ['08/12', '2026-12-08'],
    ['25/12', '2026-12-25'],
    ['08/01', '2026-01-08'],
    ['08/12/2025', '2025-12-08'],
    ['ngày 08/12', '2026-12-08'],
    ['ngay 08/12', '2026-12-08'],
  ])('%s → %s', (input, day) => {
    expect(parse(input).date).toBe(day)
  })

  it('drops "ngày" written before a date, but keeps it elsewhere', () => {
    expect(parse('35k cafe ngày 08/12').note).toBe('cafe')
    expect(parse('35k cơm ngày lễ').note).toBe('cơm ngày lễ')
  })

  it('defaults to today', () => {
    expect(parse('35k').date).toBe(TODAY)
  })

  it('invalid dates are ignored and stay in the note', () => {
    const r = parse('31/2 50k xăng')
    expect(r.date).toBe(TODAY)
    expect(r.note).toContain('31/2')
    expect(r.amount).toBe(5000000)
  })

  it('date words are removed from the note', () => {
    expect(parse('hôm qua 50k grab momo').note).toBe('grab')
  })
})

describe('parseQuickAdd — wallets', () => {
  it('matches wallet names ignoring case, diacritics and spaces', () => {
    const r = parse('1.2tr xăng mbbank')
    expect(r.walletId).toBe('w-mb')
    expect(r.walletMatched).toBe(true)
    expect(parse('1.2tr xăng mb bank').walletId).toBe('w-mb')
    expect(parse('1.2tr xăng MB BANK').walletId).toBe('w-mb')
  })

  it('a single word matches when exactly one wallet has it', () => {
    const r = parse('50k momo')
    expect(r.walletId).toBe('w-momo')
    expect(r.walletMatched).toBe(true)
  })

  it('generic wallet words never match on their own', () => {
    const r = parse('50k bank')
    expect(r.walletMatched).toBe(false)
    expect(r.walletId).toBe('w-cash') // first non-savings wallet
  })

  it('tiền mặt / tien mat / cash resolve to the first CASH wallet', () => {
    expect(parse('20k cafe tiền mặt').walletId).toBe('w-cash')
    expect(parse('20k cafe tien mat').walletId).toBe('w-cash')
    expect(parse('20k cafe cash').walletId).toBe('w-cash')
  })

  it('the longest wallet match wins', () => {
    expect(parse('momo mb bank').walletId).toBe('w-mb')
  })

  it('drops a preposition left dangling before the removed wallet', () => {
    expect(parse('500k qua momo').note).toBe('')
    expect(parse('500k bằng momo').note).toBe('')
    expect(parse('500k từ mbbank').note).toBe('')
  })

  it('defaults to the first non-savings wallet, else the first wallet', () => {
    const r = parse('35k cafe')
    expect(r.walletId).toBe('w-cash')
    expect(r.walletMatched).toBe(false)
    const savingsOnly = parse('35k cafe', {
      wallets: [{ id: 'w-save', name: 'Heo đất', type: 'BANK', purpose: 'SAVINGS' }],
    })
    expect(savingsOnly.walletId).toBe('w-save')
    expect(savingsOnly.walletMatched).toBe(false)
  })

  it('returns a null wallet only when there are no wallets', () => {
    const r = parse('35k cafe', { wallets: [] })
    expect(r.walletId).toBeNull()
  })
})

describe('parseQuickAdd — categories', () => {
  it.each<[string, string]>([
    ['35k cafe', 'c-food'],
    ['35k cà phê', 'c-food'],
    ['35k ca phe', 'c-food'],
    ['35k coffee', 'c-food'],
    ['50k ăn trưa', 'c-food'],
    ['50k an trua', 'c-food'],
    ['30k trà sữa', 'c-food'],
    ['20k bánh mì', 'c-food'],
    ['100k nhậu', 'c-food'],
    ['1.2tr xăng', 'c-transport'],
    ['50k grab', 'c-transport'],
    ['50k taxi', 'c-transport'],
    ['200k gửi xe', 'c-transport'],
    ['20k vé xe', 'c-transport'],
    ['300k sửa xe', 'c-transport'],
    ['150k mua quần', 'c-shopping'],
    ['200k shopee', 'c-shopping'],
    ['120k phim', 'c-entertainment'],
    ['90k thuốc', 'c-health'],
    ['5tr thuê nhà', 'c-housing'],
    ['300k tiền nhà', 'c-housing'],
    ['200k điện', 'c-bills'],
    ['200k điện thoại', 'c-bills'],
    ['200k wifi', 'c-bills'],
    ['20tr du lịch', 'c-travel'],
    ['25tr vé máy bay', 'c-travel'],
    ['500k khoá học', 'c-education'],
    ['120k cắt tóc', 'c-personal'],
    ['20tr lương', 'c-salary'],
    ['20tr salary', 'c-salary'],
    ['5tr freelance', 'c-freelance'],
    ['2tr cổ tức', 'c-invest'],
    ['1tr lãi', 'c-invest'],
    ['500k được tặng', 'c-gift'],
    ['500k lì xì', 'c-gift'],
    ['500k thưởng', 'c-other-inc'],
  ])('%s → %s', (input, categoryId) => {
    expect(parse(input).categoryId).toBe(categoryId)
  })

  it('longer phrases beat shorter ones', () => {
    // "điện thoại" (Bills & Utilities) and "vé máy bay" (Travel) are 2-token
    // keywords; the single-token "điện"/"vé" would map elsewhere or nothing.
    expect(parse('200k tiền điện thoại').categoryId).toBe('c-bills')
    expect(parse('20tr vé máy bay đi đà lạt').categoryId).toBe('c-travel')
  })

  it('typed diacritics must match exactly; bare typing matches without diacritics', () => {
    // "an" has no diacritics → may match "ăn" stripped of its diacritics
    expect(parse('50k an').categoryId).toBe('c-food')
    // "án" carries a diacritic → must equal the keyword "ăn" — it doesn't
    const wrong = parse('50k án')
    expect(wrong.categoryId).toBe('c-other-exp')
    expect(wrong.categoryMatched).toBe(false)
    // exact typing always works
    expect(parse('50k ăn').categoryId).toBe('c-food')
  })

  it('NFD (macOS/iOS) input behaves like NFC', () => {
    const r = parse('hôm qua 1.2tr xăng mbbank'.normalize('NFD'))
    expect(r.amount).toBe(120000000)
    expect(r.walletId).toBe('w-mb')
    expect(r.categoryId).toBe('c-transport')
    expect(r.date).toBe(YESTERDAY)
    expect(r.note).toBe('xăng')
  })

  it("the user's own category names win over the keyword table", () => {
    const own = [...CATEGORIES, { id: 'c-own', name: 'Đổ xăng', type: 'EXPENSE' as const }]
    const r = parse('50k đổ xăng', { categories: own })
    expect(r.categoryId).toBe('c-own')
    expect(r.categoryMatched).toBe(true)
    // category words stay in the note
    expect(r.note).toBe('đổ xăng')
  })

  it('falls back to Other Expense, then the first category of that type', () => {
    const r = parse('50k xyz')
    expect(r.categoryId).toBe('c-other-exp')
    expect(r.categoryMatched).toBe(false)
    expect(parse('50k xyz', { categories: [CATEGORIES[0]] }).categoryId).toBe('c-food')
    expect(parse('50k xyz', { categories: [] }).categoryId).toBeNull()
  })
})

describe('parseQuickAdd — income', () => {
  it('a leading + forces income', () => {
    const r = parse('+500k')
    expect(r.type).toBe('INCOME')
    expect(r.amount).toBe(50000000)
    expect(r.categoryId).toBe('c-other-inc')
    expect(r.categoryMatched).toBe(false)
  })

  it('income keywords keep working with a leading +', () => {
    const r = parse('+500k lương')
    expect(r.type).toBe('INCOME')
    expect(r.categoryId).toBe('c-salary')
    expect(r.categoryMatched).toBe(true)
  })

  it('expense keywords are skipped when income is forced', () => {
    const r = parse('+50k cafe')
    expect(r.type).toBe('INCOME')
    expect(r.categoryMatched).toBe(false)
    expect(r.categoryId).toBe('c-other-inc')
  })

  it('type follows a matched income keyword', () => {
    expect(parse('20tr lương').type).toBe('INCOME')
  })
})

describe('parseQuickAdd — note', () => {
  it('keeps original casing and diacritics and collapses whitespace', () => {
    const r = parse('  35k   Cafe Sữa   ')
    expect(r.note).toBe('Cafe Sữa')
  })

  it('is capped at 500 characters', () => {
    const r = parse(`35k ${'xyzzy '.repeat(120)}`)
    expect(r.note.length).toBe(500)
  })
})

describe('parseQuickAdd — review fixes', () => {
  it.each<[string, string]>([
    ['mua xăng 50k', 'c-transport'],
    ['mua thuốc 80k', 'c-health'],
    ['mua cơm 30k', 'c-food'],
    ['mua sách 120k', 'c-education'],
    ['mua áo 200k', 'c-shopping'],
    ['mua đồ 50k', 'c-shopping'],
  ])('%s → %s ("mua" applies only when nothing stronger matched)', (input, categoryId) => {
    expect(parse(input).categoryId).toBe(categoryId)
  })

  it('partial wallet matches respect diacritics and bare "mat" never matches', () => {
    const r = parse('kính mát 200k')
    expect(r.walletMatched).toBe(false)
    expect(r.walletId).toBe('w-cash') // default wallet
    expect(r.note).toBe('kính mát')
    expect(parse('mat 200k').walletMatched).toBe(false)
    expect(parse('tien mat 200k').walletId).toBe('w-cash') // cash alias still works
  })

  it('part of an accented wallet name also matches when typed without diacritics', () => {
    expect(parse('tiet kiem 500k').walletId).toBe('w-save')
    expect(parse('tiet kiem 500k').note).toBe('')
  })

  it('a consecutive run of wallet name words matches and is fully removed', () => {
    const r = parse('tiết kiệm 500k')
    expect(r.walletId).toBe('w-save')
    expect(r.walletMatched).toBe(true)
    expect(r.note).toBe('')
    expect(parse('vcb 200k').walletId).toBe('w-save')
    expect(parse('momo 50k').walletId).toBe('w-momo') // single bare words keep working
  })

  it('amounts tolerate trailing punctuation', () => {
    expect(parse('cafe 35k.').amount).toBe(3500000)
    expect(parse('cafe 35k.').note).toBe('cafe')
    const comma = parse('cafe 35k, momo')
    expect(comma.amount).toBe(3500000)
    expect(comma.walletId).toBe('w-momo')
    expect(comma.note).toBe('cafe')
  })

  it('date tokens tolerate trailing punctuation', () => {
    const r = parse('3/12, 50k xăng')
    expect(r.date).toBe('2026-12-03')
    expect(r.note).toBe('xăng')
  })

  it('currency marks are parsed and removed from the note', () => {
    expect(parse('35.000đ').amount).toBe(3500000)
    expect(parse('35.000đ').note).toBe('')
    expect(parse('35000d').amount).toBe(3500000)
    expect(parse('35000 vnd').amount).toBe(3500000)
    expect(parse('35000 vnd').note).toBe('')
    expect(parse('35.000 đ').amount).toBe(3500000)
    expect(parse('35.000 đ').note).toBe('')
  })
})

describe('parseQuickAdd — acceptance criteria', () => {
  it('35k cafe', () => {
    expect(parse('35k cafe')).toMatchObject({
      amount: 3500000,
      type: 'EXPENSE',
      categoryId: 'c-food',
      walletId: 'w-cash',
      date: TODAY,
      note: 'cafe',
      walletMatched: false,
      categoryMatched: true,
    })
  })

  it('1.2tr xăng mbbank', () => {
    expect(parse('1.2tr xăng mbbank')).toMatchObject({
      amount: 120000000,
      type: 'EXPENSE',
      categoryId: 'c-transport',
      walletId: 'w-mb',
      date: TODAY,
      note: 'xăng',
      walletMatched: true,
      categoryMatched: true,
    })
  })

  it('hôm qua 50k grab momo is dated yesterday', () => {
    expect(parse('hôm qua 50k grab momo')).toMatchObject({
      amount: 5000000,
      type: 'EXPENSE',
      date: YESTERDAY,
      walletId: 'w-momo',
      categoryId: 'c-transport',
    })
  })
})

describe('parseQuickAdd — learned history', () => {
  // A custom category the user files "đổ xăng" under — not a seeded name, so
  // only the history (or a typed name) can ever pick it.
  const OWN: QuickAddCategory[] = [
    ...CATEGORIES,
    { id: 'c-own-xe', name: 'Chi phí xe', type: 'EXPENSE' },
  ]

  it('the category the user usually chose for this note beats the keyword table', () => {
    const history = buildHistoryModel([histRow('đổ xăng', 'c-own-xe', 3)])
    const r = parse('đổ xăng 70k', { categories: OWN, history })
    expect(r.categoryId).toBe('c-own-xe')
    expect(r.categoryMatched).toBe(true)
    expect(r.type).toBe('EXPENSE')
    expect(r.amount).toBe(7000000)
    expect(r.note).toBe('đổ xăng')
  })

  it('a typed category name still beats the history', () => {
    const history = buildHistoryModel([histRow('đổ xăng', 'c-transport', 3)])
    const own = [...OWN, { id: 'c-own', name: 'Đổ xăng', type: 'EXPENSE' as const }]
    const r = parse('50k đổ xăng', { categories: own, history })
    expect(r.categoryId).toBe('c-own')
    expect(r.categoryMatched).toBe(true)
    expect(r.note).toBe('đổ xăng')
  })

  it('a leading + only allows income categories from the history', () => {
    const history = buildHistoryModel([
      histRow('quà', 'c-other-exp', 4),
      histRow('quà', 'c-gift', 2),
    ])
    const plus = parse('+500k quà', { history })
    expect(plus.categoryId).toBe('c-gift')
    expect(plus.type).toBe('INCOME')
    // Without the +, the majority vote (an expense category) wins and the type follows it.
    const plain = parse('500k quà', { history })
    expect(plain.categoryId).toBe('c-other-exp')
    expect(plain.type).toBe('EXPENSE')
  })

  it('the type follows an income category suggested without a leading +', () => {
    const history = buildHistoryModel([histRow('hoa hồng', 'c-other-inc', 3)])
    const r = parse('500k hoa hồng', { history })
    expect(r.categoryId).toBe('c-other-inc')
    expect(r.type).toBe('INCOME')
  })

  it('falls back to the keyword table when the history has no opinion', () => {
    const history = buildHistoryModel([histRow('đổ xăng', 'c-own-xe', 3)])
    const r = parse('50k grab', { categories: OWN, history })
    expect(r.categoryId).toBe('c-transport')
    expect(r.categoryMatched).toBe(true)
  })

  it('a history suggestion below the threshold is ignored', () => {
    // "quà" alone splits 50/50 across two unrelated notes — no signal, and
    // "quà" is not a keyword either, so the fallback applies.
    const history = buildHistoryModel([
      histRow('quà đầu năm', 'c-gift', 1),
      histRow('quà cưới', 'c-other-exp', 1),
    ])
    const r = parse('500k quà', { history })
    expect(r.categoryId).toBe('c-other-exp')
    expect(r.categoryMatched).toBe(false)
  })
})

describe('parseQuickAdd — keywords for non-seeded category names', () => {
  const CUSTOM: QuickAddCategory[] = [
    { id: 'c-food', name: 'Food & Drinks', type: 'EXPENSE' },
    { id: 'c-fuel', name: 'Fuel', type: 'EXPENSE' },
    { id: 'c-parking', name: 'Parking', type: 'EXPENSE' },
    { id: 'c-taxi', name: 'Taxi', type: 'EXPENSE' },
    { id: 'c-others', name: 'Others', type: 'EXPENSE' },
    { id: 'c-income', name: 'Income', type: 'INCOME' },
  ]

  it.each<[string, string]>([
    ['35k cafe', 'c-food'],
    ['đổ xăng 70k', 'c-fuel'],
    ['50k gửi xe', 'c-parking'],
    ['50k đỗ xe', 'c-parking'],
    ['50k grab', 'c-taxi'],
    ['+20tr lương', 'c-income'],
    ['50k xyz', 'c-others'], // fallback: no "Other Expense", but "Others" exists
  ])('%s → %s', (input, categoryId) => {
    expect(parse(input, { categories: CUSTOM }).categoryId).toBe(categoryId)
  })

  it('prefers a user-owned category over a seeded one with the same name', () => {
    const dup: QuickAddCategory[] = [
      { id: 'c-taxi-seed', name: 'Taxi', type: 'EXPENSE' },
      { id: 'c-taxi-own', name: 'Taxi', type: 'EXPENSE', userId: 'u1' },
    ]
    expect(parse('50k grab', { categories: dup }).categoryId).toBe('c-taxi-own')
    const noOwner: QuickAddCategory[] = [
      { id: 'c-taxi-a', name: 'Taxi', type: 'EXPENSE' },
      { id: 'c-taxi-b', name: 'Taxi', type: 'EXPENSE' },
    ]
    expect(parse('50k grab', { categories: noOwner }).categoryId).toBe('c-taxi-a')
  })
})

test('a day without a year, typed around New Year, is never almost a year ahead', () => {
  const on = (text: string, now: Date) => parseQuickAdd(text, { wallets: WALLETS, categories: CATEGORIES, now }).date
  const newYear = new Date(2027, 0, 1, 16)
  expect(on('78k đồ ăn vặt 31/12', newYear)).toBe('2026-12-31')
  expect(on('78k đồ ăn vặt 5/1', newYear)).toBe('2027-01-05')
  expect(on('78k đồ ăn vặt 31/12/2027', newYear)).toBe('2027-12-31')
})
