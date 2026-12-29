/** Pure rules for settling a deposit and reconciling a wallet. Amounts are minor units (×100). */

export interface CategoryLike { id: string; name: string; type: string; userId?: string | null }

const key = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().trim()

/** First category of `type` matching `names` in order; the user's own beats a seeded one. Else any of that type. */
export function pickCategory<T extends CategoryLike>(categories: T[], type: 'EXPENSE' | 'INCOME', names: string[]): T | null {
  const pool = categories.filter(c => c.type === type)
  for (const name of names) {
    const hits = pool.filter(c => key(c.name) === key(name))
    if (hits.length) return hits.find(c => c.userId != null) ?? hits[0]
  }
  return pool[0] ?? null
}

export const INTEREST_CATEGORIES = [
  'Lãi tiết kiệm', 'Tiền lãi', 'Lãi', 'Interests, dividends', 'Interest', 'Savings interest', 'Investment', 'Other Income', 'Income',
]
export const UNRECORDED_EXPENSE = ['Chưa ghi', 'Unrecorded', 'Other Expense', 'Others']
export const UNRECORDED_INCOME = ['Chưa ghi', 'Unrecorded', 'Other Income', 'Income']

/**
 * What settling moves. The principal is already part of the bank wallet's
 * balance, so only the interest is new money there; the principal moves only
 * when the bank paid into another wallet.
 */
export function settlePlan(principal: number, received: number, bankWalletId: string | null, toWalletId: string) {
  return {
    interest: received - principal,
    movePrincipal: bankWalletId !== null && bankWalletId !== toWalletId,
  }
}

export type ReconcileMode = 'RECORD' | 'ADJUST'

/** Savings and investment wallets change in value without spending, so they default to a plain adjustment. */
export const defaultReconcileMode = (purpose: string): ReconcileMode => (purpose === 'SPENDING' ? 'RECORD' : 'ADJUST')

export function reconcileEntry(current: number, actual: number) {
  const diff = Math.round(actual) - Math.round(current)
  if (diff === 0) return null
  return { diff, amount: Math.abs(diff), type: diff > 0 ? ('INCOME' as const) : ('EXPENSE' as const) }
}
