/**
 * Net worth over time from balance snapshots. Pure, so the route stays thin and the maths is testable.
 * A day's total is the sum of that day's rows; an account with no row that day counts as 0.
 */

const DAY = 86_400_000
/** Vietnam time, the calendar the daily snapshot is taken in. */
export const SNAPSHOT_TZ_OFFSET_MIN = 7 * 60

/** The calendar day (in UTC+7) of an instant, as that day at 12:00 UTC. */
export function snapshotDay(now: Date): Date {
  const l = new Date(now.getTime() + SNAPSHOT_TZ_OFFSET_MIN * 60_000)
  return new Date(Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate(), 12))
}

/** Excel serial day → that day at 12:00 UTC. */
export const excelDay = (serial: number) => new Date(Date.UTC(1899, 11, 30, 12) + Math.floor(serial) * DAY)

export interface SnapshotRow {
  date: Date
  account: string
  walletId: string | null
  label: string
  amount: number
}

export interface AccountInfo {
  key: string
  name: string
  color: string
}

export interface NetWorthPoint {
  /** Epoch ms of the day (12:00 UTC). */
  t: number
  total: number
  values: Record<string, number>
}

const FALLBACK = ['#94A3B8', '#64748B', '#A8A29E', '#78716C']

/** Keeps the last point of each week (or month) when there are too many to draw. */
function thin(points: NetWorthPoint[], max: number): NetWorthPoint[] {
  if (points.length <= max) return points
  const span = (points[points.length - 1].t - points[0].t) / DAY
  const bucket = span / 7 <= max ? 7 : 30.4375
  const out: NetWorthPoint[] = []
  let lastKey: number | null = null
  for (const p of points) {
    const key = Math.floor((p.t - points[0].t) / DAY / bucket)
    if (key === lastKey) out[out.length - 1] = p
    else out.push(p)
    lastKey = key
  }
  // Always keep the first point so the range starts where it should.
  if (out[0] !== points[0]) out.unshift(points[0])
  return out
}

export function buildNetWorth(
  rows: SnapshotRow[],
  wallets: { id: string; name: string; color: string }[],
  opts: { maxPoints?: number } = {},
) {
  const walletById = new Map(wallets.map(w => [w.id, w]))
  const accounts = new Map<string, AccountInfo & { last: number }>()
  const byDay = new Map<number, Record<string, number>>()
  let fallback = 0

  for (const r of rows) {
    const t = r.date.getTime()
    const values = byDay.get(t) ?? {}
    values[r.account] = (values[r.account] ?? 0) + r.amount
    byDay.set(t, values)
    if (!accounts.has(r.account)) {
      const w = r.walletId ? walletById.get(r.walletId) : undefined
      accounts.set(r.account, {
        key: r.account,
        name: w?.name ?? r.label,
        color: w?.color ?? FALLBACK[fallback++ % FALLBACK.length],
        last: 0,
      })
    }
  }

  const points: NetWorthPoint[] = [...byDay.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([t, values]) => ({ t, values, total: Object.values(values).reduce((s, v) => s + v, 0) }))

  const latest = points[points.length - 1]
  // Largest accounts at the bottom of the stack; accounts empty now go last.
  const ordered = [...accounts.values()]
    .map(a => ({ ...a, last: latest?.values[a.key] ?? 0 }))
    .sort((a, b) => b.last - a.last)
    .map(({ key, name, color }) => ({ key, name, color, latest: latest?.values[key] ?? 0 }))

  const first = points[0]
  let peak = first ?? null
  let low = first ?? null
  for (const p of points) {
    if (peak && p.total > peak.total) peak = p
    if (low && p.total < low.total) low = p
  }

  return {
    accounts: ordered,
    points: thin(points, opts.maxPoints ?? 160),
    summary: first
      ? {
          start: first.total,
          end: latest.total,
          change: latest.total - first.total,
          changePct: first.total ? (latest.total - first.total) / Math.abs(first.total) : null,
          peak: { t: peak!.t, total: peak!.total },
          low: { t: low!.t, total: low!.total },
          startT: first.t,
          endT: latest.t,
        }
      : null,
  }
}

export type NetWorth = ReturnType<typeof buildNetWorth>
