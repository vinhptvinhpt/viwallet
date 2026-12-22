import { NextResponse } from 'next/server'
import { getUser } from '@/lib/auth'
import { addMember } from '@/lib/split/group-actions'

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser()
  if (!user) return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
  const { id } = await params
  const body = await req.json().catch(() => null)
  const result = await addMember(user.id, id, body?.name)
  return NextResponse.json(result, { status: result.success ? 201 : 400 })
}
