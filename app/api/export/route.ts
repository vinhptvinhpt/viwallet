import { NextResponse } from 'next/server'
import { format } from 'date-fns'
import { getUser } from '@/lib/auth'
import { buildXlsx } from '@/lib/xlsx'
import { importableTransactionsCsv, isExportPart, loadExport, sheetToCsv } from '@/lib/export-data'

export const dynamic = 'force-dynamic'

/**
 * GET /api/export?parts=transactions,deposits&format=xlsx|csv&tz=-420
 * xlsx: one sheet per part (debts and goals add a second sheet for their payments).
 * csv: exactly one part, its first sheet.
 */
export async function GET(request: Request) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const url = new URL(request.url)
  const parts = [...new Set((url.searchParams.get('parts') ?? '').split(',').filter(isExportPart))]
  const fmt = url.searchParams.get('format') === 'csv' ? 'csv' : 'xlsx'
  const tzRaw = Number(url.searchParams.get('tz') ?? 0)
  const tz = Number.isFinite(tzRaw) ? Math.max(-840, Math.min(840, Math.round(tzRaw))) : 0

  if (parts.length === 0) return NextResponse.json({ error: 'Choose at least one part' }, { status: 400 })
  if (fmt === 'csv' && parts.length !== 1) return NextResponse.json({ error: 'CSV exports one part at a time' }, { status: 400 })

  const sheets = await loadExport(parts, { userId: user.id, tz })
  const stamp = format(new Date(Date.now() - tz * 60_000), 'yyyy-MM-dd')
  const base = parts.length === 1 ? `viwallet-${parts[0]}-${stamp}` : `viwallet-export-${stamp}`

  if (fmt === 'csv') {
    const csv = parts[0] === 'transactions' ? importableTransactionsCsv(sheets[0]) : sheetToCsv(sheets[0])
    return new Response(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${base}.csv"`,
        'Cache-Control': 'no-store',
      },
    })
  }

  return new Response(new Uint8Array(buildXlsx(sheets)), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${base}.xlsx"`,
      'Cache-Control': 'no-store',
    },
  })
}
