import { inflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import {
  exportReport,
  REPORT_CONTENT_TYPES,
} from '@/src/lib/crm-reports/export'
import { escapeCsvCell, reportToCsv } from '@/src/lib/crm-reports/export/csv'
import { splitColumns } from '@/src/lib/crm-reports/export/pdf'
import {
  describeReportFilters,
  reportFileBase,
} from '@/src/lib/crm-reports/export/summary'
import {
  columnName,
  excelDate,
  reportToXlsx,
  xmlEscape,
} from '@/src/lib/crm-reports/export/xlsx'
import { crc32, createZip } from '@/src/lib/crm-reports/export/zip'
import type { ReportColumn, ReportResult } from '@/src/lib/crm-reports/types'

const NBSP = ' '

function result(overrides: Partial<ReportResult> = {}): ReportResult {
  return {
    id: 'campaigns',
    title: 'Campanhas',
    generatedAt: '2026-12-08T18:00:00.000Z',
    filters: {
      from: new Date('2026-11-01T03:00:00.000Z'),
      to: new Date('2026-12-01T02:59:59.999Z'),
      channels: ['EMAIL'],
      campaignIds: ['c1'],
    },
    kpis: [
      { key: 'leads', label: 'Leads', value: 1200, format: 'int' },
      {
        key: 'cpl',
        label: 'Custo por lead',
        value: null,
        format: 'currency',
        hint: 'Sem investimento',
      },
    ],
    columns: [
      { key: 'name', label: 'Campanha', format: 'text' },
      { key: 'sent', label: 'Enviados', format: 'int' },
      { key: 'rate', label: 'Conversão', format: 'percent' },
      { key: 'revenue', label: 'Receita', format: 'currency' },
      { key: 'cycle', label: 'Ciclo', format: 'duration' },
      { key: 'startedAt', label: 'Início', format: 'date' },
    ],
    rows: [
      {
        name: 'Black Friday; "Ouro"',
        sent: 1500,
        rate: 0.0526,
        revenue: 98765.4,
        cycle: 93_784,
        startedAt: '2026-11-20T12:00:00.000Z',
      },
      {
        name: '=HYPERLINK("http://evil")',
        sent: 0,
        rate: null,
        revenue: null,
        cycle: null,
        startedAt: null,
      },
    ],
    ...overrides,
  }
}

describe('reportToCsv', () => {
  const csv = reportToCsv(result())
  const lines = csv.slice(1).split('\r\n')

  it('starts with a UTF-8 BOM and ends with CRLF', () => {
    expect(csv.charCodeAt(0)).toBe(0xfeff)
    expect(csv.endsWith('\r\n')).toBe(true)
  })

  it('separates with semicolons and writes the labels', () => {
    expect(lines[0]).toBe('Campanha;Enviados;Conversão;Receita;Ciclo;Início')
  })

  it('formats numbers in pt-BR and quotes cells with separators', () => {
    expect(lines[1]).toBe(
      `"Black Friday; ""Ouro""";1.500;5,3%;R$${NBSP}98.765,40;1d 2h;20/11/2026`,
    )
  })

  it('leaves nulls empty and neutralizes formulas in text cells', () => {
    expect(lines[2]).toBe('"\'=HYPERLINK(""http://evil"")";0;;;;')
  })

  it('does not prefix negative numbers', () => {
    const negative = reportToCsv(
      result({
        columns: [{ key: 'v', label: 'Saldo', format: 'currency' }],
        rows: [{ v: -5 }],
      }),
    )
    expect(negative).toContain(`-R$${NBSP}5,00`)
    expect(negative).not.toContain("'-")
  })
})

describe('escapeCsvCell', () => {
  it('quotes separators, quotes and line breaks', () => {
    expect(escapeCsvCell('a;b', false)).toBe('"a;b"')
    expect(escapeCsvCell('say "hi"', false)).toBe('"say ""hi"""')
    expect(escapeCsvCell('two\nlines', false)).toBe('"two\nlines"')
    expect(escapeCsvCell('plain, comma', false)).toBe('plain, comma')
  })

  it('guards formula starters only when asked', () => {
    for (const start of ['=', '+', '-', '@']) {
      expect(escapeCsvCell(`${start}1`, true)).toBe(`'${start}1`)
      expect(escapeCsvCell(`${start}1`, false)).toBe(`${start}1`)
    }
  })
})

describe('zip', () => {
  it('computes the standard CRC-32', () => {
    expect(crc32(Buffer.from('123456789'))).toBe(0xcbf43926)
    expect(crc32(Buffer.alloc(0))).toBe(0)
  })
})

/** Reads a ZIP back through its central directory. */
function unzip(buffer: Buffer): Map<string, string> {
  const files = new Map<string, string>()
  const end = buffer.length - 22
  expect(buffer.readUInt32LE(end)).toBe(0x06054b50)
  const count = buffer.readUInt16LE(end + 10)
  let pos = buffer.readUInt32LE(end + 16)
  for (let i = 0; i < count; i++) {
    expect(buffer.readUInt32LE(pos)).toBe(0x02014b50)
    const crc = buffer.readUInt32LE(pos + 16)
    const compressedSize = buffer.readUInt32LE(pos + 20)
    const size = buffer.readUInt32LE(pos + 24)
    const nameLength = buffer.readUInt16LE(pos + 28)
    const localOffset = buffer.readUInt32LE(pos + 42)
    const name = buffer.subarray(pos + 46, pos + 46 + nameLength).toString()
    const localNameLength = buffer.readUInt16LE(localOffset + 26)
    const start = localOffset + 30 + localNameLength
    const data = inflateRawSync(buffer.subarray(start, start + compressedSize))
    expect(data.length).toBe(size)
    expect(crc32(data)).toBe(crc)
    files.set(name, data.toString('utf8'))
    pos += 46 + nameLength
  }
  return files
}

describe('createZip', () => {
  it('round-trips entries, including accents', () => {
    const zip = createZip([
      { name: 'a.txt', data: Buffer.from('olá mundo') },
      { name: 'dir/b.txt', data: Buffer.from('x'.repeat(5000)) },
    ])
    const files = unzip(zip)
    expect([...files.keys()]).toEqual(['a.txt', 'dir/b.txt'])
    expect(files.get('a.txt')).toBe('olá mundo')
    expect(files.get('dir/b.txt')).toHaveLength(5000)
  })
})

describe('reportToXlsx', () => {
  const files = unzip(reportToXlsx(result(), { names: { c1: 'Black Friday' } }))

  it('is a workbook with the three sheets', () => {
    expect([...files.keys()]).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/workbook.xml',
      'xl/_rels/workbook.xml.rels',
      'xl/styles.xml',
      'xl/worksheets/sheet1.xml',
      'xl/worksheets/sheet2.xml',
      'xl/worksheets/sheet3.xml',
    ])
    const workbook = files.get('xl/workbook.xml') as string
    expect(workbook).toContain('name="Resumo"')
    expect(workbook).toContain('name="Dados"')
    expect(workbook).toContain('name="Filtros"')
  })

  it('styles the header and freezes it on the data sheet', () => {
    const data = files.get('xl/worksheets/sheet2.xml') as string
    expect(data).toContain('state="frozen"')
    expect(data).toContain('<autoFilter ref="A1:F3"/>')
    expect(data).toContain(
      '<c r="A1" s="1" t="inlineStr"><is><t xml:space="preserve">Campanha</t></is></c>',
    )
    const styles = files.get('xl/styles.xml') as string
    expect(styles).toContain('FF2893CC')
  })

  it('writes typed numeric cells instead of text', () => {
    const data = files.get('xl/worksheets/sheet2.xml') as string
    expect(data).toContain('<c r="B2" s="2"><v>1500</v></c>')
    expect(data).toContain('<c r="C2" s="3"><v>0.0526</v></c>')
    expect(data).toContain('<c r="D2" s="4"><v>98765.4</v></c>')
    expect(data).toContain(`<c r="E2" s="5"><v>${93_784 / 86_400}</v></c>`)
    expect(data).toContain(
      `<c r="F2" s="6"><v>${excelDate(new Date('2026-11-20T12:00:00.000Z'))}</v></c>`,
    )
  })

  it('skips null cells and escapes text', () => {
    const data = files.get('xl/worksheets/sheet2.xml') as string
    expect(data).not.toContain('r="C3"')
    expect(data).toContain('Black Friday; &quot;Ouro&quot;')
    expect(data).toContain('=HYPERLINK(&quot;http://evil&quot;)')
  })

  it('lists the KPIs and the filters', () => {
    const summary = files.get('xl/worksheets/sheet1.xml') as string
    expect(summary).toContain('Custo por lead')
    expect(summary).toContain('Sem investimento')
    expect(summary).toContain('<v>1200</v>')
    const filters = files.get('xl/worksheets/sheet3.xml') as string
    expect(filters).toContain('01/11/2026 a 30/11/2026')
    expect(filters).toContain('E-mail')
    expect(filters).toContain('Black Friday')
  })
})

describe('xlsx helpers', () => {
  it('names columns like a spreadsheet', () => {
    expect(columnName(0)).toBe('A')
    expect(columnName(25)).toBe('Z')
    expect(columnName(26)).toBe('AA')
    expect(columnName(27)).toBe('AB')
    expect(columnName(701)).toBe('ZZ')
    expect(columnName(702)).toBe('AAA')
  })

  it('converts a civil day to an Excel serial', () => {
    expect(excelDate(new Date('2026-01-01T12:00:00.000Z'))).toBe(46023)
    expect(excelDate(new Date('2026-01-01T02:00:00.000Z'))).toBe(46022)
  })

  it('escapes XML and drops control characters', () => {
    expect(xmlEscape(`a & b < c > "d"${String.fromCharCode(1)}`)).toBe(
      'a &amp; b &lt; c &gt; &quot;d&quot;',
    )
  })
})

describe('summary', () => {
  it('describes filters with names and pt-BR labels', () => {
    const lines = describeReportFilters(
      {
        from: new Date('2026-11-01T03:00:00.000Z'),
        to: new Date('2026-11-30T20:00:00.000Z'),
        temperatures: ['HOT', 'WARM'],
        customerStatus: ['ACTIVE'],
        userIds: ['u1'],
      },
      { u1: 'Ana' },
    )
    expect(lines).toEqual([
      { label: 'Período', value: '01/11/2026 a 30/11/2026' },
      { label: 'Responsáveis', value: 'Ana' },
      { label: 'Temperaturas', value: 'Quente, Morno' },
      { label: 'Status do cliente', value: 'Ativo' },
    ])
  })

  it('builds a dated file base name', () => {
    expect(reportFileBase(result())).toBe('relatorio-campaigns-20261208')
  })
})

describe('splitColumns', () => {
  const columns = (n: number): ReportColumn[] =>
    Array.from({ length: n }, (_, i) => ({
      key: `k${i}`,
      label: `C${i}`,
      format: 'int' as const,
    }))

  it('keeps small tables whole', () => {
    expect(splitColumns(columns(5))).toHaveLength(1)
    expect(splitColumns([])).toEqual([])
  })

  it('repeats the first column in each group', () => {
    const groups = splitColumns(columns(15), 7)
    expect(groups.map((g) => g.length)).toEqual([7, 7, 3])
    for (const group of groups) expect(group[0]?.key).toBe('k0')
    expect(groups.flat().filter((c) => c.key !== 'k0')).toHaveLength(14)
  })
})

describe('exportReport', () => {
  it('returns a CSV file', async () => {
    const file = await exportReport(result(), 'csv')
    expect(file.contentType).toBe(REPORT_CONTENT_TYPES.csv)
    expect(file.filename).toBe('relatorio-campaigns-20261208.csv')
    expect(file.body.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]))
  })

  it('returns an XLSX file that is a zip', async () => {
    const file = await exportReport(result(), 'xlsx')
    expect(file.contentType).toBe(REPORT_CONTENT_TYPES.xlsx)
    expect(file.filename.endsWith('.xlsx')).toBe(true)
    expect(file.body.subarray(0, 2).toString()).toBe('PK')
  })

  it('returns a PDF file, with the table split in column groups', async () => {
    const wide = result({
      columns: Array.from({ length: 12 }, (_, i) => ({
        key: `k${i}`,
        label: `Coluna ${i}`,
        format: i === 0 ? ('text' as const) : ('int' as const),
      })),
      rows: [
        Object.fromEntries(
          Array.from({ length: 12 }, (_, i) => [
            `k${i}`,
            i === 0 ? 'Campanha' : i,
          ]),
        ),
      ],
    })
    const file = await exportReport(wide, 'pdf')
    expect(file.contentType).toBe('application/pdf')
    expect(file.body.subarray(0, 5).toString()).toBe('%PDF-')
    expect(file.body.length).toBeGreaterThan(1000)
  })

  it('renders a PDF for an empty report', async () => {
    const file = await exportReport(result({ rows: [], kpis: [] }), 'pdf')
    expect(file.body.subarray(0, 5).toString()).toBe('%PDF-')
  })
})
