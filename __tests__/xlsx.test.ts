import { inflateRawSync } from 'zlib'
import { buildXlsx, colName, crc32 } from '@/lib/xlsx'
import { importableTransactionsCsv, money, sheetToCsv } from '@/lib/export-data'

jest.mock('@/lib/prisma', () => ({ prisma: {} }))

/** Reads a zip produced by buildXlsx back into name → text, checking each CRC. */
function unzip(buf: Buffer) {
  const out = new Map<string, string>()
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  const count = buf.readUInt16LE(end + 10)
  let p = buf.readUInt32LE(end + 16)
  for (let i = 0; i < count; i++) {
    const size = buf.readUInt32LE(p + 20)
    const nameLen = buf.readUInt16LE(p + 28)
    const local = buf.readUInt32LE(p + 42)
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen)
    const localNameLen = buf.readUInt16LE(local + 26)
    const data = inflateRawSync(buf.subarray(local + 30 + localNameLen, local + 30 + localNameLen + size))
    expect(crc32(data)).toBe(buf.readUInt32LE(p + 16))
    out.set(name, data.toString('utf8'))
    p += 46 + nameLen
  }
  return out
}

const deposits = {
  name: 'Deposits',
  columns: [
    { header: 'Bank' }, { header: 'Start', kind: 'date' as const }, { header: 'Principal', kind: 'money0' as const }, { header: 'Rate %', kind: 'number' as const },
  ],
  rows: [
    ['Bank <A> & "B"', new Date(Date.UTC(2026, 8, 23, 12)), money(10_000_000_00, 'VND'), 6.5],
    ['Sổ tiết kiệm', null, money(5_000_000_00, 'VND'), 7],
  ],
}

describe('xlsx', () => {
  it('names columns like Excel', () => {
    expect([0, 25, 26, 27, 701, 702].map(colName)).toEqual(['A', 'Z', 'AA', 'AB', 'ZZ', 'AAA'])
  })

  it('writes one sheet per table with typed cells', () => {
    const files = unzip(buildXlsx([deposits, { name: 'Debt payments', columns: [{ header: 'Note' }], rows: [] }]))
    expect([...files.keys()]).toEqual(expect.arrayContaining([
      '[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/styles.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml',
    ]))
    expect(files.get('xl/workbook.xml')).toContain('<sheet name="Deposits" sheetId="1" r:id="rId1"/>')
    expect(files.get('xl/workbook.xml')).toContain('<sheet name="Debt payments" sheetId="2" r:id="rId2"/>')

    const s1 = files.get('xl/worksheets/sheet1.xml')!
    expect(s1).toContain('Bank &lt;A&gt; &amp; &quot;B&quot;')
    expect(s1).toContain('Sổ tiết kiệm')
    expect(s1).toContain('<c r="B2" s="1"><v>46288</v></c>') // 23/09/2026 as an Excel date
    expect(s1).toContain('<c r="C2" s="2"><v>10000000</v></c>') // đồng, no decimals
    expect(s1).toContain('<c r="D2" s="0"><v>6.5</v></c>')
    expect(s1).not.toContain('r="B3"') // empty cell omitted
    expect(s1).toContain('<autoFilter ref="A1:D3"/>')
    expect(s1).toContain('state="frozen"')
  })

  it('keeps sheet names valid and unique', () => {
    const files = unzip(buildXlsx([
      { name: 'A/B: very long sheet name over thirty-one chars', columns: [], rows: [] },
      { name: 'A/B: very long sheet name over thirty-one chars', columns: [], rows: [] },
    ]))
    const names = [...files.get('xl/workbook.xml')!.matchAll(/<sheet name="([^"]+)"/g)].map(m => m[1])
    expect(names[0]).toBe('A B  very long sheet name over')
    expect(names[1]).not.toBe(names[0])
    expect(names.every(n => n.length <= 31)).toBe(true)
  })

  it('writes CSV with major units and ISO dates', () => {
    expect(sheetToCsv(deposits)).toBe(
      '\uFEFFBank,Start,Principal,Rate %\r\n"Bank <A> & ""B""",2026-09-23,10000000,6.5\r\nSổ tiết kiệm,,5000000,7\r\n',
    )
  })

  it('writes transactions CSV in the importable format', () => {
    const csv = importableTransactionsCsv({
      name: 'Transactions',
      columns: ['Date', 'Type', 'Amount', 'Currency', 'Converted amount', 'Category', 'Parent category', 'Wallet', 'Labels', 'Trip', 'With', 'Location', 'Note'].map(header => ({ header })),
      rows: [[new Date(Date.UTC(2026, 11, 1)), 'EXPENSE', money(8_50, 'USD'), 'USD', null, 'Food', null, 'Cash', '', null, '', null, 'Coffee, hot']],
    })
    expect(csv).toBe('date,type,amount,currency,category,wallet,note\r\n2026-12-01,EXPENSE,8.5,USD,Food,Cash,"Coffee, hot"\r\n')
  })
})
