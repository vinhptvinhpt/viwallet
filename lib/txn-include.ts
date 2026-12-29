export const TX_INCLUDE = {
  category: { select: { id: true, name: true, icon: true, color: true, notSpending: true } },
  wallet: { select: { id: true, name: true, currency: true, color: true } },
  trip: { select: { id: true, name: true } },
  labels: { select: { id: true, name: true, color: true } },
} as const
