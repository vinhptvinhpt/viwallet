/** The sections the Export dialog offers, in sheet order. Client-safe (no Prisma). */
export const EXPORT_PARTS = [
  { key: 'transactions', label: 'Transactions', desc: 'Income and expenses' },
  { key: 'transfers', label: 'Transfers', desc: 'Moves between wallets' },
  { key: 'deposits', label: 'Deposits', desc: 'Term deposits' },
  { key: 'wallets', label: 'Wallets', desc: 'Balances and settings' },
  { key: 'balances', label: 'Balance history', desc: 'Recorded balance of each account by day' },
  { key: 'income', label: 'Income by source', desc: 'Monthly income you recorded by source' },
  { key: 'debts', label: 'Debts', desc: 'Debts and their payments' },
  { key: 'goals', label: 'Goals', desc: 'Savings goals and contributions' },
  { key: 'budgets', label: 'Budgets', desc: 'Budget limits' },
  { key: 'trips', label: 'Trips', desc: 'Trips with total spent' },
  { key: 'recurring', label: 'Recurring', desc: 'Recurring transactions and bills' },
  { key: 'categories', label: 'Categories', desc: 'Category list' },
] as const

export type ExportPart = (typeof EXPORT_PARTS)[number]['key']
export const isExportPart = (s: string): s is ExportPart => EXPORT_PARTS.some(p => p.key === s)
