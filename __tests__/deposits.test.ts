import { addMonths, dayAt, daysUntil, expectedInterest, parseDepositTable, summarize } from '@/lib/deposits'

// Made-up figures in the shape of a pasted Vietnamese spreadsheet.
const TABLE = [
  'Ngân hàng\tSổ\tNgày gửi\tNgày đến hạn\tSố tiền\tLãi %\tKỳ hạn\tLãi thực',
  'Bank B\tSổ 1\t\t01/10/2026\t10.000.000 đ\t6,6\t6\t330.000 đ',
  'Bank A\tSổ 2\t15/02/2026\t15/08/2026\t20.000.000 đ\t6\t6\t600.000 đ',
  'Bank A\tSổ 3\t01/07/2026\t02/01/2027\t12.000.000 đ\t7\t6\t420.000 đ',
  'Bank A\tSổ 4\t20/09/2026\t\t5.000.000 đ\t7,2\t12\t360.000 đ',
  'Bank B\tSổ 5\t20/09/2026\t20/07/2027\t30.000.000 đ\t7,1\t10\t1.775.000 đ',
  '\t\t\t\t\t\t\t',
  '\t\t\t\t\t\t\t3.485.000 đ',
].join('\n')

describe('deposits', () => {
  it('computes simple interest like the bank does', () => {
    expect(expectedInterest(10_000_000_00, 6.6, 6)).toBe(330_000_00)
    expect(expectedInterest(10_000_000_00, 7.3, 10)).toBe(608_333_33)
  })

  it('adds months, clamping to the month end', () => {
    expect(addMonths(dayAt('2026-01-31'), 1).toISOString().slice(0, 10)).toBe('2026-02-28')
    expect(addMonths(dayAt('2026-10-01'), -6).toISOString().slice(0, 10)).toBe('2026-04-01')
  })

  it('parses a pasted spreadsheet table', () => {
    const { rows, errors } = parseDepositTable(TABLE)
    expect(errors).toEqual([])
    expect(rows).toHaveLength(5)
    expect(rows[0]).toMatchObject({ bank: 'Bank B', principal: 10_000_000_00, rate: 6.6, termMonths: 6, startDate: '2026-04-01', maturityDate: '2026-10-01', interest: null })
    expect(rows[2]).toMatchObject({ startDate: '2026-07-01', maturityDate: '2027-01-02' })
    expect(rows[3]).toMatchObject({ maturityDate: '2027-09-20' })
  })

  it('treats a rounded interest figure as the formula, keeps a different one', () => {
    // 10.000.000 × 7,3% × 10/12 = 608.333,33 → the sheet shows 608.333
    expect(parseDepositTable('X\tY\t01/01/2026\t\t10.000.000\t7,3\t10\t608.333')).toMatchObject({ rows: [{ interest: null }] })
    expect(parseDepositTable('X\tY\t01/01/2026\t\t10.000.000\t6\t6\t310.000').rows[0].interest).toBe(310_000_00)
  })

  it('reports bad rows with their line', () => {
    const { rows, errors } = parseDepositTable('X\tY\t31/02/2026\t\t1.000.000\t6\t6\nX\tZ\t\t\t1.000.000\t6\t6')
    expect(rows).toHaveLength(0)
    expect(errors.map(e => e.line)).toEqual([1, 2])
  })

  it('summarizes active deposits', () => {
    const { rows } = parseDepositTable(TABLE)
    const deps = rows.map((r, i) => ({ ...r, status: (i === 1 ? 'CLOSED' : 'ACTIVE') as 'ACTIVE' | 'CLOSED' }))
    const s = summarize(deps, dayAt('2026-12-20'))
    expect(s.count).toBe(4)
    expect(s.principal).toBe(57_000_000_00)
    expect(s.next?.name).toBe('Sổ 1') // matured 01/10, still open
    expect(s.dueSoon.map(d => d.maturityDate)).toEqual(['2026-10-01', '2027-01-02'])
    expect(s.byBank[0].bank).toBe('Bank B')
    expect(daysUntil('2027-01-02', dayAt('2026-12-20'))).toBe(13)
  })
})

describe('bank matching', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { findBank, bankChoices } = require('@/components/deposits/types')
  const wallets = [
    { id: '1', name: 'Cash', color: '#0f0', type: 'CASH', purpose: 'SPENDING' },
    { id: '2', name: 'ABBank', color: '#00897B', type: 'BANK', purpose: 'SAVINGS' },
    { id: '3', name: 'Đông Á', color: '#123456', type: 'BANK', purpose: 'SPENDING' },
  ]
  it('matches names ignoring case, spaces and accents', () => {
    expect(findBank(wallets, 'Abbank')?.id).toBe('2')
    expect(findBank(wallets, ' AB Bank ')?.id).toBe('2')
    expect(findBank(wallets, 'dong a')?.id).toBe('3')
    expect(findBank(wallets, 'Cake')).toBeNull()
    expect(findBank(wallets, '')).toBeNull()
  })
  it('lists savings wallets, then banks, then the rest', () => {
    expect(bankChoices(wallets).map((w: { id: string }) => w.id)).toEqual(['2', '3', '1'])
  })
})
