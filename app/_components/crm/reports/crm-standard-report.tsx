'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useRef } from 'react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Skeleton } from '@/components/ui/skeleton'
import { notify } from '@/lib/notify'
import {
  reportDownloadUrl,
  useClearCrmReportView,
  useCrmReportCatalog,
  useCrmReportFilterOptions,
  useCrmReportRun,
  useCrmReportSavedView,
  useSaveCrmReportView,
} from '@/src/hooks/use-crm-report-hub'
import {
  pickFilterParams,
  searchParamsToRecord,
} from '@/src/lib/crm-reports/filters'
import { ReportExportMenu } from './report-export-menu'
import { ReportFilterBar, type ReportFilterValue } from './report-filter-bar'
import { ReportPageHeader } from './report-page-parts'
import { ReportResultView } from './report-result-view'

function toQuery(value: ReportFilterValue): string {
  return new URLSearchParams(value).toString()
}

/** Page body of a registered report: header, filters (URL + saved view), summary, table, export. */
export function CrmStandardReport({
  workspaceId,
  slug,
  reportKey,
}: {
  workspaceId: string
  slug: string
  reportKey: string
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const filters = pickFilterParams(searchParamsToRecord(searchParams))
  const query = toQuery(filters)

  const catalog = useCrmReportCatalog(workspaceId)
  const entry = catalog.data?.find((item) => item.reportKey === reportKey)
  const options = useCrmReportFilterOptions(workspaceId)
  const savedView = useCrmReportSavedView(workspaceId, reportKey)
  const saveView = useSaveCrmReportView(workspaceId, reportKey)
  const clearView = useClearCrmReportView(workspaceId, reportKey)

  const hasUrlFilters = Object.keys(filters).length > 0
  const applied = useRef(false)
  useEffect(() => {
    if (applied.current || !savedView.isSuccess) return
    applied.current = true
    if (!hasUrlFilters && savedView.data) {
      const params = toQuery(savedView.data.filters)
      if (params) router.replace(`${pathname}?${params}`)
    }
  }, [savedView.isSuccess, savedView.data, hasUrlFilters, pathname, router])

  const run = useCrmReportRun(
    workspaceId,
    reportKey,
    query,
    savedView.isSuccess || savedView.isError,
  )

  const setFilters = (next: ReportFilterValue) => {
    const params = toQuery(next)
    router.replace(params ? `${pathname}?${params}` : pathname)
  }

  const download = (format: 'csv' | 'xlsx' | 'pdf') => {
    window.location.assign(
      reportDownloadUrl(workspaceId, reportKey, format, query),
    )
  }

  return (
    <div className='mx-auto flex w-full max-w-7xl flex-col gap-4 p-6'>
      <ReportPageHeader
        title={entry?.name ?? run.data?.title ?? 'Relatório'}
        description={entry?.description}
        slug={slug}
        actions={<ReportExportMenu onExport={download} disabled={!run.data} />}
      />

      <ReportFilterBar
        value={filters}
        options={options.data}
        onChange={setFilters}
        onSaveView={() =>
          saveView.mutate(filters, {
            onSuccess: () => notify.success('Visão salva'),
            onError: (error) => notify.error(error.message),
          })
        }
        onClearView={() =>
          clearView.mutate(undefined, {
            onSuccess: () => {
              notify.success('Visão restaurada')
              router.replace(pathname)
            },
            onError: (error) => notify.error(error.message),
          })
        }
      />

      {run.isPending && (
        <div className='space-y-3' aria-busy='true'>
          <Skeleton className='h-16 w-full' />
          <Skeleton className='h-64 w-full' />
        </div>
      )}
      {run.isError && (
        <Alert variant='destructive'>
          <AlertTitle>Não foi possível gerar o relatório</AlertTitle>
          <AlertDescription>{run.error.message}</AlertDescription>
        </Alert>
      )}
      {run.data && <ReportResultView result={run.data} slug={slug} />}
    </div>
  )
}
