// Usage: node scripts/import-budgetbakers.mjs <export.json> [--email you@x.com] [--commit]
// Without --commit it only prints the plan (dry run).
import fs from 'fs'
import { randomUUID } from 'crypto'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

for (const line of fs.readFileSync(process.env.ENV_FILE ?? '.env.local', 'utf-8').split('\n')) {
  const i = line.indexOf('=')
  if (i > 0 && !line.startsWith('#')) process.env[line.slice(0, i).trim()] ??= line.slice(i + 1).trim()
}

const args = process.argv.slice(2)
const file = args.find((a) => !a.startsWith('--'))
const email = args.includes('--email') ? args[args.indexOf('--email') + 1] : null
const commit = args.includes('--commit')
const data = JSON.parse(fs.readFileSync(file, 'utf-8'))
const COLS = data.recordCols
const records = data.records.map((r) => Object.fromEntries(COLS.map((c, i) => [c, r[i]])))

const ICONS = {
  'Food & Drinks': 'utensils', 'Bar, cafe': 'coffee', 'Shopping': 'shopping-bag', 'Pets, animals': 'paw-print',
  'Clothes & shoes': 'shirt', 'Drug-store, chemist': 'pill', 'Health and beauty': 'sparkles',
  'Health care, doctor': 'heart-pulse', 'Electronics, accessories': 'laptop', 'Home, garden': 'flower-2',
  'Gifts, joy': 'gift', 'Charity, gifts': 'gift', 'Gifts': 'gift', 'Stationery, tools': 'pencil', 'Free time': 'smile',
  'Housing': 'home', 'Energy, utilities': 'bolt', 'Maintenance, repairs': 'wrench', 'Services': 'hand-helping',
  'Internet': 'wifi', 'Telephony, mobile phone': 'smartphone', 'Software, apps, games': 'gamepad-2',
  'Communication, PC': 'monitor', 'Taxi': 'car-taxi-front', 'Public transport': 'bus', 'Transportation': 'car',
  'Long distance': 'train', 'Business trips': 'briefcase', 'Holiday, trips, hotels': 'plane',
  'Vehicle': 'car', 'Fuel': 'fuel', 'Parking': 'square-parking', 'Vehicle maintenance': 'wrench',
  'Vehicle insurance': 'shield', 'Leasing': 'key', 'Active sport, fitness': 'dumbbell',
  'Education, development': 'graduation-cap', 'Books, audio, subscriptions': 'book', 'Hobbies': 'palette',
  'Wellness, beauty': 'scissors', 'Life & Entertainment': 'party-popper', 'Culture, sport events': 'ticket',
  'Life events': 'cake', 'Lottery, gambling': 'dice-5', 'Charges, Fees': 'receipt', 'Taxes': 'landmark',
  'Financial expenses': 'circle-dollar-sign', 'Savings': 'piggy-bank', 'Investments': 'trending-up',
  'Financial investments': 'trending-up', 'Collections': 'gem', 'Income': 'briefcase',
  'Refunds (tax, purchase)': 'rotate-ccw', 'Lending, renting': 'handshake', 'Sale': 'tag',
  'Transfer, withdraw': 'arrow-left-right', 'Others': 'circle-dot', 'Missing': 'circle-help',
}
const PALETTE = ['#F08A7C', '#FBC54D', '#5DD6A8', '#7C6FE8', '#60A5FA', '#F472B6', '#34D399', '#FB923C', '#A78BFA', '#22D3EE']

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) })

const users = await prisma.user.findMany({ select: { id: true, email: true, baseCurrency: true } })
const user = email ? users.find((u) => u.email === email) : users.length === 1 ? users[0] : null
if (!user) {
  console.log('Pick a user with --email:', users.map((u) => u.email))
  process.exit(1)
}
console.log('Target user:', user.email, 'baseCurrency:', user.baseCurrency)

const existingWallets = await prisma.wallet.findMany({ where: { userId: user.id } })
const clash = existingWallets.filter((w) => data.accounts.some((a) => a.name === w.name))
if (clash.length) {
  console.log('Abort: wallets already exist:', clash.map((w) => w.name))
  process.exit(1)
}

// Wallets
const walletIdByAcc = []
const wallets = data.accounts.map((a, i) => {
  const id = randomUUID()
  walletIdByAcc[i] = id
  const sum = records.filter((r) => r.acc === i).reduce((s, r) => s + (r.type === 0 ? r.amount : -r.amount), 0)
  return {
    id, userId: user.id, name: a.name, color: a.color, currency: a.currency ?? 'VND',
    type: a.accountType === 1 ? 'CASH' : 'BANK', initialBalance: a.initAmount, currentBalance: a.initAmount + sum,
    archived: a.archived, excludeFromTotal: a.excludeFromStats, sortOrder: i,
    icon: a.accountType === 1 ? 'wallet' : 'landmark',
  }
})

// Transfers: pair both sides by transferNo when both accounts are ours
const byTransfer = new Map()
for (const r of records) if (r.transferNo) (byTransfer.get(r.transferNo) ?? byTransfer.set(r.transferNo, []).get(r.transferNo)).push(r)
const paired = new Set()
const transfers = []
const noteOf = (r) => {
  const parts = [r.note, r.payee].filter(Boolean)
  const tags = r.labels ? r.labels.split('|').filter(Boolean).map((l) => `#${l}`).join(' ') : ''
  return [parts.join(' · '), tags].filter(Boolean).join(' ') || null
}
for (const pair of byTransfer.values()) {
  const out = pair.find((r) => r.type === 1)
  const inn = pair.find((r) => r.type === 0)
  if (pair.length !== 2 || !out || !inn || out.acc === inn.acc) continue
  paired.add(out).add(inn)
  transfers.push({
    id: randomUUID(), userId: user.id, fromWalletId: walletIdByAcc[out.acc], toWalletId: walletIdByAcc[inn.acc],
    amount: out.amount, toAmount: inn.amount, date: new Date(out.date), note: noteOf(out) ?? noteOf(inn),
  })
}

// Categories: one per (name, txType) actually used; reuse an existing system/user category with the same name+type
const existingCats = await prisma.category.findMany({ where: { OR: [{ userId: null }, { userId: user.id }] } })
const catKey = (name, type) => `${type}|${name.toLowerCase()}`
const catIdByKey = new Map(existingCats.map((c) => [catKey(c.name, c.type), c.id]))
const newCats = []
const txs = []
for (const r of records) {
  if (paired.has(r)) continue
  const bbCat = data.categories[r.cat]
  const type = r.type === 0 ? 'INCOME' : 'EXPENSE'
  const key = catKey(bbCat.name, type)
  if (!catIdByKey.has(key)) {
    const id = randomUUID()
    catIdByKey.set(key, id)
    const color = bbCat.color && bbCat.color.toLowerCase() !== '#cccccc' ? bbCat.color : PALETTE[newCats.length % PALETTE.length]
    newCats.push({ id, userId: user.id, name: bbCat.name, icon: ICONS[bbCat.name] ?? 'circle-dot', color, type, sortOrder: 100 + newCats.length })
  }
  txs.push({
    id: randomUUID(), userId: user.id, walletId: walletIdByAcc[r.acc], categoryId: catIdByKey.get(key), type,
    amount: r.amount, currency: data.accounts[r.acc].currency ?? 'VND', convertedAmount: r.amount,
    date: new Date(r.date), note: noteOf(r), photos: [], withPeople: [],
  })
}

console.log({
  wallets: wallets.map((w) => `${w.name} [${w.type}] init=${w.initialBalance / 100} balance=${w.currentBalance / 100}`),
  newCategories: newCats.map((c) => `${c.type[0]}:${c.name}`).join(', '),
  reusedCategories: existingCats.filter((c) => txs.some((t) => t.categoryId === c.id)).map((c) => c.name),
  transactions: txs.length, transfers: transfers.length, totalRecords: records.length, pairedRecords: paired.size,
})

if (!commit) {
  console.log('Dry run. Re-run with --commit to write.')
  await prisma.$disconnect()
  process.exit(0)
}

await prisma.$transaction(async (tx) => {
  await tx.wallet.createMany({ data: wallets })
  await tx.category.createMany({ data: newCats })
  for (let i = 0; i < txs.length; i += 1000) await tx.transaction.createMany({ data: txs.slice(i, i + 1000) })
  await tx.transfer.createMany({ data: transfers })
}, { timeout: 120000 })
console.log('Committed.')
await prisma.$disconnect()
