export type { User, Wallet, Category, Transaction, Budget, Trip, RecurringRule, Label } from '@prisma/client'

export interface LabelRef {
  id: string
  name: string
  color: string
}

export interface CategoryWithUsage {
  id: string
  userId: string | null
  name: string
  icon: string
  color: string
  type: 'EXPENSE' | 'INCOME'
  parentCategoryId: string | null
  sortOrder: number
  notSpending: boolean
  usage: number
}

export interface TransactionWithRelations {
  id: string
  amount: number
  currency: string
  exchangeRate: number | null
  convertedAmount: number
  type: string
  date: string
  note: string | null
  photos: string[]
  category: { id: string; name: string; icon: string; color: string; notSpending?: boolean }
  wallet: { id: string; name: string; currency: string; color: string }
  trip: { id: string; name: string } | null
  labels?: LabelRef[]
}

export interface BudgetWithSpent {
  id: string
  name: string
  type: string
  amount: number
  currency: string
  alertThreshold: number
  category: { id: string; name: string; icon: string; color: string } | null
  spent: number
}
