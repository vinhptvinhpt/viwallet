export interface BankWallet {
  id: string
  name: string
  color: string
  type?: string
  purpose?: string
}

export interface Deposit {
  id: string
  walletId: string | null
  wallet: BankWallet | null
  bank: string
  name: string
  principal: number
  currency: string
  rate: number
  termMonths: number
  startDate: string
  maturityDate: string
  interest: number | null
  note: string | null
  status: 'ACTIVE' | 'CLOSED'
  closedAt: string | null
  createdAt: string
}

/** Banks as the user set them up in Settings > Wallets: savings and bank-type wallets first, investments last. */
export function bankChoices(wallets: BankWallet[]) {
  const rank = (w: BankWallet) => (w.purpose === 'SAVINGS' ? 0 : w.purpose === 'INVESTMENT' ? 3 : w.type === 'BANK' ? 1 : 2)
  return [...wallets].sort((a, b) => rank(a) - rank(b))
}

/** Matches a typed or pasted bank name to a wallet, ignoring case, spaces and accents. */
export function findBank(wallets: BankWallet[], name: string) {
  const key = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').replace(/\s+/g, '').toLowerCase()
  const k = key(name)
  return k ? wallets.find(w => key(w.name) === k) ?? null : null
}
