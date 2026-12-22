import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { favoriteKey } from '@/lib/favorites'
import { loadFavorites } from '@/lib/favorites-data'

export const dynamic = 'force-dynamic'

const input = z.object({
  type: z.enum(['EXPENSE', 'INCOME']),
  amount: z.number().int().positive(),
  categoryId: z.string().min(1),
  walletId: z.string().uuid(),
  note: z.string().max(500).default(''),
  /** pin, hide, or auto = back to being suggested from history. */
  state: z.enum(['pin', 'hide', 'auto']),
})

export async function GET() {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  return NextResponse.json(await loadFavorites(user.id))
}

export async function PUT(request: Request) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const parsed = input.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'Invalid favorite' }, { status: 400 })
  const { state, ...fields } = parsed.data
  const key = favoriteKey(fields)
  if (state === 'auto') {
    await prisma.quickFavorite.deleteMany({ where: { userId: user.id, key } })
  } else {
    const [wallet, category] = await Promise.all([
      prisma.wallet.findFirst({ where: { id: fields.walletId, userId: user.id } }),
      prisma.category.findFirst({ where: { id: fields.categoryId, OR: [{ userId: user.id }, { userId: null }] } }),
    ])
    if (!wallet || !category) return NextResponse.json({ error: 'Unknown wallet or category' }, { status: 400 })
    const hidden = state === 'hide'
    await prisma.quickFavorite.upsert({
      where: { userId_key: { userId: user.id, key } },
      update: { hidden }, create: { ...fields, userId: user.id, key, hidden },
    })
  }
  return NextResponse.json(await loadFavorites(user.id))
}
