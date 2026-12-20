/**
 * Term deposits (sổ tiết kiệm). Pure helpers shared by the API and the page.
 * Amounts are minor units (×100), like everywhere else in the app.
 * Dates are stored at 12:00 UTC so the calendar day is the same in every timezone from UTC−11 to UTC+11.
 */

const DAY = 86_400_000

export interface DepositLike {
  bank: string
  principal: number
  rate: number
  termMonths: number
  startDate: string | Date
  maturityDate: string | Date
  interest: number | null
  status: 'ACTIVE' | 'CLOSED'
}

/** yyyy-mm-dd (or a Date) → that calendar day at 12:00 UTC. */
export function dayAt(input: string | Date): Date {
  if (input instanceof Date) return new Date(Date.UTC(input.getUTCFullYear(), input.getUTCMonth(), input.getUTCDate(), 12))
  const [y, m, d] = input.slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d, 12))
}

export const isoDay = (d: string | Date) => new Date(d).toISOString().slice(0, 10)

/** Adds calendar months, clamping to the month's last day (31 Jan + 1 → 28/29 Feb). */
export function addMonths(d: Date, months: number): Date {
  const y = d.getUTCFullYear()
  const m = d.getUTCMonth() + months
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  return new Date(Date.UTC(y, m, Math.min(d.getUTCDate(), last), 12))
}

/** Simple interest paid at maturity: principal × rate% × months / 12, rounded to the minor unit. */
export const expectedInterest = (principal: number, rate: number, termMonths: number) =>
  Math.round((principal * rate * termMonths) / 1200)

export const interestOf = (d: Pick<DepositLike, 'principal' | 'rate' | 'termMonths' | 'interest'>) =>
  d.interest ?? expectedInterest(d.principal, d.rate, d.termMonths)

/** Fills whichever of start / maturity is missing from the other and the term. */
export function resolveDates(start: Date | null, maturity: Date | null, termMonths: number) {
  if (start && maturity) return { startDate: start, maturityDate: maturity }
  if (start) return { startDate: start, maturityDate: addMonths(start, termMonths) }
  if (maturity) return { startDate: addMonths(maturity, -termMonths), maturityDate: maturity }
  return null
}

export function daysUntil(maturity: string | Date, now: Date) {
  return Math.round((dayAt(new Date(maturity)).getTime() - dayAt(now).getTime()) / DAY)
}

/** Share of the term elapsed, 0..1. */
export function progressOf(start: string | Date, maturity: string | Date, now: Date) {
  const s = new Date(start).getTime()
  const e = new Date(maturity).getTime()
  if (e <= s) return 1
  return Math.min(1, Math.max(0, (now.getTime() - s) / (e - s)))
}

export function summarize<T extends DepositLike>(deposits: T[], now: Date) {
  const active = deposits.filter(d => d.status === 'ACTIVE')
  let principal = 0
  let interest = 0
  let rateWeight = 0
  let accrued = 0
  const banks = new Map<string, { bank: string; principal: number; interest: number; count: number }>()
  for (const d of active) {
    const i = interestOf(d)
    principal += d.principal
    interest += i
    rateWeight += d.principal * d.rate
    accrued += Math.round(i * progressOf(d.startDate, d.maturityDate, now))
    const b = banks.get(d.bank) ?? { bank: d.bank, principal: 0, interest: 0, count: 0 }
    b.principal += d.principal
    b.interest += i
    b.count++
    banks.set(d.bank, b)
  }
  const upcoming = [...active].sort((a, b) => new Date(a.maturityDate).getTime() - new Date(b.maturityDate).getTime())
  return {
    count: active.length,
    principal,
    interest,
    accrued,
    atMaturity: principal + interest,
    avgRate: principal > 0 ? rateWeight / principal : 0,
    next: upcoming[0] ?? null,
    /** Active deposits maturing within 30 days, matured ones included. */
    dueSoon: upcoming.filter(d => daysUntil(d.maturityDate, now) <= 30),
    byBank: [...banks.values()].sort((a, b) => b.principal - a.principal),
  }
}

// ---------------------------------------------------------------------------
// Paste import: a table copied from a spreadsheet.
// Columns: Bank | Name | Start | Maturity | Amount | Rate % | Term (months) | Interest (optional)
// ---------------------------------------------------------------------------

export interface ParsedDeposit {
  bank: string
  name: string
  principal: number
  rate: number
  termMonths: number
  startDate: string
  maturityDate: string
  interest: number | null
}

/** "85.000.000 đ" / "85,000,000" / "85000000" → minor units. Vietnamese dong has no decimals. */
function parseMoney(s: string): number | null {
  const digits = s.replace(/[^\d]/g, '')
  return digits ? Number(digits) * 100 : null
}

/** "8,7" / "8.7" / "8.7%" → 8.7 */
function parseRate(s: string): number | null {
  const n = Number(s.replace('%', '').replace(',', '.').trim())
  return Number.isFinite(n) && n > 0 && n < 100 ? n : null
}

/** dd/mm/yyyy, d-m-yyyy or yyyy-mm-dd → Date at 12:00 UTC. */
function parseDate(s: string): Date | null {
  const t = s.trim()
  let m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/)
  if (m) return validDate(+m[3], +m[2], +m[1])
  m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (m) return validDate(+m[1], +m[2], +m[3])
  return null
}

function validDate(y: number, mo: number, d: number) {
  const date = new Date(Date.UTC(y, mo - 1, d, 12))
  return date.getUTCMonth() === mo - 1 && date.getUTCDate() === d ? date : null
}

export function parseDepositTable(text: string) {
  const rows: ParsedDeposit[] = []
  /** Source line (1-based) of each row, for error messages added later. */
  const lines: number[] = []
  const errors: { line: number; reason: string }[] = []
  text.split(/\r?\n/).forEach((raw, i) => {
    if (!raw.trim()) return
    const cells = (raw.includes('\t') ? raw.split('\t') : raw.split(/\s{2,}|;/)).map(c => c.trim())
    if (cells.filter(Boolean).length < 4) return // blank or totals row
    const [bank, name, start, maturity, amount, rate, term, interest] = cells
    const principal = parseMoney(amount ?? '')
    const r = parseRate(rate ?? '')
    const months = Number((term ?? '').trim())
    if (principal === null && r === null) return // header row
    const line = i + 1
    if (!bank) return void errors.push({ line, reason: 'Missing bank' })
    if (!principal) return void errors.push({ line, reason: 'Missing amount' })
    if (r === null) return void errors.push({ line, reason: 'Invalid rate' })
    if (!Number.isInteger(months) || months < 1 || months > 120) return void errors.push({ line, reason: 'Invalid term' })
    const s = start ? parseDate(start) : null
    const e = maturity ? parseDate(maturity) : null
    if ((start && !s) || (maturity && !e)) return void errors.push({ line, reason: 'Invalid date (use dd/mm/yyyy)' })
    const dates = resolveDates(s, e, months)
    if (!dates) return void errors.push({ line, reason: 'Needs a start or maturity date' })
    const given = interest ? parseMoney(interest) : null
    const computed = expectedInterest(principal, r, months)
    lines.push(line)
    rows.push({
      bank,
      name: name || `${months} months`,
      principal,
      rate: r,
      termMonths: months,
      startDate: isoDay(dates.startDate),
      maturityDate: isoDay(dates.maturityDate),
      // Keep the bank's figure only when it differs from the formula by more than 1 đồng.
      interest: given !== null && Math.abs(given - computed) > 100 ? given : null,
    })
  })
  return { rows, errors, lines }
}
