/** The groups wallets are split into, in the order every screen shows them. */
export const WALLET_GROUPS = [
  { value: 'SPENDING', label: 'Spending', hint: 'Day-to-day money' },
  { value: 'SAVINGS', label: 'Savings', hint: 'Money set aside' },
  { value: 'INVESTMENT', label: 'Investment', hint: 'Stocks, crypto' },
] as const

export type WalletGroup = (typeof WALLET_GROUPS)[number]['value']
export const WALLET_GROUP_VALUES = ['SPENDING', 'SAVINGS', 'INVESTMENT'] as const satisfies readonly WalletGroup[]

export const walletGroup = (w: { purpose?: string | null }): WalletGroup =>
  WALLET_GROUP_VALUES.find(v => v === w.purpose) ?? 'SPENDING'

export const groupLabel = (value: string) => WALLET_GROUPS.find(g => g.value === value)?.label ?? 'Spending'

/** Spending first, then savings, then investments, keeping each group's own order. */
export const byWalletGroup = <T extends { purpose?: string | null }>(list: T[]): T[] =>
  WALLET_GROUP_VALUES.flatMap(g => list.filter(w => walletGroup(w) === g))
