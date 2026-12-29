import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { buildReport, previousRange, type Effect } from '@/lib/report'
import { WITHOUT_NOT_SPENDING } from '@/lib/spending'

const parseDate = (s: string | null) => {
  if (!s) return null
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? null : d
}

export async function GET(request: Request) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const from = parseDate(searchParams.get('from'))
  const to = parseDate(searchParams.get('to'))
  if (!from || !to) return NextResponse.json({ error: 'from and to must be valid ISO dates' }, { status: 400 })
  if (from > to) return NextResponse.json({ error: 'from must not be after to' }, { status: 400 })

  const tzRaw = Number(searchParams.get('tz') ?? 0)
  const tz = Number.isFinite(tzRaw) ? Math.max(-840, Math.min(840, Math.round(tzRaw))) : 0

  const requested = (searchParams.get('walletIds') ?? '').split(',').map(s => s.trim()).filter(Boolean)
  const walletIds = requested.length ? requested : null

  // Every query is scoped by userId, so foreign wallet ids simply match nothing.
  const walletFilter = walletIds ? { walletId: { in: walletIds } } : {}
  // Wallets the balance trend covers.
  const scopeWhere = walletIds
    ? { userId: user.id, id: { in: walletIds } }
    : { userId: user.id, archived: false, excludeFromTotal: false }
  // The client may name the comparison period (e.g. the previous calendar month); otherwise use the same length just before.
  const pf = parseDate(searchParams.get('prevFrom'))
  const pt = parseDate(searchParams.get('prevTo'))
  const prev = pf && pt && pf <= pt ? { from: pf, to: pt } : previousRange(from, to)

  const [txs, prevTxs, wallets, txEffects, transfers] = await Promise.all([
    prisma.transaction.findMany({
      where: { userId: user.id, type: { in: ['INCOME', 'EXPENSE'] }, date: { gte: from, lte: to }, ...walletFilter, ...WITHOUT_NOT_SPENDING },
      select: {
        id: true, type: true, convertedAmount: true, date: true, note: true, walletId: true,
        category: {
          select: {
            id: true, name: true, icon: true, color: true,
            parentCategory: { select: { id: true, name: true, icon: true, color: true } },
          },
        },
      },
    }),
    prisma.transaction.findMany({
      where: { userId: user.id, type: { in: ['INCOME', 'EXPENSE'] }, date: { gte: prev.from, lte: prev.to }, ...walletFilter, ...WITHOUT_NOT_SPENDING },
      select: { type: true, convertedAmount: true, category: { select: { id: true, parentCategoryId: true } } },
    }),
    prisma.wallet.findMany({
      where: { userId: user.id },
      select: { id: true, name: true, color: true, currentBalance: true, archived: true, excludeFromTotal: true },
    }),
    prisma.transaction.findMany({
      where: { userId: user.id, date: { gt: from }, wallet: scopeWhere },
      select: { type: true, amount: true, date: true },
    }),
    prisma.transfer.findMany({
      where: { userId: user.id, date: { gt: from }, OR: [{ fromWallet: scopeWhere }, { toWallet: scopeWhere }] },
      select: { fromWalletId: true, toWalletId: true, amount: true, toAmount: true, date: true },
    }),
  ])

  const owned = new Set(wallets.map(w => w.id))
  const scope = new Set(
    walletIds
      ? walletIds.filter(id => owned.has(id))
      : wallets.filter(w => !w.archived && !w.excludeFromTotal).map(w => w.id),
  )
  const balanceNow = wallets.reduce((s, w) => (scope.has(w.id) ? s + w.currentBalance : s), 0)

  // Mirrors app/api/transactions (income adds, anything else subtracts) and lib/transfers.
  const effects: Effect[] = txEffects.map(t => ({ date: t.date, delta: t.type === 'INCOME' ? t.amount : -t.amount }))
  for (const t of transfers) {
    if (scope.has(t.fromWalletId)) effects.push({ date: t.date, delta: -t.amount })
    if (scope.has(t.toWalletId)) effects.push({ date: t.date, delta: t.toAmount })
  }

  return NextResponse.json(
    buildReport({
      from, to, tz, now: new Date(),
      txs, prevTxs,
      wallets: wallets.map(w => ({ id: w.id, name: w.name, color: w.color })),
      balanceNow, effects,
    }),
  )
}
