import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { z } from 'zod'

const orderSchema = z.object({ ids: z.array(z.string().uuid()).min(1).max(200) })

// Saves display order: each wallet's sortOrder becomes its index in `ids`.
export async function PUT(request: Request) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const parsed = orderSchema.safeParse(await request.json())
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })

  const ids = [...new Set(parsed.data.ids)]
  const owned = await prisma.wallet.count({ where: { id: { in: ids }, userId: user.id } })
  if (owned !== ids.length) return NextResponse.json({ error: 'Unknown wallet' }, { status: 400 })

  await prisma.$transaction(
    ids.map((id, index) => prisma.wallet.update({ where: { id }, data: { sortOrder: index } }))
  )
  return NextResponse.json({ success: true })
}
