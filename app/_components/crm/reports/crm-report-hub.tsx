'use client'

import Link from 'next/link'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { notify } from '@/lib/notify'
import {
  useCrmReportCatalog,
  useDeleteCrmReportEntry,
  useDuplicateCrmReportEntry,
} from '@/src/hooks/use-crm-report-hub'

/** Registered reports of the workspace (defaults first), above the custom ones. */
export function CrmReportHub({
  workspaceId,
  slug,
}: {
  workspaceId: string
  slug: string
}) {
  const catalog = useCrmReportCatalog(workspaceId)
  const duplicate = useDuplicateCrmReportEntry(workspaceId)
  const remove = useDeleteCrmReportEntry(workspaceId)

  if (catalog.isPending) {
    return <p className='text-sm text-muted-foreground'>Carregando...</p>
  }
  if (catalog.isError) {
    return (
      <p role='alert' className='text-sm text-destructive'>
        {catalog.error.message}
      </p>
    )
  }

  return (
    <section
      aria-label='Relatórios padrão'
      className='grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3'
    >
      {catalog.data.map((entry) => (
        <Card key={entry.id} size='sm'>
          <CardHeader>
            <CardTitle className='flex items-center gap-2'>
              <Link
                href={`/${slug}/crm/reports/standard/${entry.reportKey}${
                  Object.keys(entry.filters).length
                    ? `?${new URLSearchParams(entry.filters).toString()}`
                    : ''
                }`}
                className='hover:underline'
              >
                {entry.name}
              </Link>
              {entry.isDefault && <Badge variant='secondary'>Padrão</Badge>}
            </CardTitle>
          </CardHeader>
          <CardContent className='flex flex-col gap-3'>
            <p className='line-clamp-3 text-sm text-muted-foreground'>
              {entry.description}
            </p>
            <p className='text-xs text-muted-foreground'>
              Tabela com filtros e exportação em Excel, CSV e PDF.
            </p>
            <div className='flex gap-2'>
              <Button
                type='button'
                size='sm'
                variant='outline'
                disabled={duplicate.isPending}
                onClick={() =>
                  duplicate.mutate(entry.id, {
                    onSuccess: () => notify.success('Relatório duplicado'),
                    onError: (error) => notify.error(error.message),
                  })
                }
              >
                Duplicar
              </Button>
              {!entry.isSystem && (
                <Button
                  type='button'
                  size='sm'
                  variant='ghost'
                  disabled={remove.isPending}
                  onClick={() =>
                    remove.mutate(entry.id, {
                      onSuccess: () => notify.success('Relatório excluído'),
                      onError: (error) => notify.error(error.message),
                    })
                  }
                >
                  Excluir
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      ))}
    </section>
  )
}
