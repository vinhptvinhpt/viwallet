import { prisma } from '@/lib/prisma'

// Parent must be visible to the user, top-level, the same type, and not the category itself.
export async function validateParent(
  userId: string,
  parentId: string,
  type: 'EXPENSE' | 'INCOME',
  selfId?: string,
): Promise<string | null> {
  if (parentId === selfId) return 'A category cannot be its own parent'
  const parent = await prisma.category.findUnique({ where: { id: parentId } })
  if (!parent || (parent.userId !== null && parent.userId !== userId)) return 'Parent not found'
  if (parent.type !== type) return 'Parent must have the same type'
  if (parent.parentCategoryId) return 'Parent must be a top-level category'
  if (selfId && (await prisma.category.count({ where: { parentCategoryId: selfId } })) > 0)
    return 'A category with sub-categories cannot be nested'
  return null
}
