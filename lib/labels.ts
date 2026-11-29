import { prisma } from '@/lib/prisma'

export async function ownedLabelIds(userId: string, ids: string[] | undefined): Promise<string[] | undefined> {
  if (!ids) return undefined
  if (ids.length === 0) return []
  const owned = await prisma.label.findMany({ where: { userId, id: { in: ids } }, select: { id: true } })
  return owned.map((l) => l.id)
}
