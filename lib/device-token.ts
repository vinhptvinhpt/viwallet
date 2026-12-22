import { createHash, randomBytes } from 'crypto'
import { prisma } from '@/lib/prisma'

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')
export const newToken = () => `vw_${randomBytes(32).toString('base64url')}`

/** The user a widget request belongs to, or null. */
export async function deviceUser(request: Request): Promise<string | null> {
  const token = /^Bearer (vw_[\w-]{43})$/.exec(request.headers.get('authorization') ?? '')?.[1]
  if (!token) return null
  const row = await prisma.deviceToken.findUnique({ where: { tokenHash: hashToken(token) } })
  if (!row) return null
  // At most one write an hour.
  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 3_600_000) {
    await prisma.deviceToken.updateMany({ where: { id: row.id }, data: { lastUsedAt: new Date() } })
  }
  return row.userId
}
