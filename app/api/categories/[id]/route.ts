import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'
import { validateParent } from '@/lib/category-parent'

export const dynamic = 'force-dynamic'

const patchSchema = z.object({
  name: z.string().min(1).max(50).optional(),
  icon: z.string().min(1).optional(),
  color: z.string().min(1).optional(),
  parentCategoryId: z.string().uuid().nullable().optional(),
  notSpending: z.boolean().optional(),
})

async function getOwnedCategory(id: string, userId: string) {
  const category = await prisma.category.findUnique({ where: { id } })
  if (!category) return null
  if (category.userId !== userId) return null
  return category
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const category = await getOwnedCategory(id, user.id)
  if (!category) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const body = await request.json()
  const parsed = patchSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })
  if (parsed.data.parentCategoryId) {
    const err = await validateParent(user.id, parsed.data.parentCategoryId, category.type, id)
    if (err) return NextResponse.json({ error: err }, { status: 400 })
  }

  const updated = await prisma.category.update({
    where: { id },
    data: parsed.data,
  })
  return NextResponse.json(updated)
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const category = await getOwnedCategory(id, user.id)
  if (!category) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  await prisma.$transaction([
    prisma.category.updateMany({ where: { parentCategoryId: id }, data: { parentCategoryId: null } }),
    prisma.category.delete({ where: { id } }),
  ])
  return new NextResponse(null, { status: 204 })
}
