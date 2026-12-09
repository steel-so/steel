'use client'

import { KanbanIcon, Table01Icon } from '@hugeicons-pro/core-stroke-rounded'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CrmCloseForecastSummary } from '@/app/_components/crm/crm-close-forecast-summary'
import { CrmDemoMeetingsSection } from '@/app/_components/crm/crm-demo-meetings-section'
import { CrmFollowUpsSection } from '@/app/_components/crm/crm-follow-ups-section'
import { CrmOpportunityLineItems } from '@/app/_components/crm/crm-opportunity-line-items'
import { CrmRecordTimeline } from '@/app/_components/crm/crm-record-timeline'
import { DealRoomPanel } from '@/app/_components/crm/deals/deal-room-panel'
import { OpportunityProposalButton } from '@/app/_components/crm/deals/opportunity-proposal-button'
import { OpportunityHealthPanel } from '@/app/_components/crm/health/health-panel'
import {
  HealthBadge,
  HealthNextAction,
} from '@/app/_components/crm/health/health-parts'
import {
  OpportunityLossDialog,
  type OpportunityLossInput,
} from '@/app/_components/crm/opportunity-loss-dialog'
import { OpportunityProductsCell } from '@/app/_components/crm/opportunity-products-cell'
import { OpportunityReopenDialog } from '@/app/_components/crm/opportunity-reopen-dialog'
import {
  LinkedItemsField,
  useCatalogItems,
} from '@/app/_components/crm/product-service-picker'
import {
  CRM_TABLE_TOUR_ANCHORS,
  type RecordRowAction,
} from '@/app/_components/crm/records/crm-record-table'
import { CrmResourceTable } from '@/app/_components/crm/records/crm-resource-table'
import type { GridColumn } from '@/app/_components/crm/table/grid'
import { CrmKanbanView } from '@/app/_components/crm/table/kanban-view'
import { CrmTimeline } from '@/app/_components/crm/timeline/crm-timeline'
import { CustomerContactButtons } from '@/app/_components/customer-360/customer-contact-buttons'
import { RecordDocumentsSection } from '@/app/_components/documents/record-documents-section'
import { useCan } from '@/app/_components/workspace/workspace-permissions'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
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
import {
  CRM_OPPORTUNITY_LOSS_REASON_OPTIONS,
  crmOpportunityLossReasonLabel,
} from '@/src/lib/crm-opportunity-loss-reason'
import type { CrmOpportunityHealthDTO } from '@/types/crm-health'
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
    key: 'productId',
    header: 'Produto',
    kind: 'relation',
    relationKind: 'products',
    clearable: true,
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

/** Columns the list shows; the rest (audit fields, strategy) stay in the panel and the search. */
const LIST_KEYS = [
  'name',
  'amount',
  'pipelineId',
  'stageId',
  'productId',
  'probability',
  'closeDate',
  'companyId',
  'pointOfContactId',
  'ownerId',
  'lineItems',
  'lossReason',
]

const OWNER_STRATEGY_HINTS = {
  PORTFOLIO: 'Atribuída por carteira',
  PRODUCT: 'Atribuída por produto',
  ROUND_ROBIN: 'Atribuída por rodízio',
} as const

const BRL = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
})

function FilterSelect({
  label,
  value,
  onChange,
  allLabel,
  options,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  allLabel: string
  options: { value: string; label: string }[]
}) {
  return (
    <div className='grid gap-1.5'>
      <Label className='text-muted-foreground text-xs'>{label}</Label>
      <select
        aria-label={`Filtrar por ${label.toLowerCase()}`}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className='h-8 w-full rounded-md border bg-background px-2 text-sm'
      >
        <option value=''>{allLabel}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  )
}

function KanbanCard({
  record,
  companyName,
  deal,
}: {
  record: CrmOpportunityDTO
  companyName?: string
  deal?: CrmOpportunityHealthDTO
}) {
  return (
    <div className='flex flex-col gap-1.5'>
      <span className='truncate font-medium'>
        {record.name || 'Oportunidade sem nome'}
      </span>
      {companyName ? (
        <span className='truncate text-muted-foreground text-xs'>
          {companyName}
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
}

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
  const { isLoading, error, isRetrying, refetch } = list
  const { lookups } = useCrmWorkspaceLookups(workspaceId, LOOKUP_KINDS)
  const { data: customFields } = useCrmCustomFields(workspaceId, 'OPPORTUNITY')

  const { items: catalog } = useCatalogItems(workspaceId)
  const pipelines = useCrmPipelineStages(workspaceId)
  const stageInfo = useMemo(() => {
    const map = new Map<string, { name: string; lost: boolean }>()
    for (const pipeline of pipelines.data ?? []) {
      for (const stage of pipeline.stages) {
        map.set(stage.id, { name: stage.name, lost: stage.category === 'LOST' })
      }
    }
    return map
  }, [pipelines.data])
  const lostStageIds = useMemo(
    () =>
      new Set(
        [...stageInfo.entries()]
          .filter(([, info]) => info.lost)
          .map(([id]) => id),
      ),
    [stageInfo],
  )
  const [productFilter, setProductFilter] = useState('')
  const [lossFilter, setLossFilter] = useState('')
  const [pipelineFilter, setPipelineFilter] = useState('')
  const [reopening, setReopening] = useState<{
    id: string
    name: string
  } | null>(null)
  const [lossPrompt, setLossPrompt] = useState<{ stageName: string } | null>(
    null,
  )
  const lossResolver = useRef<
    ((value: OpportunityLossInput | null) => void) | null
  >(null)
  const canEdit = useCan('opportunities', 'EDIT')
  const columns = useMemo<GridColumn[]>(
    () => [
      ...COLUMNS,
      {
        key: 'ownerStrategy',
        header: 'Atribuição',
        kind: 'custom',
        readonly: true,
        renderCell: (row) => {
          const strategy =
            row.ownerStrategy as CrmOpportunityDTO['ownerStrategy']
          return strategy ? (
            <span className='text-muted-foreground text-xs'>
              {OWNER_STRATEGY_HINTS[strategy]}
            </span>
          ) : null
        },
      },
      {
        key: 'lineItems',
        header: 'Produtos e serviços',
        kind: 'custom',
        readonly: true,
        renderCell: (row) => (
          <div role='presentation' onClick={(event) => event.stopPropagation()}>
            <OpportunityProductsCell
              workspaceId={workspaceId}
              opportunityId={row.id as string}
              lineItems={
                (row.lineItems as CrmOpportunityDTO['lineItems']) ?? []
              }
              catalog={catalog}
              canEdit={canEdit}
              onChanged={refetch}
            />
          </div>
        ),
      },
      {
        key: 'lossReason',
        header: 'Motivo da perda',
        kind: 'custom',
        readonly: true,
        renderCell: (row) =>
          row.lossReason ? (
            <span className='text-sm'>
              {crmOpportunityLossReasonLabel(row.lossReason as string)}
            </span>
          ) : null,
      },
      ...customFieldColumns(customFields ?? []),
    ],
    [customFields, workspaceId, catalog, canEdit, refetch],
  )
  const health = useCrmOpportunityHealthMap(workspaceId)
  // Kanban shows one funnel at a time: dragging only changes the stage, and a
  // stage belongs to a single funnel.
  const kanbanPipeline =
    pipelines.data?.find((pipeline) => pipeline.id === pipelineFilter) ??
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
  const items = useMemo(
    () =>
      list.items.map(
        (item) =>
          ({ ...item, ...(item.customFields ?? {}) }) as CrmOpportunityDTO,
      ),
    [list.items],
  )
  const rowFilter = useCallback(
    (row: CrmOpportunityDTO) =>
      (!productFilter || row.productId === productFilter) &&
      (!lossFilter || row.lossReason === lossFilter) &&
      (!pipelineFilter || row.pipelineId === pipelineFilter),
    [productFilter, lossFilter, pipelineFilter],
  )
  const activeFilters =
    Number(Boolean(productFilter)) +
    Number(Boolean(lossFilter)) +
    Number(Boolean(pipelineFilter))

  // Moving a deal into a LOST stage (grid cell, kanban drag or panel) asks
  // for the loss reason first; cancelling the dialog cancels the move.
  const beforePatch = useCallback(
    (id: string, fields: Record<string, unknown>) => {
      const target =
        typeof fields.stageId === 'string'
          ? stageInfo.get(fields.stageId)
          : undefined
      const current = list.items.find((item) => item.id === id)
      if (!target?.lost || (current && lostStageIds.has(current.stageId))) {
        return Promise.resolve(fields)
      }
      setLossPrompt({ stageName: target.name })
      return new Promise<Record<string, unknown> | null>((resolve) => {
        lossResolver.current = (value) =>
          resolve(value ? { ...fields, ...value } : null)
      })
    },
    [stageInfo, list.items, lostStageIds],
  )

  function settleLoss(value: OpportunityLossInput | null) {
    lossResolver.current?.(value)
    lossResolver.current = null
    setLossPrompt(null)
  }

  const viewStorageKey = `steel:crm-table-view:${workspaceId}:opportunities`
  const [view, setView] = useState<'table' | 'kanban'>(() => {
    if (typeof window === 'undefined') return 'table'
    try {
      return window.localStorage.getItem(viewStorageKey) === 'kanban'
        ? 'kanban'
        : 'table'
    } catch {
      return 'table'
    }
  })
  useEffect(() => {
    try {
      window.localStorage.setItem(viewStorageKey, view)
    } catch {
      // Storage full or blocked: the view just is not remembered.
    }
  }, [view, viewStorageKey])
  const hasKanban = kanbanColumns.length > 0

  const rowActions = useCallback(
    (row: CrmOpportunityDTO): RecordRowAction<CrmOpportunityDTO>[] =>
      canEdit && lostStageIds.has(row.stageId)
        ? [
            {
              key: 'reopen',
              label: 'Reabrir',
              onSelect: (target) =>
                setReopening({ id: target.id, name: target.name }),
            },
          ]
        : [],
    [canEdit, lostStageIds],
  )

  const listKeys = useMemo(
    () => [
      ...LIST_KEYS,
      ...customFieldColumns(customFields ?? []).map((column) => column.key),
    ],
    [customFields],
  )

  const filters = (
    <>
      <FilterSelect
        label='Produto'
        value={productFilter}
        onChange={setProductFilter}
        allLabel='Todos os produtos'
        options={catalog.map((product) => ({
          value: product.id,
          label: product.name,
        }))}
      />
      <FilterSelect
        label='Motivo da perda'
        value={lossFilter}
        onChange={setLossFilter}
        allLabel='Todos os motivos'
        options={CRM_OPPORTUNITY_LOSS_REASON_OPTIONS}
      />
      {(pipelines.data?.length ?? 0) > 1 ? (
        <FilterSelect
          label='Funil'
          value={pipelineFilter}
          onChange={setPipelineFilter}
          allLabel='Todos os funis'
          options={(pipelines.data ?? []).map((pipeline) => ({
            value: pipeline.id,
            label: pipeline.name,
          }))}
        />
      ) : null}
    </>
  )

  return (
    <>
      <OpportunityLossDialog
        open={lossPrompt !== null}
        stageName={lossPrompt?.stageName}
        onConfirm={(input) => settleLoss(input)}
        onCancel={() => settleLoss(null)}
      />
      {reopening ? (
        <OpportunityReopenDialog
          workspaceId={workspaceId}
          opportunityId={reopening.id}
          opportunityName={reopening.name}
          open
          onOpenChange={(open) => {
            if (!open) setReopening(null)
          }}
          onReopened={refetch}
        />
      ) : null}
      <CrmResourceTable<CrmOpportunityDTO>
        workspaceId={workspaceId}
        slug={slug}
        resource='opportunities'
        title='Oportunidades'
        noun={{ singular: 'oportunidade', plural: 'oportunidades' }}
        columns={columns}
        listKeys={listKeys}
        lookups={lookups}
        items={items}
        isLoading={isLoading}
        error={error}
        retrying={isRetrying}
        refetch={refetch}
        searchPlaceholder='Buscar oportunidades…'
        emptyLabel='Nada por aqui ainda'
        newLabel='Nova oportunidade'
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
        beforePatch={beforePatch}
        rowFilter={rowFilter}
        filters={filters}
        activeFilters={activeFilters}
        onClearFilters={() => {
          setProductFilter('')
          setLossFilter('')
          setPipelineFilter('')
        }}
        rowActions={rowActions}
        options={
          hasKanban ? (
            <div
              data-tour='crm-table-views'
              className='flex items-center gap-0.5 rounded-md border p-0.5'
            >
              <Button
                type='button'
                variant={view === 'table' ? 'secondary' : 'ghost'}
                size='icon-sm'
                onClick={() => setView('table')}
                aria-label='Visualizar em tabela'
              >
                <SteelIcon icon={Table01Icon} strokeWidth={2} />
              </Button>
              <Button
                type='button'
                variant={view === 'kanban' ? 'secondary' : 'ghost'}
                size='icon-sm'
                onClick={() => setView('kanban')}
                aria-label='Visualizar em kanban'
              >
                <SteelIcon icon={KanbanIcon} strokeWidth={2} />
              </Button>
            </div>
          ) : null
        }
        alternateView={
          hasKanban && view === 'kanban'
            ? ({ rows, patch, open }) => (
                <div className='h-full min-h-0 px-4 pb-2'>
                  <CrmKanbanView
                    items={rows}
                    groupByKey='stageId'
                    columns={kanbanColumns}
                    renderCard={(record) => (
                      <KanbanCard
                        record={record}
                        companyName={
                          record.companyId
                            ? lookups.maps.companies[record.companyId]
                            : undefined
                        }
                        deal={health.data?.get(record.id)}
                      />
                    )}
                    onMove={(id, stageId) => patch(id, { stageId })}
                    onCardClick={open}
                  />
                </div>
              )
            : undefined
        }
        tourAnchors={CRM_TABLE_TOUR_ANCHORS}
        panel={{
          renderExtra: (record) => (
            <div className='flex flex-col gap-5'>
              {canEdit && lostStageIds.has(record.stageId) ? (
                <Button
                  size='sm'
                  variant='outline'
                  className='self-start'
                  onClick={() =>
                    setReopening({ id: record.id, name: record.name })
                  }
                >
                  Reabrir oportunidade
                </Button>
              ) : null}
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
              <CrmTimeline
                workspaceId={workspaceId}
                workspaceSlug={slug}
                entity={{ type: 'OPPORTUNITY', id: record.id }}
              />
            </div>
          ),
        }}
      />
    </>
  )
}
