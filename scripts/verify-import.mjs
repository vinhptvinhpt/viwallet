import fs from 'fs'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
for (const line of fs.readFileSync('.env.local', 'utf-8').split('\n')) { const i = line.indexOf('='); if (i > 0 && !line.startsWith('#')) process.env[line.slice(0, i).trim()] ??= line.slice(i + 1).trim() }
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) })
const u = await prisma.user.findUnique({ where: { email: process.argv[2] } })
for (const w of await prisma.wallet.findMany({ where: { userId: u.id } })) {
  const inc = (await prisma.transaction.aggregate({ where: { walletId: w.id, type: 'INCOME' }, _sum: { amount: true } }))._sum.amount ?? 0
  const exp = (await prisma.transaction.aggregate({ where: { walletId: w.id, type: 'EXPENSE' }, _sum: { amount: true } }))._sum.amount ?? 0
  const tin = (await prisma.transfer.aggregate({ where: { toWalletId: w.id }, _sum: { toAmount: true } }))._sum.toAmount ?? 0
  const tout = (await prisma.transfer.aggregate({ where: { fromWalletId: w.id }, _sum: { amount: true } }))._sum.amount ?? 0
  console.log(w.name, 'stored', w.currentBalance / 100, 'recomputed', (w.initialBalance + inc - exp + tin - tout) / 100)
}
console.log('tx', await prisma.transaction.count({ where: { userId: u.id } }), 'transfers', await prisma.transfer.count({ where: { userId: u.id } }), 'userCats', await prisma.category.count({ where: { userId: u.id } }))
const max = await prisma.transaction.findFirst({ where: { userId: u.id }, orderBy: { amount: 'desc' }, select: { amount: true, note: true } })
console.log('largest tx', max.amount / 100, max.note)
await prisma.$disconnect()
