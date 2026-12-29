/**
 * Some categories (savings, investments) move the user's own money instead of spending it.
 * Their entries still change the wallet, but stay out of every spending total.
 */
export const countsAsSpending = (t: { type: string; category?: { notSpending?: boolean } | null }) =>
  t.type === 'EXPENSE' && !t.category?.notSpending

/** Prisma filter: drops expenses in those categories and leaves everything else. */
export const WITHOUT_NOT_SPENDING = { NOT: { type: 'EXPENSE' as const, category: { notSpending: true } } }
