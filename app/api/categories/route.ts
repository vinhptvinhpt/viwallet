import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'
import { validateParent } from '@/lib/category-parent'

export const dynamic = 'force-dynamic'

const categorySchema = z.object({
  name: z.string().min(1).max(50),
  icon: z.string().min(1),
  color: z.string().min(1),
  type: z.enum(['EXPENSE', 'INCOME']),
  parentCategoryId: z.string().uuid().nullable().optional(),
  notSpending: z.boolean().optional(),
})

export async function GET(request: Request) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const type = searchParams.get('type')

  const [categories, usage] = await Promise.all([
    prisma.category.findMany({
      where: {
        OR: [{ userId: null }, { userId: user.id }],
        ...(type && { type: type as any }),
      },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    }),
    prisma.transaction.groupBy({
      by: ['categoryId'],
      where: { userId: user.id, date: { gte: new Date(Date.now() - 90 * 86400000) } },
      _count: { _all: true },
    }),
  ])
  const usageById = new Map(usage.map((u) => [u.categoryId, u._count._all]))
  return NextResponse.json(categories.map((c) => ({ ...c, usage: usageById.get(c.id) ?? 0 })))
}

export async function POST(request: Request) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const parsed = categorySchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })
  if (parsed.data.parentCategoryId) {
    const err = await validateParent(user.id, parsed.data.parentCategoryId, parsed.data.type)
    if (err) return NextResponse.json({ error: err }, { status: 400 })
  }

  const category = await prisma.category.create({
    data: { ...parsed.data, userId: user.id },
  })
  return NextResponse.json(category, { status: 201 })
}
