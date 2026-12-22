import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { hashToken, newToken } from '@/lib/device-token'

export const dynamic = 'force-dynamic'
const MAX = 5
const unauthorized = () => NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

export async function GET() {
  const user = await getUser()
  if (!user) return unauthorized()
  return NextResponse.json(await prisma.deviceToken.findMany({
    where: { userId: user.id }, orderBy: { createdAt: 'desc' },
    select: { id: true, name: true, createdAt: true, lastUsedAt: true },
  }))
}

/** Returns the token once; only its hash is kept. */
export async function POST() {
  const user = await getUser()
  if (!user) return unauthorized()
  if (await prisma.deviceToken.count({ where: { userId: user.id } }) >= MAX) {
    return NextResponse.json({ error: `At most ${MAX} phones. Disconnect one first.` }, { status: 400 })
  }
  const token = newToken()
  await prisma.deviceToken.create({ data: { userId: user.id, name: 'Android widget', tokenHash: hashToken(token) } })
  return NextResponse.json({ token }, { status: 201 })
}

export async function DELETE(request: Request) {
  const user = await getUser()
  if (!user) return unauthorized()
  const id = z.string().uuid().safeParse(new URL(request.url).searchParams.get('id'))
  if (!id.success) return NextResponse.json({ error: 'Invalid id' }, { status: 400 })
  const { count } = await prisma.deviceToken.deleteMany({ where: { id: id.data, userId: user.id } })
  return count ? new NextResponse(null, { status: 204 }) : NextResponse.json({ error: 'Not found' }, { status: 404 })
}
