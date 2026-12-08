'use client'

import { useState } from 'react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useCrmGoalMembers, useCrmGoalTeams } from '@/src/hooks/use-crm-goals'
import {
  defaultSalesReportFilters,
  type SalesReportFilterState,
  useCrmSalesReport,
} from '@/src/hooks/use-crm-sales-report'
import { leadsHref } from './drill-down'
import { SalesFunnelChart } from './sales-funnel-chart'
import { SalesKpiCards } from './sales-kpi-cards'
import { SalesReportControls } from './sales-report-controls'
import { SalesTrendCharts } from './sales-trend-charts'
import { SortableReportTable } from './sortable-report-table'

type TableView = 'individual' | 'team'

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
    <section
      aria-label={title}
      className='space-y-3 rounded-xl border border-border/70 bg-card p-4 shadow-xs'
    >
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <h2 className='font-heading font-semibold text-base'>{title}</h2>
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
  const teams = useCrmGoalTeams(workspaceId)
  const members = useCrmGoalMembers(workspaceId)

  const data = report.data
  const range = { from: filters.from, to: filters.to }
  const seesEveryone = data?.scope.seesEveryone ?? false
  const activeView: TableView = data?.scope.seesTeams ? view : 'individual'

  return (
    <div className='mx-auto w-full max-w-7xl space-y-5 p-6'>
      <header className='space-y-1'>
        <h1 className='font-heading font-semibold text-xl'>
          Desempenho comercial
        </h1>
        <p className='text-muted-foreground text-sm'>
          Tempos de resposta e de ciclo, conversão por etapa, receita, metas e
          ranking. Passe o mouse sobre um indicador para ver como é calculado.
        </p>
      </header>

      <SalesReportControls
        filters={filters}
        onChange={setFilters}
        teams={seesEveryone ? (teams.data ?? []) : []}
        users={seesEveryone ? (members.data ?? []) : null}
      />

      {report.isError ? (
        <Alert variant='destructive'>
          <AlertTitle>Não foi possível carregar o relatório</AlertTitle>
          <AlertDescription>
            {report.error instanceof Error ? report.error.message : 'Tente novamente.'}
          </AlertDescription>
        </Alert>
      ) : null}

      {!data && report.isLoading ? (
        <div className='space-y-3' aria-busy='true'>
          <Skeleton className='h-24 w-full' />
          <Skeleton className='h-64 w-full' />
        </div>
      ) : null}

      {data ? (
        <>
          {data.truncated.length > 0 ? (
            <Alert>
              <AlertTitle>Resultado parcial</AlertTitle>
              <AlertDescription>
                Há dados demais em: {data.truncated.map((key) => TRUNCATION_LABELS[key] ?? key).join(', ')}.
                Estreite o período ou os filtros para números completos.
              </AlertDescription>
            </Alert>
          ) : null}

          {!data.scope.seesEveryone ? (
            <p className='text-muted-foreground text-xs'>
              Você vê apenas os seus próprios números. Um gestor pode liberar a
              visão da equipe em Configurações do CRM.
            </p>
          ) : null}

          <SalesKpiCards kpis={data.kpis} />

          <Section title='Conversão por etapa do funil'>
            <div className='grid gap-6 lg:grid-cols-2'>
              <SalesFunnelChart
                rows={data.tables.funnel.rows}
                slug={slug}
                range={range}
              />
              <SortableReportTable
                label='Conversão por etapa'
                columns={data.tables.funnel.columns}
                rows={data.tables.funnel.rows}
                initialSort={{ key: '', direction: 'asc' }}
                emptyMessage='Nenhum lead captado no período.'
              />
            </div>
          </Section>

          <Section title='Tendência'>
            <SalesTrendCharts series={data.series ?? []} />
          </Section>

          <Section
            title='Desempenho'
            actions={
              data.scope.seesTeams ? (
                <Tabs
                  value={activeView}
                  onValueChange={(value) => value && setView(value as TableView)}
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
              <SortableReportTable
                key='individual'
                label='Desempenho individual'
                columns={data.tables.individual.columns}
                rows={data.tables.individual.rows}
                rowHref={(row) =>
                  leadsHref(slug, range, { ownerId: String(row.userId) })
                }
                emptyMessage='Nenhum vendedor para os filtros escolhidos.'
              />
            ) : (
              <SortableReportTable
                key='team'
                label='Desempenho por equipe'
                columns={data.tables.team.columns}
                rows={data.tables.team.rows}
                emptyMessage='Nenhuma equipe com membros para os filtros escolhidos.'
              />
            )}
          </Section>
        </>
      ) : null}
    </div>
  )
}
