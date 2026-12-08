'use client'

import { useState } from 'react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  defaultSalesReportFilters,
  type SalesReportFilterState,
  useCrmSalesReport,
} from '@/src/hooks/use-crm-sales-report'
import { ReportDataTable } from '../report-data-table'
import { ReportPageHeader, ReportSummaryStrip } from '../report-page-parts'
import { leadsHref } from './drill-down'
import { SalesReportControls, SalesReportExport } from './sales-report-controls'

type TableView = 'individual' | 'team'

const SUMMARY_KEYS = [
  'leadsCaptured',
  'salesCount',
  'totalRevenue',
  'conversionRate',
]

const TRUNCATION_LABELS: Record<string, string> = {
  leads: 'leads captados',
  closedLeads: 'leads fechados',
  stageEvents: 'histórico de etapas',
  opportunities: 'oportunidades',
  contracts: 'contratos',
  replyLeads: 'leads com conversa',
  messages: 'mensagens',
}

function Section({
  title,
  children,
  actions,
}: {
  title: string
  children: React.ReactNode
  actions?: React.ReactNode
}) {
  return (
    <section aria-label={title} className='space-y-2'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <h2 className='font-heading font-semibold text-sm'>{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  )
}

export function SalesPerformanceReport({
  workspaceId,
  slug,
}: {
  workspaceId: string
  slug: string
}) {
  const [filters, setFilters] = useState<SalesReportFilterState>(() =>
    defaultSalesReportFilters(),
  )
  const [view, setView] = useState<TableView>('individual')
  const report = useCrmSalesReport(workspaceId, filters)

  const data = report.data
  const range = { from: filters.from, to: filters.to }
  const activeView: TableView = data?.scope.seesTeams ? view : 'individual'

  return (
    <div className='mx-auto flex w-full max-w-7xl flex-col gap-4 p-6'>
      <ReportPageHeader
        title='Desempenho comercial'
        description='Ranking de vendedores e equipes e conversão por etapa do funil, com receita, metas e tempos de resposta.'
        slug={slug}
        actions={
          <SalesReportExport
            workspaceId={workspaceId}
            filters={filters}
            disabled={!data}
          />
        }
      />

      <SalesReportControls
        workspaceId={workspaceId}
        filters={filters}
        onChange={setFilters}
      />

      {report.isError ? (
        <Alert variant='destructive'>
          <AlertTitle>Não foi possível carregar o relatório</AlertTitle>
          <AlertDescription>
            {report.error instanceof Error
              ? report.error.message
              : 'Tente novamente.'}
          </AlertDescription>
        </Alert>
      ) : null}

      {!data && report.isLoading ? (
        <div className='space-y-3' aria-busy='true'>
          <Skeleton className='h-16 w-full' />
          <Skeleton className='h-64 w-full' />
        </div>
      ) : null}

      {data ? (
        <>
          {data.truncated.length > 0 ? (
            <Alert>
              <AlertTitle>Resultado parcial</AlertTitle>
              <AlertDescription>
                Há dados demais em:{' '}
                {data.truncated
                  .map((key) => TRUNCATION_LABELS[key] ?? key)
                  .join(', ')}
                . Estreite o período ou os filtros para números completos.
              </AlertDescription>
            </Alert>
          ) : null}

          {!data.scope.seesEveryone ? (
            <p className='text-muted-foreground text-xs'>
              Você vê apenas os seus próprios números. Um gestor pode liberar a
              visão da equipe em Configurações do CRM.
            </p>
          ) : null}

          <ReportSummaryStrip
            kpis={SUMMARY_KEYS.flatMap((key) =>
              data.kpis.filter((kpi) => kpi.key === key),
            )}
          />

          <Section
            title='Desempenho'
            actions={
              data.scope.seesTeams ? (
                <Tabs
                  value={activeView}
                  onValueChange={(value) =>
                    value && setView(value as TableView)
                  }
                >
                  <TabsList>
                    <TabsTrigger value='individual'>Individual</TabsTrigger>
                    <TabsTrigger value='team'>Por equipe</TabsTrigger>
                  </TabsList>
                </Tabs>
              ) : null
            }
          >
            {activeView === 'individual' ? (
              <ReportDataTable
                key='individual'
                label='Desempenho individual'
                columns={data.tables.individual.columns}
                rows={data.tables.individual.rows}
                initialSort={{ key: 'rank', direction: 'asc' }}
                link={{
                  columnKey: 'name',
                  href: (row) =>
                    leadsHref(slug, range, { ownerId: String(row.userId) }),
                }}
                itemLabel={{ one: 'vendedor', other: 'vendedores' }}
                emptyMessage='Nenhum vendedor para os filtros escolhidos.'
              />
            ) : (
              <ReportDataTable
                key='team'
                label='Desempenho por equipe'
                columns={data.tables.team.columns}
                rows={data.tables.team.rows}
                initialSort={{ key: 'rank', direction: 'asc' }}
                itemLabel={{ one: 'equipe', other: 'equipes' }}
                emptyMessage='Nenhuma equipe com membros para os filtros escolhidos.'
              />
            )}
          </Section>

          <Section title='Conversão por etapa do funil'>
            <ReportDataTable
              label='Conversão por etapa'
              columns={data.tables.funnel.columns}
              rows={data.tables.funnel.rows}
              link={{
                columnKey: 'label',
                href: (row) =>
                  leadsHref(slug, range, { stage: String(row.stage) }),
              }}
              itemLabel={{ one: 'etapa', other: 'etapas' }}
              emptyMessage='Nenhum lead captado no período.'
            />
          </Section>
        </>
      ) : null}
    </div>
  )
}
