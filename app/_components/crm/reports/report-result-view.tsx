'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { CrmBarChart } from '@/app/_components/crm/section/crm-bar-chart'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { formatReportValue } from '@/src/lib/crm-reports/format'
import type { ReportResult } from '@/src/lib/crm-reports/types'

type SortState = { key: string; direction: 'asc' | 'desc' } | null

export function sortReportRows(
  rows: Record<string, unknown>[],
  sort: SortState,
): Record<string, unknown>[] {
  if (!sort) return rows
  const factor = sort.direction === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    const left = a[sort.key]
    const right = b[sort.key]
    if (left == null && right == null) return 0
    if (left == null) return 1
    if (right == null) return -1
    if (typeof left === 'number' && typeof right === 'number') {
      return (left - right) * factor
    }
    return String(left).localeCompare(String(right), 'pt-BR') * factor
  })
}

/** KPI cards, charts from `series` and a sortable table of one report run. */
export function ReportResultView({
  result,
  slug,
}: {
  result: ReportResult
  slug: string
}) {
  const [sort, setSort] = useState<SortState>(null)

  const totalRow = result.rows.find((row) => row.isTotal === true)
  const bodyRows = useMemo(
    () =>
      sortReportRows(
        result.rows.filter((row) => row.isTotal !== true),
        sort,
      ),
    [result.rows, sort],
  )

  const toggleSort = (key: string) =>
    setSort((current) =>
      current?.key === key
        ? current.direction === 'asc'
          ? { key, direction: 'desc' }
          : null
        : { key, direction: 'asc' },
    )

  return (
    <div className='flex flex-col gap-6'>
      <section
        aria-label='Indicadores'
        className='grid grid-cols-2 gap-3 md:grid-cols-4'
      >
        {result.kpis.map((kpi) => (
          <Card key={kpi.key} size='sm'>
            <CardHeader>
              <CardTitle className='text-xs font-medium text-muted-foreground'>
                {kpi.label}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className='text-2xl font-semibold' title={kpi.hint}>
                {formatReportValue(kpi.value, kpi.format)}
              </p>
            </CardContent>
          </Card>
        ))}
      </section>

      {result.series && result.series.length > 0 && (
        <section
          aria-label='Gráficos'
          className='grid grid-cols-1 gap-4 lg:grid-cols-2'
        >
          {result.series
            .filter((series) => series.points.length > 0)
            .map((series) => (
              <Card key={series.key} size='sm'>
                <CardHeader>
                  <CardTitle className='text-sm'>{series.label}</CardTitle>
                </CardHeader>
                <CardContent>
                  <CrmBarChart
                    valueLabel={series.label}
                    data={series.points.map((point, index) => ({
                      key: `${series.key}-${index}`,
                      label: point.label,
                      value: point.value,
                    }))}
                  />
                </CardContent>
              </Card>
            ))}
        </section>
      )}

      <section
        aria-label='Tabela'
        className='overflow-x-auto rounded-md border'
      >
        <table className='w-full text-sm'>
          <thead className='bg-muted/50'>
            <tr>
              {result.columns.map((column) => {
                const active = sort?.key === column.key
                return (
                  <th
                    key={column.key}
                    className='px-3 py-2 text-left font-medium whitespace-nowrap'
                    aria-sort={
                      active
                        ? sort.direction === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : 'none'
                    }
                  >
                    <button
                      type='button'
                      onClick={() => toggleSort(column.key)}
                      className='inline-flex items-center gap-1'
                    >
                      {column.label}
                      {active ? (sort.direction === 'asc' ? ' ▲' : ' ▼') : ''}
                    </button>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {bodyRows.length === 0 && (
              <tr>
                <td
                  colSpan={result.columns.length}
                  className='px-3 py-6 text-center text-muted-foreground'
                >
                  Nenhum dado no período e filtros escolhidos.
                </td>
              </tr>
            )}
            {bodyRows.map((row, index) => {
              const campaignId =
                typeof row.campaignId === 'string' ? row.campaignId : null
              return (
                <tr key={campaignId ?? index} className='border-t'>
                  {result.columns.map((column, columnIndex) => {
                    const text = formatReportValue(
                      row[column.key],
                      column.format,
                    )
                    return (
                      <td
                        key={column.key}
                        className='px-3 py-2 whitespace-nowrap'
                      >
                        {campaignId && columnIndex === 0 ? (
                          <Link
                            href={`/${slug}/crm/campaigns/${campaignId}`}
                            className='font-medium text-primary hover:underline'
                          >
                            {text}
                          </Link>
                        ) : (
                          text
                        )}
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
          {totalRow && (
            <tfoot className='border-t bg-muted/30 font-medium'>
              <tr>
                {result.columns.map((column) => (
                  <td key={column.key} className='px-3 py-2 whitespace-nowrap'>
                    {formatReportValue(totalRow[column.key], column.format)}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </section>
    </div>
  )
}
