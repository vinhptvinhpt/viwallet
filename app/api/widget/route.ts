import { NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { WITHOUT_NOT_SPENDING } from '@/lib/spending'
import { deviceUser } from '@/lib/device-token'
import { loadFavorites } from '@/lib/favorites-data'
import { daysUntil, interestOf } from '@/lib/deposits'
import { parseQuickAdd } from '@/lib/quick-add'
import { buildHistoryModel } from '@/lib/quick-add-history'

export const dynamic = 'force-dynamic'

// The Android widget's only endpoint. A device token can read these totals, add
// a transaction, and undo one it has just added. Nothing else accepts the token.
const unauthorized = () => NextResponse.json({ error: 'Not connected' }, { status: 401 })
const UNDO_MS = 10 * 60_000
const FAVORITES = 6

const tzOf = (v: unknown) => {
  const n = Number(v)
  return Number.isInteger(n) && Math.abs(n) <= 840 ? n : 420 // minutes east of UTC; Vietnam
}

export async function GET(request: Request) {
  const userId = await deviceUser(request)
  if (!userId) return unauthorized()
  const tz = tzOf(new URL(request.url).searchParams.get('tz') ?? undefined) * 60_000
  const now = new Date()
  const local = new Date(now.getTime() + tz)
  const dayStart = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - tz)
  const monthStart = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - tz)

  const spent = (gte: Date) => prisma.transaction.aggregate({
    where: { userId, type: 'EXPENSE', date: { gte, lte: new Date(dayStart.getTime() + 86_400_000 - 1) }, ...WITHOUT_NOT_SPENDING },
    _sum: { convertedAmount: true },
  })
  const [today, month, favorites, deposit] = await Promise.all([
    spent(dayStart), spent(monthStart), loadFavorites(userId, FAVORITES),
    prisma.termDeposit.findFirst({
      where: { userId, status: 'ACTIVE' }, orderBy: { maturityDate: 'asc' },
      include: { wallet: { select: { name: true } } },
    }),
  ])
  return NextResponse.json({
    today: today._sum.convertedAmount ?? 0,
    month: month._sum.convertedAmount ?? 0,
    favorites: favorites.slice(0, FAVORITES).map(f => ({ key: f.key, label: f.label, amount: f.amount, type: f.type })),
    deposit: deposit && {
      name: `${deposit.wallet?.name ?? deposit.bank} · ${deposit.name}`,
      total: deposit.principal + interestOf(deposit),
      days: daysUntil(deposit.maturityDate, local),
    },
  })
}

const input = z.object({
  /** Made by the phone; repeating a request with the same id never saves twice. */
  id: z.string().uuid(),
  tz: z.number().optional(),
  text: z.string().trim().min(1).max(300).optional(),
  favorite: z.string().max(800).optional(),
}).refine(b => !!b.text !== !!b.favorite)

export async function POST(request: Request) {
  const userId = await deviceUser(request)
  if (!userId) return unauthorized()
  const parsed = input.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  const { id, text, favorite } = parsed.data
  const tz = tzOf(parsed.data.tz)

  const [wallets, categories] = await Promise.all([
    prisma.wallet.findMany({ where: { userId, archived: false }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] }),
    prisma.category.findMany({
      where: { OR: [{ userId }, { userId: null }] }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    }),
  ])

  let entry: { type: 'EXPENSE' | 'INCOME'; amount: number; categoryId: string | null; walletId: string | null; note: string }
  let date = new Date()
  if (favorite) {
    const f = (await loadFavorites(userId, 50)).find(x => x.key === favorite)
    if (!f) return NextResponse.json({ error: 'This favorite changed. Refresh the widget.' }, { status: 409 })
    entry = f
  } else {
    const groups = await prisma.transaction.groupBy({
      by: ['note', 'categoryId'],
      where: { userId, type: { in: ['EXPENSE', 'INCOME'] }, note: { not: null } },
      _count: { _all: true },
    })
    const history = buildHistoryModel(groups.flatMap(g => (g.note?.trim() ? [{ note: g.note, categoryId: g.categoryId, count: g._count._all }] : [])))
    // The parser reads the server's local calendar: shift "now" so that it shows the phone's day.
    const phoneNow = new Date(date.getTime() + (tz + date.getTimezoneOffset()) * 60_000)
    const p = parseQuickAdd(text!, { wallets, categories, history, now: phoneNow })
    if (p.amount <= 0) return NextResponse.json({ error: 'Type an amount, e.g. 35k cafe' }, { status: 400 })
    entry = p
    const phoneToday = new Date(date.getTime() + tz * 60_000).toISOString().slice(0, 10)
    if (p.date !== phoneToday) date = new Date(Date.parse(`${p.date}T12:00:00Z`) - tz * 60_000)
  }
  const wallet = wallets.find(w => w.id === entry.walletId)
  const category = categories.find(c => c.id === entry.categoryId)
  if (!wallet || !category) return NextResponse.json({ error: 'Add a wallet and a category in ViWallet first' }, { status: 400 })

  const saved = {
    id, type: entry.type, amount: entry.amount, currency: wallet.currency, category: category.name, wallet: wallet.name,
    note: entry.note, date: date.toISOString(),
  }
  const existing = await prisma.transaction.findUnique({ where: { id }, select: { userId: true } })
  if (existing) {
    return existing.userId === userId ? NextResponse.json(saved) : NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  }
  await prisma.$transaction([
    prisma.transaction.create({
      data: {
        id, userId, walletId: wallet.id, categoryId: category.id, type: entry.type,
        amount: entry.amount, convertedAmount: entry.amount, currency: wallet.currency, date, note: entry.note || null,
      },
    }),
    prisma.wallet.update({
      where: { id: wallet.id },
      data: { currentBalance: { increment: entry.type === 'INCOME' ? entry.amount : -entry.amount } },
    }),
  ])
  return NextResponse.json(saved, { status: 201 })
}

/** Undo: only a transaction added in the last few minutes, by the id the phone made for it. */
export async function DELETE(request: Request) {
  const userId = await deviceUser(request)
  if (!userId) return unauthorized()
  const id = z.string().uuid().safeParse(new URL(request.url).searchParams.get('id'))
  if (!id.success) return NextResponse.json({ error: 'Invalid id' }, { status: 400 })
  const done = await prisma.$transaction(async db => {
    const tx = await db.transaction.findFirst({ where: { id: id.data, userId, createdAt: { gte: new Date(Date.now() - UNDO_MS) } } })
    if (!tx) return false
    const { count } = await db.transaction.deleteMany({ where: { id: tx.id } })
    if (!count) return false
    await db.wallet.update({
      where: { id: tx.walletId },
      data: { currentBalance: { increment: tx.type === 'INCOME' ? -tx.amount : tx.amount } },
    })
    return true
  })
  return done ? new NextResponse(null, { status: 204 }) : NextResponse.json({ error: 'Too late to undo. Delete it in ViWallet.' }, { status: 404 })
}
