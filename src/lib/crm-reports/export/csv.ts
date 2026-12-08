import { formatReportValue } from '@/src/lib/crm-reports/format'
import type { ReportColumn, ReportResult } from '@/src/lib/crm-reports/types'

/**
 * CSV for Brazilian Excel: UTF-8 with BOM, ";" separator (the comma is the
 * decimal mark), CRLF line ends, values already in pt-BR format. Text cells
 * that start with a formula character get a leading apostrophe so a
 * spreadsheet never evaluates them (CSV injection).
 */

export const REPORT_CSV_SEPARATOR = ';'
const BOM = '﻿'
const FORMULA_START = /^[=+\-@\t\r]/

export function escapeCsvCell(text: string, guardFormulas: boolean): string {
  const safe = guardFormulas && FORMULA_START.test(text) ? `'${text}` : text
  return /[";\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

function cell(column: ReportColumn, value: unknown): string {
  const text =
    column.format === 'text'
      ? value === null || value === undefined
        ? ''
        : String(value)
      : formatReportValue(value, column.format, '')
  return escapeCsvCell(text, column.format === 'text')
}

export function reportToCsv(result: ReportResult): string {
  const header = result.columns
    .map((column) => escapeCsvCell(column.label, true))
    .join(REPORT_CSV_SEPARATOR)
  const lines = result.rows.map((row) =>
    result.columns
      .map((column) => cell(column, row[column.key]))
      .join(REPORT_CSV_SEPARATOR),
  )
  return `${BOM}${[header, ...lines].join('\r\n')}\r\n`
}
