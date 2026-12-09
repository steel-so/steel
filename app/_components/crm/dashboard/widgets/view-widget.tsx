'use client'

import * as React from 'react'
import { useDashboardRows } from '@/app/_components/crm/dashboard/use-dashboard-rows'
import {
  formatCell,
  refLabelsOf,
  viewRows,
  withDerivedFields,
} from '@/app/_components/crm/dashboard/widget-data'
import { WidgetError } from '@/app/_components/crm/dashboard/widget-error'
import {
  lookupModuleOf,
  sourceNeedsLookups,
  sourceResource,
  VIEW_SOURCE_FIELDS,
} from '@/app/_components/crm/dashboard/widget-meta'
import { TABLE_HEADER_CLASS } from '@/app/_components/crm/table/table-style'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useDashboardLookups } from '@/src/hooks/use-dashboard-lookups'
import type { ViewConfig } from '@/src/schemas/crm-dashboard.schema'

export function ViewWidget({
  workspaceId,
  config,
}: {
  workspaceId: string
  config: ViewConfig
}) {
  const { items, isLoading, error, reload } = useDashboardRows(
    workspaceId,
    sourceResource(config.source),
  )
  const names = useDashboardLookups(
    sourceNeedsLookups(config.source) ? workspaceId : null,
    lookupModuleOf(config.source),
  )
  const labels = React.useMemo(
    () => refLabelsOf(names, config.source),
    [names, config.source],
  )

  const fields = React.useMemo(() => {
    const all = VIEW_SOURCE_FIELDS[config.source] ?? []
    if (config.fields.length === 0) return all
    // Respeita a ordem escolhida na config.
    return config.fields
      .map((key) => all.find((field) => field.key === key))
      .filter((field): field is (typeof all)[number] => Boolean(field))
  }, [config.source, config.fields])

  const rows = React.useMemo(
    () =>
      viewRows(
        withDerivedFields(config.source, items),
        config,
        undefined,
        labels,
      ),
    [items, config, labels],
  )

  if (isLoading) {
    return (
      <div className='flex h-full items-center justify-center text-muted-foreground text-sm'>
        Carregando…
      </div>
    )
  }

  if (error && items.length === 0) {
    return <WidgetError message={error} onRetry={reload} />
  }

  if (rows.length === 0) {
    return (
      <div className='flex h-full items-center justify-center text-muted-foreground text-sm'>
        Nenhum registro.
      </div>
    )
  }

  return (
    <div className='h-full overflow-auto'>
      <Table containerClassName='overflow-x-visible'>
        <TableHeader className={TABLE_HEADER_CLASS}>
          <TableRow>
            {fields.map((field) => (
              <TableHead key={field.key} className='whitespace-nowrap'>
                {field.label}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={String(row.id)}>
              {fields.map((field) => (
                <TableCell key={field.key} className='whitespace-nowrap'>
                  {formatCell(field.key, row[field.key], labels)}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
