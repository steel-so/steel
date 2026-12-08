'use client'

import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useRef } from 'react'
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
import { ReportResultView } from './report-result-view'

function toQuery(value: ReportFilterValue): string {
  return new URLSearchParams(value).toString()
}

/** Page body of a registered report: filters (URL + saved view), result, export. */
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
    <div className='flex flex-col gap-4 p-6'>
      <header className='flex flex-wrap items-start justify-between gap-3'>
        <div className='max-w-3xl'>
          <h1 className='text-xl font-semibold'>
            {entry?.name ?? run.data?.title ?? 'Relatório'}
          </h1>
          {entry?.description && (
            <p className='mt-1 text-sm text-muted-foreground'>
              {entry.description}
            </p>
          )}
        </div>
        <ReportExportMenu onExport={download} disabled={!run.data} />
      </header>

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
        <p className='text-sm text-muted-foreground'>Gerando relatório...</p>
      )}
      {run.isError && (
        <p role='alert' className='text-sm text-destructive'>
          {run.error.message}
        </p>
      )}
      {run.data && <ReportResultView result={run.data} slug={slug} />}
    </div>
  )
}
