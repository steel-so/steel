'use client'

import { useMemo, useState } from 'react'
import { CrmCloseForecastSummary } from '@/app/_components/crm/crm-close-forecast-summary'
import { CrmDemoMeetingsSection } from '@/app/_components/crm/crm-demo-meetings-section'
import { CrmFollowUpsSection } from '@/app/_components/crm/crm-follow-ups-section'
import { CrmNlSearchBar } from '@/app/_components/crm/crm-nl-search-bar'
import {
  applyNlResult,
  type CrmNlAnyResult,
} from '@/app/_components/crm/crm-nl-search-result'
import { CrmOpportunityLineItems } from '@/app/_components/crm/crm-opportunity-line-items'
import { CrmRecordTimeline } from '@/app/_components/crm/crm-record-timeline'
import { DealRoomPanel } from '@/app/_components/crm/deals/deal-room-panel'
import { OpportunityProposalButton } from '@/app/_components/crm/deals/opportunity-proposal-button'
import { OpportunityHealthPanel } from '@/app/_components/crm/health/health-panel'
import {
  HealthBadge,
  HealthNextAction,
} from '@/app/_components/crm/health/health-parts'
import { OpportunityProductsCell } from '@/app/_components/crm/opportunity-products-cell'
import {
  LinkedItemsField,
  useCatalogItems,
} from '@/app/_components/crm/product-service-picker'
import { DataTable } from '@/app/_components/crm/table/data-table'
import type { GridColumn } from '@/app/_components/crm/table/grid'
import { CustomerContactButtons } from '@/app/_components/customer-360/customer-contact-buttons'
import { RecordDocumentsSection } from '@/app/_components/documents/record-documents-section'
import { useCan } from '@/app/_components/workspace/workspace-permissions'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  customFieldColumns,
  useCrmCustomFields,
} from '@/src/hooks/use-crm-custom-field'
import { useCrmOpportunityHealthMap } from '@/src/hooks/use-crm-health'
import { useCrmResourceList } from '@/src/hooks/use-crm-resource-list'
import { useCrmPipelineStages } from '@/src/hooks/use-crm-stage-columns'
import {
  type LookupKind,
  useCrmWorkspaceLookups,
} from '@/src/hooks/use-crm-workspace-lookups'
import type { CrmOpportunityDTO } from '@/types/crm-opportunity'

const LOOKUP_KINDS: LookupKind[] = [
  'companies',
  'people',
  'users',
  'pipelines',
  'stages',
  'products',
]

const COLUMNS: GridColumn[] = [
  {
    key: 'name',
    header: 'Nome',
    kind: 'text',
    required: true,
    primary: true,
    placeholder: 'Renovação anual — Acme',
  },
  { key: 'amount', header: 'Valor', kind: 'money', placeholder: '50000' },
  {
    key: 'pipelineId',
    header: 'Funil',
    kind: 'relation',
    relationKind: 'pipelines',
  },
  {
    key: 'stageId',
    header: 'Etapa',
    kind: 'relation',
    relationKind: 'stages',
  },
  {
    key: 'probability',
    header: '% de fechamento',
    kind: 'number',
    placeholder: '20',
  },
  { key: 'closeDate', header: 'Data de fechamento', kind: 'date' },
  {
    key: 'companyId',
    header: 'Empresa',
    kind: 'relation',
    relationKind: 'companies',
    clearable: true,
  },
  {
    key: 'pointOfContactId',
    header: 'Ponto de contato',
    kind: 'relation',
    relationKind: 'people',
    clearable: true,
  },
  {
    key: 'ownerId',
    header: 'Responsável',
    kind: 'relation',
    relationKind: 'users',
    clearable: true,
  },
  {
    key: 'createdById',
    header: 'Criado por',
    kind: 'relation',
    relationKind: 'users',
    readonly: true,
  },
  {
    key: 'updatedById',
    header: 'Atualizado por',
    kind: 'relation',
    relationKind: 'users',
    readonly: true,
  },
  { key: 'createdAt', header: 'Criado em', kind: 'readonly-date' },
  { key: 'updatedAt', header: 'Última atualização', kind: 'readonly-date' },
]

const BRL = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
})

export function CrmOpportunitiesTable({
  workspaceId,
  slug,
}: {
  workspaceId: string
  slug: string
}) {
  const list = useCrmResourceList<CrmOpportunityDTO>(
    workspaceId,
    'opportunities',
  )
  const { items, isLoading, error, refetch } = list
  const { lookups } = useCrmWorkspaceLookups(workspaceId, LOOKUP_KINDS)
  const { data: customFields } = useCrmCustomFields(workspaceId, 'OPPORTUNITY')

  const { items: catalog } = useCatalogItems(workspaceId)
  const [nlResult, setNlResult] = useState<CrmNlAnyResult | null>(null)
  const canEdit = useCan('opportunities', 'EDIT')
  const columns = useMemo<GridColumn[]>(
    () => [
      ...COLUMNS,
      {
        key: 'lineItems',
        header: 'Produtos e serviços',
        kind: 'custom',
        readonly: true,
        renderCell: (row) => (
          <OpportunityProductsCell
            workspaceId={workspaceId}
            opportunityId={row.id as string}
            lineItems={(row.lineItems as CrmOpportunityDTO['lineItems']) ?? []}
            catalog={catalog}
            canEdit={canEdit}
            onChanged={refetch}
          />
        ),
      },
      ...customFieldColumns(customFields ?? []),
    ],
    [customFields, workspaceId, catalog, canEdit, refetch],
  )
  const health = useCrmOpportunityHealthMap(workspaceId)
  const pipelines = useCrmPipelineStages(workspaceId)
  const [pipelineChoice, setPipelineChoice] = useState<string | null>(null)
  // Kanban shows one funnel at a time: dragging only changes the stage, and a
  // stage belongs to a single funnel.
  const kanbanPipeline =
    pipelines.data?.find((pipeline) => pipeline.id === pipelineChoice) ??
    pipelines.data?.[0] ??
    null
  const kanbanColumns = useMemo(
    () =>
      (kanbanPipeline?.stages ?? []).map((stage) => ({
        value: stage.id,
        label: stage.name,
      })),
    [kanbanPipeline],
  )
  const rows = useMemo(
    () =>
      applyNlResult(items, nlResult).map((item) => ({
        ...item,
        ...(item.customFields ?? {}),
      })),
    [items, nlResult],
  )

  return (
    <div className='flex h-full min-h-0 flex-col'>
      <CrmNlSearchBar workspaceId={workspaceId} onResult={setNlResult} />
      <div className='min-h-0 flex-1'>
        <DataTable
          columns={columns}
          data={rows}
          workspaceId={workspaceId}
          slug={slug}
          resource='opportunities'
          createTitle='oportunidade'
          createExtra={{
            key: 'lineItems',
            label: 'Produtos e serviços',
            render: ({ value, onChange }) => (
              <LinkedItemsField
                workspaceId={workspaceId}
                value={value}
                onChange={onChange}
              />
            ),
          }}
          lookups={lookups}
          isLoading={isLoading}
          error={error}
          searchPlaceholder='Buscar oportunidades…'
          refetch={refetch}
          headerExtra={
            (pipelines.data?.length ?? 0) > 1 && kanbanPipeline ? (
              <Select
                items={pipelines.data?.map((pipeline) => ({
                  value: pipeline.id,
                  label: pipeline.name,
                }))}
                value={kanbanPipeline.id}
                onValueChange={(value) => setPipelineChoice(value as string)}
              >
                <SelectTrigger
                  aria-label='Funil do kanban'
                  className='h-8 w-44'
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {pipelines.data?.map((pipeline) => (
                    <SelectItem key={pipeline.id} value={pipeline.id}>
                      {pipeline.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null
          }
          kanban={
            kanbanColumns.length > 0
              ? {
                  groupByKey: 'stageId',
                  columns: kanbanColumns,
                  renderCard: (record) => {
                    const deal = health.data?.get(record.id)
                    return (
                      <div className='flex flex-col gap-1.5'>
                        <span className='truncate font-medium'>
                          {record.name || 'Oportunidade sem nome'}
                        </span>
                        {record.companyId ? (
                          <span className='truncate text-muted-foreground text-xs'>
                            {lookups.maps.companies[record.companyId] ?? ''}
                          </span>
                        ) : null}
                        {record.amount ? (
                          <span className='text-xs tabular-nums'>
                            {BRL.format(record.amount)}
                          </span>
                        ) : null}
                        {deal ? (
                          <>
                            <HealthBadge
                              level={deal.level}
                              levelLabel={deal.levelLabel}
                              riskScore={deal.riskScore}
                              factors={deal.factors}
                              className='self-start'
                            />
                            {deal.level !== 'LOW' ? (
                              <HealthNextAction action={deal.nextAction} />
                            ) : null}
                          </>
                        ) : null}
                      </div>
                    )
                  },
                }
              : undefined
          }
          renderRecordExtra={(record) => (
            <div className='flex flex-col gap-5'>
              <CustomerContactButtons
                workspaceId={workspaceId}
                slug={slug}
                target={{ opportunityId: record.id }}
                hasPhone={Boolean(record.pointOfContactId)}
              />
              <OpportunityProposalButton
                workspaceId={workspaceId}
                opportunityId={record.id}
              />
              <OpportunityHealthPanel
                workspaceId={workspaceId}
                opportunityId={record.id}
                canEdit={canEdit}
              />
              <DealRoomPanel
                workspaceId={workspaceId}
                opportunityId={record.id}
                canEdit={canEdit}
              />
              <CrmCloseForecastSummary
                workspaceId={workspaceId}
                opportunityId={record.id}
                canEdit={canEdit}
                onChanged={refetch}
              />
              <CrmFollowUpsSection
                workspaceId={workspaceId}
                opportunityId={record.id}
                personId={record.pointOfContactId}
                companyId={record.companyId}
              />
              <CrmDemoMeetingsSection
                workspaceId={workspaceId}
                opportunityId={record.id}
                canEdit={canEdit}
              />
              <CrmOpportunityLineItems
                workspaceId={workspaceId}
                opportunityId={record.id}
                productOptions={lookups.options.products}
                catalog={catalog}
                slug={slug}
                onChanged={refetch}
              />
              <RecordDocumentsSection
                workspaceId={workspaceId}
                slug={slug}
                link={{
                  opportunityId: record.id,
                  companyId: record.companyId,
                  personId: record.pointOfContactId,
                }}
                listBy='opportunityId'
                defaultKind='PROPOSAL'
                defaultTitle={record.name ? `Proposta — ${record.name}` : ''}
              />
              <CrmRecordTimeline
                workspaceId={workspaceId}
                opportunityId={record.id}
                userMap={lookups.maps.users}
              />
            </div>
          )}
        />
      </div>
    </div>
  )
}
