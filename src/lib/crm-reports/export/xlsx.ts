import {
  toDateValue,
  toFiniteNumber,
} from '@/src/lib/crm-reports/format'
import { describeReportFilters } from '@/src/lib/crm-reports/export/summary'
import { createZip } from '@/src/lib/crm-reports/export/zip'
import type {
  ReportFormat,
  ReportResult,
} from '@/src/lib/crm-reports/types'

/**
 * Excel workbook (OOXML, no dependency): a "Resumo" sheet with the KPIs, a
 * "Dados" sheet with the table (styled header, frozen, filterable) and a
 * "Filtros" sheet with what was applied. Numbers, percentages, currency,
 * durations and dates are real typed cells with number formats, so the
 * spreadsheet shows them in the viewer's locale (pt-BR) and still sums them.
 */

const STYLE = {
  default: 0,
  header: 1,
  int: 2,
  percent: 3,
  currency: 4,
  duration: 5,
  date: 6,
  bold: 7,
  title: 8,
  wrap: 9,
} as const

const FORMAT_STYLE: Record<ReportFormat, number> = {
  text: STYLE.default,
  int: STYLE.int,
  percent: STYLE.percent,
  currency: STYLE.currency,
  duration: STYLE.duration,
  date: STYLE.date,
}

const SP_OFFSET_MS = 3 * 60 * 60 * 1000
const EXCEL_EPOCH_OFFSET_DAYS = 25_569
const DAY_MS = 86_400_000
// Characters XML 1.0 forbids (everything below 0x20 except tab, LF, CR).
const INVALID_XML = new RegExp(
  `[${String.fromCharCode(0)}-${String.fromCharCode(8)}${String.fromCharCode(11)}${String.fromCharCode(12)}${String.fromCharCode(14)}-${String.fromCharCode(31)}]`,
  'g',
)

export function xmlEscape(value: string): string {
  return value
    .replace(INVALID_XML, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

/** 0 to `A`, 26 to `AA`. */
export function columnName(index: number): string {
  let n = index
  let name = ''
  do {
    name = String.fromCharCode(65 + (n % 26)) + name
    n = Math.floor(n / 26) - 1
  } while (n >= 0)
  return name
}

/** Excel serial day (civil date in America/Sao_Paulo). */
export function excelDate(date: Date): number {
  return (
    Math.floor((date.getTime() - SP_OFFSET_MS) / DAY_MS) +
    EXCEL_EPOCH_OFFSET_DAYS
  )
}

type Cell = { value: unknown; format: ReportFormat; style?: number }

function cellXml(ref: string, cell: Cell): string {
  const style = cell.style ?? FORMAT_STYLE[cell.format]
  const attrs = style === 0 ? '' : ` s="${style}"`
  const { value } = cell
  if (value === null || value === undefined || value === '') return ''
  if (cell.format === 'text') {
    return `<c r="${ref}"${attrs} t="inlineStr"><is><t xml:space="preserve">${xmlEscape(String(value))}</t></is></c>`
  }
  let numeric: number | null
  if (cell.format === 'date') {
    const date = toDateValue(value)
    numeric = date ? excelDate(date) : null
  } else if (cell.format === 'duration') {
    const seconds = toFiniteNumber(value)
    numeric = seconds === null ? null : seconds / 86_400
  } else {
    numeric = toFiniteNumber(value)
  }
  return numeric === null
    ? ''
    : `<c r="${ref}"${attrs}><v>${numeric}</v></c>`
}

function textCell(value: string, style?: number): Cell {
  return { value, format: 'text', style }
}

interface SheetOptions {
  widths: number[]
  freezeHeader?: boolean
  filterRange?: string
}

function sheetXml(rows: Cell[][], options: SheetOptions): string {
  const cols = options.widths
    .map(
      (width, i) =>
        `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`,
    )
    .join('')
  const data = rows
    .map((row, r) => {
      const cells = row
        .map((cell, c) => cellXml(`${columnName(c)}${r + 1}`, cell))
        .join('')
      return `<row r="${r + 1}">${cells}</row>`
    })
    .join('')
  const view = options.freezeHeader
    ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
    : '<sheetViews><sheetView workbookViewId="0"/></sheetViews>'
  const filter = options.filterRange
    ? `<autoFilter ref="${options.filterRange}"/>`
    : ''
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${view}<sheetFormatPr defaultRowHeight="15"/><cols>${cols}</cols><sheetData>${data}</sheetData>${filter}</worksheet>`
}

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="3"><numFmt numFmtId="164" formatCode="0.0%"/><numFmt numFmtId="165" formatCode="&quot;R$&quot;\\ #,##0.00"/><numFmt numFmtId="166" formatCode="dd/mm/yyyy"/></numFmts>
<fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF2893CC"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="10">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="46" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`

const SHEET_NAMES = ['Resumo', 'Dados', 'Filtros'] as const

function widthFor(label: string, samples: string[]): number {
  const longest = Math.max(
    label.length,
    ...samples.slice(0, 200).map((sample) => sample.length),
  )
  return Math.min(48, Math.max(12, longest + 2))
}

export interface XlsxOptions {
  names?: Record<string, string>
}

export function reportToXlsx(
  result: ReportResult,
  options: XlsxOptions = {},
): Buffer {
  const summary: Cell[][] = [
    [textCell(result.title, STYLE.title)],
    [textCell(`Gerado em ${result.generatedAt}`)],
    [],
    [
      textCell('Indicador', STYLE.header),
      textCell('Valor', STYLE.header),
      textCell('Observação', STYLE.header),
    ],
    ...result.kpis.map((kpi) => [
      textCell(kpi.label, STYLE.bold),
      { value: kpi.value, format: kpi.format },
      textCell(kpi.hint ?? ''),
    ]),
  ]

  const data: Cell[][] = [
    result.columns.map((column) => textCell(column.label, STYLE.header)),
    ...result.rows.map((row) =>
      result.columns.map((column) => ({
        value: row[column.key],
        format: column.format,
      })),
    ),
  ]
  const lastColumn = columnName(Math.max(0, result.columns.length - 1))
  const dataWidths = result.columns.map((column) =>
    widthFor(
      column.label,
      column.format === 'text'
        ? result.rows.map((row) => String(row[column.key] ?? ''))
        : [],
    ),
  )

  const filters: Cell[][] = [
    [textCell('Filtro', STYLE.header), textCell('Valor', STYLE.header)],
    ...describeReportFilters(result.filters, options.names).map((line) => [
      textCell(line.label),
      textCell(line.value),
    ]),
  ]

  const sheets = [
    sheetXml(summary, { widths: [34, 18, 60] }),
    sheetXml(data, {
      widths: dataWidths,
      freezeHeader: true,
      filterRange: `A1:${lastColumn}${Math.max(1, data.length)}`,
    }),
    sheetXml(filters, { widths: [24, 70] }),
  ]

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
    )
    .join(
      '',
    )}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`

  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${SHEET_NAMES.map(
    (name, i) => `<sheet name="${name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`,
  ).join('')}</sheets></workbook>`

  const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
    )
    .join(
      '',
    )}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`

  const entries = [
    { name: '[Content_Types].xml', data: Buffer.from(contentTypes) },
    { name: '_rels/.rels', data: Buffer.from(rootRels) },
    { name: 'xl/workbook.xml', data: Buffer.from(workbook) },
    { name: 'xl/_rels/workbook.xml.rels', data: Buffer.from(workbookRels) },
    { name: 'xl/styles.xml', data: Buffer.from(STYLES_XML) },
    ...sheets.map((xml, i) => ({
      name: `xl/worksheets/sheet${i + 1}.xml`,
      data: Buffer.from(xml),
    })),
  ]
  return createZip(entries)
}
