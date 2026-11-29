// Follow-up to import-budgetbakers.mjs: nest imported categories under their BudgetBakers group
// and turn the "#label" suffixes written into notes into real labels.
// Usage: node scripts/bb-groups-labels.mjs <export.json> --email you@x.com [--commit]
import fs from 'fs'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

for (const line of fs.readFileSync(process.env.ENV_FILE ?? '.env.local', 'utf-8').split('\n')) {
  const i = line.indexOf('=')
  if (i > 0 && !line.startsWith('#')) process.env[line.slice(0, i).trim()] ??= line.slice(i + 1).trim()
}

const args = process.argv.slice(2)
const data = JSON.parse(fs.readFileSync(args.find((a) => !a.startsWith('--')), 'utf-8'))
const email = args[args.indexOf('--email') + 1]
const commit = args.includes('--commit')
const records = data.records.map((r) => Object.fromEntries(data.recordCols.map((c, i) => [c, r[i]])))

const GROUP_ICONS = {
  'Food & Drinks': 'utensils', Shopping: 'shopping-bag', Housing: 'home', Transportation: 'bus', Vehicle: 'car',
  'Life & Entertainment': 'party-popper', 'Communication, PC': 'monitor', 'Financial expenses': 'circle-dollar-sign',
  Investments: 'trending-up', Income: 'briefcase', Others: 'circle-dot',
}
const LABEL_COLORS = ['#7C6FE8', '#F08A7C', '#5DD6A8', '#FBC54D', '#60A5FA', '#F472B6', '#FB923C', '#34D399']

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) })
const user = await prisma.user.findUniqueOrThrow({ where: { email } })

// --- Groups ---
const groupOf = new Map()
for (const c of data.categories) if (c.group && GROUP_ICONS[c.group]) groupOf.set(c.name, c.group)

const cats = await prisma.category.findMany({ where: { OR: [{ userId: null }, { userId: user.id }] } })
const find = (name, type) => cats.find((c) => c.name === name && c.type === type && !c.parentCategoryId)
const parentsToCreate = []
const updates = []
for (const c of cats.filter((c) => c.userId === user.id && !c.parentCategoryId)) {
  const group = groupOf.get(c.name)
  if (!group || group === c.name) continue
  let parent = find(group, c.type) ?? parentsToCreate.find((p) => p.name === group && p.type === c.type)
  if (!parent) {
    parent = { id: crypto.randomUUID(), userId: user.id, name: group, type: c.type, icon: GROUP_ICONS[group], color: c.color }
    parentsToCreate.push(parent)
  }
  updates.push({ id: c.id, parentCategoryId: parent.id, label: `${c.type[0]}: ${group} › ${c.name}` })
}

// --- Labels ---
const labelNames = [...new Set(records.flatMap((r) => (r.labels ? r.labels.split('|').filter(Boolean) : [])))]
const relabel = []
for (const r of records.filter((r) => r.labels)) {
  const tags = r.labels.split('|').filter(Boolean)
  const base = [r.note, r.payee].filter(Boolean).join(' · ')
  const written = [base, tags.map((l) => `#${l}`).join(' ')].filter(Boolean).join(' ')
  const tx = await prisma.transaction.findFirst({
    where: { userId: user.id, date: new Date(r.date), amount: r.amount, note: written },
    select: { id: true },
  })
  if (tx) relabel.push({ id: tx.id, tags, note: base || null })
}

console.log({
  newParents: parentsToCreate.map((p) => `${p.type[0]}: ${p.name}`),
  nested: updates.length,
  sample: updates.slice(0, 8).map((u) => u.label),
  labels: labelNames,
  taggedRecords: records.filter((r) => r.labels).length,
  matchedTransactions: relabel.length,
})

if (commit) {
  await prisma.$transaction(async (tx) => {
    if (parentsToCreate.length) await tx.category.createMany({ data: parentsToCreate })
    for (const u of updates) await tx.category.update({ where: { id: u.id }, data: { parentCategoryId: u.parentCategoryId } })
    const labelIds = {}
    for (const [i, name] of labelNames.entries()) {
      const l = await tx.label.upsert({
        where: { userId_name: { userId: user.id, name } },
        create: { userId: user.id, name, color: LABEL_COLORS[i % LABEL_COLORS.length] },
        update: {},
      })
      labelIds[name] = l.id
    }
    for (const r of relabel) {
      await tx.transaction.update({
        where: { id: r.id },
        data: { note: r.note, labels: { connect: r.tags.map((t) => ({ id: labelIds[t] })) } },
      })
    }
  }, { timeout: 120000 })
  console.log('Committed.')
} else {
  console.log('Dry run. Re-run with --commit to write.')
}
await prisma.$disconnect()
