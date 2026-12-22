/** What a transaction does to its wallet's balance (minor units). */
export const balanceEffect = (type: string, amount: number) => (type === 'INCOME' ? amount : -amount)
