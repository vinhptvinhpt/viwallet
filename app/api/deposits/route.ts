import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'
import { dayAt } from '@/lib/deposits'
import { depositInput, WALLET_SELECT } from '@/lib/deposit-input'

const body = z.union([depositInput, z.object({ items: z.array(depositInput).min(1).max(100) })])


/** Deposits with their bank wallet; the wallet's current name wins over the stored copy. */
export async function GET() {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const [deposits, wallets] = await Promise.all([
    prisma.termDeposit.findMany({
      where: { userId: user.id },
      orderBy: { maturityDate: 'asc' },
      include: { wallet: { select: WALLET_SELECT } },
    }),
    prisma.wallet.findMany({
      where: { userId: user.id, archived: false },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      select: { ...WALLET_SELECT, type: true, purpose: true },
    }),
  ])
  return NextResponse.json({
    deposits: deposits.map(d => ({ ...d, bank: d.wallet?.name ?? d.bank })),
    wallets,
  })
}

export async function POST(request: Request) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const parsed = body.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Invalid deposit' }, { status: 400 })

  const items = 'items' in parsed.data ? parsed.data.items : [parsed.data]
  for (const d of items) {
    if (d.maturityDate <= d.startDate) return NextResponse.json({ error: 'Maturity must be after start' }, { status: 400 })
  }
  const ids = [...new Set(items.map(d => d.walletId))]
  const wallets = await prisma.wallet.findMany({ where: { id: { in: ids }, userId: user.id }, select: { id: true, name: true } })
  const nameOf = new Map(wallets.map(w => [w.id, w.name]))
  if (nameOf.size !== ids.length) return NextResponse.json({ error: 'Choose one of your banks' }, { status: 400 })

  const created = await prisma.$transaction(
    items.map(d =>
      prisma.termDeposit.create({
        data: {
          ...d,
          userId: user.id,
          bank: nameOf.get(d.walletId)!,
          interest: d.interest ?? null,
          note: d.note || null,
          startDate: dayAt(d.startDate),
          maturityDate: dayAt(d.maturityDate),
        },
        include: { wallet: { select: WALLET_SELECT } },
      }),
    ),
  )
  return NextResponse.json('items' in parsed.data ? created : created[0], { status: 201 })
}
