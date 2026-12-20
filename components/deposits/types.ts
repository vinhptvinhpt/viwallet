export interface Deposit {
  id: string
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
