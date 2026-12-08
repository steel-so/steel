'use client'

import { useMemo } from 'react'
import type { ReportResult } from '@/src/lib/crm-reports/types'
import { ReportDataTable } from './report-data-table'
import { ReportSummaryStrip } from './report-page-parts'

/** Summary strip and the table of one report run; campaign names drill down. */
export function ReportResultView({
  result,
  slug,
}: {
  result: ReportResult
  slug: string
}) {
  const totalRow = result.rows.find((row) => row.isTotal === true)
  const bodyRows = useMemo(
    () => result.rows.filter((row) => row.isTotal !== true),
    [result.rows],
  )

  return (
    <div className='flex flex-col gap-4'>
      <ReportSummaryStrip kpis={result.kpis} />
      <ReportDataTable
        label={result.title}
        columns={result.columns}
        rows={bodyRows}
        totalRow={totalRow}
        link={{
          columnKey: result.columns[0]?.key ?? '',
          href: (row) =>
            typeof row.campaignId === 'string'
              ? `/${slug}/crm/campaigns/${row.campaignId}`
              : undefined,
        }}
        emptyMessage='Nenhum dado no período e filtros escolhidos.'
      />
    </div>
  )
}
