import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'
import { WALLET_GROUP_VALUES } from '@/lib/wallet-groups'

const walletSchema = z.object({
  name: z.string().min(1).max(50),
  icon: z.string().default('wallet'),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default('#2563EB'),
  currency: z.string().length(3),
  initialBalance: z.number().int().default(0),
  type: z.enum(['CASH', 'CARD', 'BANK', 'EWALLET']).default('CASH'),
  purpose: z.enum(WALLET_GROUP_VALUES).default('SPENDING'),
  excludeFromTotal: z.boolean().default(false),
})

export async function GET() {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const wallets = await prisma.wallet.findMany({
    where: { userId: user.id, archived: false },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
  })
  return NextResponse.json(wallets)
}

export async function POST(request: Request) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const parsed = walletSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })

  // New wallets go to the end of the user's order.
  const last = await prisma.wallet.aggregate({ where: { userId: user.id }, _max: { sortOrder: true } })
  const wallet = await prisma.wallet.create({
    data: {
      ...parsed.data,
      currentBalance: parsed.data.initialBalance,
      sortOrder: (last._max.sortOrder ?? -1) + 1,
      userId: user.id,
    },
  })
  return NextResponse.json(wallet, { status: 201 })
}
