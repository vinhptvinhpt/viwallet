import { buildNetWorth, excelDay, snapshotDay } from '@/lib/networth'

const day = (s: string) => new Date(`${s}T12:00:00Z`)
const row = (d: string, account: string, amount: number, walletId: string | null = account) =>
  ({ date: day(d), account, walletId, label: walletId ? `old ${account}` : account.replace('label:', ''), amount })

describe('net worth', () => {
  it('reads Excel serial dates', () => {
    expect(excelDay(45738).toISOString()).toBe('2025-03-22T12:00:00.000Z')
    expect(excelDay(46376).toISOString()).toBe('2026-12-20T12:00:00.000Z')
  })

  it('takes the snapshot day in Vietnam time', () => {
    expect(snapshotDay(new Date('2026-12-20T16:55:00Z')).toISOString()).toBe('2026-12-20T12:00:00.000Z')
    expect(snapshotDay(new Date('2026-12-20T17:05:00Z')).toISOString()).toBe('2026-12-21T12:00:00.000Z')
  })

  it('sums each day, counting a missing account as 0', () => {
    const nw = buildNetWorth(
      [
        row('2026-01-01', 'w1', 100), row('2026-01-01', 'label:Lending', 50, null),
        row('2026-01-05', 'w1', 120),
        row('2026-01-09', 'w1', 90), row('2026-01-09', 'w2', 40),
      ],
      [{ id: 'w1', name: 'Cake', color: '#8E24AA' }, { id: 'w2', name: 'ABBank', color: '#00897B' }],
    )
    expect(nw.points.map(p => p.total)).toEqual([150, 120, 130])
    expect(nw.points[1].values).toEqual({ w1: 120 })
    // Current wallet names and colours win; accounts without a wallet keep their label.
    expect(nw.accounts).toEqual([
      { key: 'w1', name: 'Cake', color: '#8E24AA', latest: 90 },
      { key: 'w2', name: 'ABBank', color: '#00897B', latest: 40 },
      { key: 'label:Lending', name: 'Lending', color: '#94A3B8', latest: 0 },
    ])
    expect(nw.summary).toMatchObject({ start: 150, end: 130, change: -20, peak: { total: 150 }, low: { total: 120 } })
  })

  it('thins long daily series to one point per week, keeping the first and last', () => {
    const rows = Array.from({ length: 400 }, (_, i) => ({
      date: new Date(Date.UTC(2026, 0, 1 + i, 12)), account: 'w', walletId: 'w', label: 'W', amount: i,
    }))
    const nw = buildNetWorth(rows, [], { maxPoints: 100 })
    expect(nw.points.length).toBeLessThanOrEqual(100)
    expect(nw.points[0].total).toBe(0)
    expect(nw.points[nw.points.length - 1].total).toBe(399)
    expect(nw.summary?.end).toBe(399)
  })

  it('handles no data', () => {
    expect(buildNetWorth([], [])).toEqual({ accounts: [], points: [], summary: null })
  })
})
