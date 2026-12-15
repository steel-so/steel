'use client'

import {
  Calendar01Icon,
  Download01Icon,
  Mail01Icon,
  TelephoneIcon,
  WhatsappIcon,
} from '@hugeicons-pro/core-stroke-rounded'
import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  CallButton,
  WhatsAppButton,
} from '@/app/_components/contact-actions/contact-buttons'
import { ApolloImportDialog } from '@/app/_components/crm/apollo/apollo-import-dialog'
import {
  BlockedBadge,
  useBlockedRows,
} from '@/app/_components/crm/communication-block/blocked-badge'
import {
  CreateLeadDialog,
  LeadPanelShortcuts,
  LeadStagePanel,
} from '@/app/_components/crm/crm-lead-panels'
import {
  LEAD_STAGES,
  STAGE_LABELS,
  STAGE_STYLES,
} from '@/app/_components/crm/crm-lead-stage'
import { CrmImportButton } from '@/app/_components/crm/import/crm-import-dialog'
import {
  OpportunityLossDialog,
  type OpportunityLossInput,
} from '@/app/_components/crm/opportunity-loss-dialog'
import { useShortcut } from '@/app/_components/shortcuts/shortcuts-provider'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { notify } from '@/lib/notify'
import { cn } from '@/lib/utils'
import { useCrmLeadLinks } from '@/src/hooks/use-crm-lead-links'
import { useCrmLeadRecord } from '@/src/hooks/use-crm-lead-record'
import { useMoveCrmLeadStage } from '@/src/hooks/use-crm-lead-stage-events'
import {
  deleteCrmResource,
  useCrmResourceList,
} from '@/src/hooks/use-crm-resource-list'
import { useCrmWorkspaceLookups } from '@/src/hooks/use-crm-workspace-lookups'
import {
  type LeadListFilters,
  leadListSearchParams,
  parseLeadListFilters,
} from '@/src/lib/crm-lead-list-filters'
import { crmLeadLossLabel } from '@/src/lib/crm-lead-loss'
import { REVERT_TARGET_MESSAGES } from '@/src/lib/crm-lead-revert'
import { contactAttemptDetail } from '@/src/lib/whatsapp/lead-contact'
import type { CrmLeadDTO, CrmLeadStageDTO } from '@/types/crm-lead'
import {
  leadProgress,
  SCORE_HINT,
  TEMPERATURE_BAR,
  TEMPERATURE_LABELS,
  TEMPERATURES,
} from './crm-lead-temperature'
import { RecordAvatar, RecordFilter } from './crm-record-list'
import { RecordNoteComposer, RecordTaskButton } from './crm-record-quick-add'
import { CrmRecordSheet } from './crm-record-sheet'
import {
  CrmRecordTable,
  type RecordColumn,
  RecordContactCell,
  RecordNameCell,
  RecordProgressBar,
} from './crm-record-table'
import {
  LeadClassificationPanel,
  LeadTemperatureSelect,
} from './lead-classification'
import {
  LeadCampaignFact,
  LeadLocationFact,
  LeadOwnerFact,
  LeadSourceFact,
} from './lead-fact-editors'
import { LeadListFilterChips } from './lead-list-filter-chips'
import { useRevertTarget } from './use-revert-target'
import { useSelectedRecord } from './use-selected-record'

const CHANNEL_LABELS = {
  PHONE: 'Telefone',
  WHATSAPP: 'WhatsApp',
  EMAIL: 'E-mail',
  MEETING: 'Reunião',
  OTHER: 'Outro',
} as const

function companyKey(lead: CrmLeadDTO): string {
  if (lead.companyId) return lead.companyId
  const name = lead.company?.trim().toLowerCase()
  return name ? `name:${name}` : ''
}

/** Mirrors the drill-down filters into the page URL without navigating. */
function writeFiltersToUrl(filters: LeadListFilters) {
  const url = new URL(window.location.href)
  for (const key of ['stage', 'ownerId', 'from', 'to']) {
    url.searchParams.delete(key)
  }
  for (const [key, value] of leadListSearchParams(filters)) {
    url.searchParams.set(key, value)
  }
  window.history.replaceState(window.history.state, '', url)
}

export function CrmLeadWorkspace({
  workspaceId,
  slug,
  initialFilters,
}: {
  workspaceId: string
  slug: string
  initialFilters?: LeadListFilters
}) {
  const [listFilters, setListFilters] = useState<LeadListFilters>(
    () => initialFilters ?? {},
  )
  const applyListFilters = useCallback((next: LeadListFilters) => {
    setListFilters(next)
    writeFiltersToUrl(next)
  }, [])
  const listQuery = leadListSearchParams(listFilters).toString()
  const {
    items: leads,
    isLoading,
    error,
    refetch,
    isRetrying,
  } = useCrmResourceList<CrmLeadDTO>(
    workspaceId,
    listQuery ? `leads?${listQuery}` : 'leads',
  )
  const { lookups } = useCrmWorkspaceLookups(workspaceId, ['users'])
  const [selectedId, select] = useSelectedRecord()
  const [revertTarget, clearRevert] = useRevertTarget()
  const [search, setSearch] = useState('')
  const stage = listFilters.stage ?? ''
  const setStage = (value: string) =>
    applyListFilters({
      ...listFilters,
      stage: parseLeadListFilters({ stage: value }).stage,
    })
  const [source, setSource] = useState('')
  const [company, setCompany] = useState('')
  const owner = listFilters.ownerId ?? ''
  const setOwner = (value: string) =>
    applyListFilters({ ...listFilters, ownerId: value || undefined })
  const [temperature, setTemperature] = useState('')
  const [checked, setChecked] = useState<Set<string>>(new Set())
  const [createOpen, setCreateOpen] = useState(false)
  const [apolloOpen, setApolloOpen] = useState(false)
  const [stageLeadId, setStageLeadId] = useState<string | null>(null)
  const moveStage = useMoveCrmLeadStage(workspaceId)
  const { mutateAsync: moveLeadStage } = moveStage

  const [lossLeadId, setLossLeadId] = useState<string | null>(null)

  const handleStageMove = useCallback(
    async (
      leadId: string,
      to: CrmLeadStageDTO,
      loss?: OpportunityLossInput,
    ) => {
      if (to === 'LOST' && !loss) {
        setLossLeadId(leadId)
        return
      }
      try {
        await moveLeadStage({ leadId, stage: to, ...loss })
        notify.success(`Lead movido para "${STAGE_LABELS[to]}"`)
        setLossLeadId(null)
        refetch()
      } catch (err) {
        notify.error(err)
      }
    },
    [moveLeadStage, refetch],
  )

  useShortcut('create.lead', () => setCreateOpen(true))

  const sources = useMemo(
    () =>
      [...new Set(leads.map((lead) => lead.source).filter(Boolean))]
        .sort((a, b) => String(a).localeCompare(String(b), 'pt-BR'))
        .map((value) => ({ value: String(value), label: String(value) })),
    [leads],
  )

  const companies = useMemo(() => {
    const byKey = new Map<string, string>()
    for (const lead of leads) {
      const key = companyKey(lead)
      if (key && lead.company) byKey.set(key, byKey.get(key) ?? lead.company)
    }
    return [...byKey]
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'))
  }, [leads])

  const owners = useMemo(
    () =>
      Object.entries(lookups.maps.users)
        .map(([value, label]) => ({ value, label: String(label) }))
        .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR')),
    [lookups.maps.users, workspaceId, refetch],
  )

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase()
    return leads.filter((lead) => {
      if (stage && lead.stage !== stage) return false
      if (source && lead.source !== source) return false
      if (company && companyKey(lead) !== company) return false
      if (owner && lead.ownerId !== owner) return false
      if (temperature && lead.temperature !== temperature) return false
      if (!term) return true
      return [
        lead.name,
        lead.company,
        lead.source,
        lead.jobTitle,
        ...lead.emails,
        ...lead.phones,
      ]
        .join(' ')
        .toLowerCase()
        .includes(term)
    })
  }, [leads, search, stage, source, company, owner, temperature])

  const blocked = useBlockedRows(
    workspaceId,
    visible.map((lead) => ({
      key: lead.id,
      email: lead.emails[0],
      phone: lead.phones[0],
    })),
  )

  const columns: RecordColumn<CrmLeadDTO>[] = useMemo(
    () => [
      {
        key: 'name',
        header: 'Nome',
        className: 'min-w-48',
        sortValue: (lead) => lead.name,
        cell: (lead) => (
          <div className='flex items-center gap-2'>
            <RecordNameCell name={lead.name} />
            <BlockedBadge check={blocked[lead.id]} />
          </div>
        ),
      },
      {
        key: 'phone',
        header: 'Telefone',
        sortValue: (lead) => lead.phones[0],
        cell: (lead) => (
          <RecordContactCell
            primary={lead.phones[0]}
            secondary={lead.phones[1]}
          />
        ),
      },
      {
        key: 'email',
        header: 'E-mail',
        sortValue: (lead) => lead.emails[0],
        cell: (lead) => (
          <RecordContactCell
            primary={lead.emails[0]}
            secondary={lead.emails[1]}
          />
        ),
      },
      {
        key: 'company',
        header: 'Empresa',
        sortValue: (lead) => lead.company,
        cell: (lead) => lead.company ?? '—',
      },
      {
        key: 'owner',
        header: 'Vendedor responsável',
        sortValue: (lead) =>
          lead.ownerId ? lookups.maps.users[lead.ownerId] : null,
        cell: (lead) => {
          const name = lead.ownerId ? lookups.maps.users[lead.ownerId] : null
          return name ? (
            <div className='flex items-center gap-2'>
              <RecordAvatar
                name={String(name)}
                className='size-6 text-[10px]'
              />
              <span className='truncate'>{name}</span>
            </div>
          ) : (
            <span className='text-muted-foreground'>—</span>
          )
        },
      },
      {
        key: 'loss',
        header: 'Motivo da perda',
        cell: (lead) =>
          lead.closeResult === 'LOST' ? (
            <span data-testid='lead-loss-cell'>
              {crmLeadLossLabel(lead) ?? '—'}
            </span>
          ) : (
            <span className='text-muted-foreground'>—</span>
          ),
      },
      {
        key: 'progress',
        header: 'Progresso',
        sortValue: (lead) => leadProgress(lead.stage),
        cell: (lead) => {
          const progress = leadProgress(lead.stage)
          return progress === null ? (
            <span className='text-muted-foreground'>—</span>
          ) : (
            <RecordProgressBar value={progress} />
          )
        },
      },
      {
        key: 'temperature',
        header: 'Temperatura',
        cell: (lead) => (
          <LeadTemperatureSelect
            workspaceId={workspaceId}
            lead={lead}
            onChanged={refetch}
          />
        ),
      },
      {
        key: 'stage',
        header: 'Estágio',
        sortValue: (lead) => STAGE_LABELS[lead.stage],
        cell: (lead) => (
          <div
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
          >
            <DropdownMenu>
              <DropdownMenuTrigger
                className={cn(
                  'rounded px-2 py-0.5 font-medium text-xs outline-none',
                  STAGE_STYLES[lead.stage],
                )}
              >
                {STAGE_LABELS[lead.stage]}
              </DropdownMenuTrigger>
              <DropdownMenuContent align='start'>
                {LEAD_STAGES.map((value) => (
                  <DropdownMenuItem
                    key={value}
                    disabled={value === lead.stage}
                    onClick={() => void handleStageMove(lead.id, value)}
                  >
                    {STAGE_LABELS[value]}
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => setStageLeadId(lead.id)}>
                  Registros e histórico
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ),
      },
    ],
    [lookups.maps.users, handleStageMove, blocked],
  )

  const selected = leads.find((lead) => lead.id === selectedId) ?? null
  const stageLead = leads.find((lead) => lead.id === stageLeadId) ?? null

  useEffect(() => {
    if (!revertTarget || isLoading) return
    if (!leads.some((lead) => lead.id === revertTarget.leadId)) {
      notify.error(REVERT_TARGET_MESSAGES['lead-missing'])
      clearRevert()
      return
    }
    setStageLeadId(revertTarget.leadId)
    select(null)
  }, [revertTarget, isLoading, leads, select, clearRevert])

  return (
    <>
      <ApolloImportDialog
        open={apolloOpen}
        onOpenChange={setApolloOpen}
        workspaceId={workspaceId}
        slug={slug}
      />
      <OpportunityLossDialog
        open={!!lossLeadId}
        stageName={STAGE_LABELS.LOST}
        subject='o lead'
        onConfirm={(loss) =>
          lossLeadId ? void handleStageMove(lossLeadId, 'LOST', loss) : null
        }
        onCancel={() => setLossLeadId(null)}
      />
      <CreateLeadDialog
        workspaceId={workspaceId}
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={() => {
          setCreateOpen(false)
          refetch()
        }}
      />
      <CrmRecordTable
        title='Leads'
        total={visible.length}
        rows={visible}
        columns={columns}
        selectedId={selectedId}
        onSelect={select}
        search={search}
        onSearch={setSearch}
        searchPlaceholder='Buscar leads…'
        isLoading={isLoading}
        emptyLabel={
          leads.length === 0
            ? 'Você ainda não tem leads. Crie um ou importe uma lista.'
            : 'Nenhum lead encontrado.'
        }
        error={error}
        retrying={isRetrying}
        onRetry={refetch}
        onNew={() => setCreateOpen(true)}
        newLabel='Novo lead'
        tourAnchors={{
          search: { 'data-tour': 'leads-search' },
          filter: { 'data-tour': 'leads-filter' },
          new: { 'data-tour': 'leads-new' },
          board: { 'data-tour': 'leads-board' },
        }}
        checked={checked}
        onCheckedChange={setChecked}
        bulkDelete={{
          workspaceId,
          resource: 'leads',
          noun: { singular: 'lead', plural: 'leads' },
          onDeleted: refetch,
        }}
        onClearFilters={() => {
          setSearch('')
          setSource('')
          setCompany('')
          setTemperature('')
          applyListFilters({})
        }}
        activeFilters={
          (stage ? 1 : 0) +
          (source ? 1 : 0) +
          (company ? 1 : 0) +
          (owner ? 1 : 0) +
          (temperature ? 1 : 0) +
          (listFilters.from || listFilters.to ? 1 : 0)
        }
        chips={
          <LeadListFilterChips
            filters={listFilters}
            ownerName={owner ? lookups.maps.users[owner] : null}
            onChange={applyListFilters}
          />
        }
        filters={
          <>
            <RecordFilter
              label='Estágio'
              value={stage}
              onChange={setStage}
              options={LEAD_STAGES.map((value) => ({
                value,
                label: STAGE_LABELS[value],
              }))}
            />
            <RecordFilter
              label='Temperatura'
              value={temperature}
              onChange={setTemperature}
              options={TEMPERATURES.map((value) => ({
                value,
                label: TEMPERATURE_LABELS[value],
              }))}
            />
            <RecordFilter
              label='Origem'
              value={source}
              onChange={setSource}
              options={sources}
            />
            <RecordFilter
              label='Empresa'
              value={company}
              onChange={setCompany}
              options={companies}
            />
            <RecordFilter
              label='Vendedor'
              value={owner}
              onChange={setOwner}
              options={owners}
            />
          </>
        }
        options={
          <>
            <Button
              size='icon-sm'
              variant='outline'
              onClick={() => setApolloOpen(true)}
              aria-label='Importar da Apollo'
              data-tour='leads-apollo'
              title='Importar da Apollo'
            >
              <SteelIcon icon={Download01Icon} strokeWidth={2} />
            </Button>
            <CrmImportButton
              workspaceId={workspaceId}
              entity='leads'
              onImported={refetch}
            />
          </>
        }
      />
      {selected && !revertTarget ? (
        <LeadSheet
          key={selected.id}
          workspaceId={workspaceId}
          slug={slug}
          lead={selected}
          ownerName={
            selected.ownerId ? lookups.maps.users[selected.ownerId] : null
          }
          onChanged={refetch}
          onClose={() => select(null)}
        />
      ) : null}
      <Sheet
        open={!!stageLead}
        onOpenChange={(open) => {
          if (!open) {
            setStageLeadId(null)
            clearRevert()
          }
        }}
      >
        <SheetContent className='overflow-y-auto'>
          {stageLead ? (
            <>
              <LeadPanelShortcuts onClose={() => setStageLeadId(null)} />
              <LeadStagePanel
                workspaceId={workspaceId}
                slug={slug}
                lead={stageLead}
                onChanged={refetch}
                onClose={() => setStageLeadId(null)}
                revertEventId={
                  revertTarget?.leadId === stageLead.id
                    ? revertTarget.eventId
                    : null
                }
                onRevertHandled={clearRevert}
              />
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  )
}

function LeadSheet({
  workspaceId,
  slug,
  lead,
  ownerName,
  onChanged,
  onClose,
}: {
  workspaceId: string
  slug: string
  lead: CrmLeadDTO
  ownerName?: string | null
  onChanged: () => void
  onClose: () => void
}) {
  const { attempts, meetings, tasks } = useCrmLeadRecord(workspaceId, lead.id)
  const links = useCrmLeadLinks(workspaceId, lead.id)

  const activities = [
    ...(attempts.data ?? []).map((item) => ({
      id: item.id,
      at: item.occurredAt,
      icon:
        item.channel === 'WHATSAPP'
          ? WhatsappIcon
          : item.channel === 'EMAIL'
            ? Mail01Icon
            : TelephoneIcon,
      title: `${CHANNEL_LABELS[item.channel]} com ${item.contactedWith}`,
      detail: contactAttemptDetail(item),
    })),
    ...(meetings.data ?? []).map((item) => ({
      id: item.id,
      at: item.scheduledAt,
      icon: Calendar01Icon,
      title: `Reunião ${item.format === 'ONLINE' ? 'online' : 'presencial'}`,
      detail: item.identifiedNeed,
    })),
    ...(tasks.data ?? []).map((task) => ({
      id: `task-${task.id}`,
      at: task.dueDate ?? task.createdAt,
      icon: Calendar01Icon,
      title: task.title,
      detail: task.status === 'DONE' ? 'Tarefa concluída' : 'Tarefa pendente',
    })),
  ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())

  const score = links.data?.score.total ?? lead.score

  return (
    <CrmRecordSheet
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title='Detalhe do lead'
      fullHref={`/${slug}/crm/leads/${lead.id}`}
      name={lead.name}
      subtitle={lead.emails[0] ?? lead.phones[0]}
      actions={[
        {
          label: 'WhatsApp',
          icon: WhatsappIcon,
          tone: 'green',
          element: (
            <WhatsAppButton
              workspaceId={workspaceId}
              slug={slug}
              target={{ leadId: lead.id }}
              hasPhone={lead.phones.length > 0}
              variant='icon'
            />
          ),
        },
        {
          label: 'E-mail',
          icon: Mail01Icon,
          tone: 'blue',
          href: lead.emails[0] ? `mailto:${lead.emails[0]}` : undefined,
        },
        {
          label: 'Ligar',
          icon: TelephoneIcon,
          tone: 'green',
          element: (
            <CallButton
              workspaceId={workspaceId}
              slug={slug}
              target={{ leadId: lead.id }}
              hasPhone={lead.phones.length > 0}
              variant='icon'
            />
          ),
        },
      ]}
      facts={[
        {
          label: 'Vendedor responsável',
          value: ownerName,
          editor: (
            <LeadOwnerFact
              workspaceId={workspaceId}
              lead={lead}
              ownerName={ownerName}
              onChanged={onChanged}
            />
          ),
        },
        {
          label: 'Origem',
          value: lead.source,
          editor: (
            <LeadSourceFact
              workspaceId={workspaceId}
              lead={lead}
              onChanged={onChanged}
            />
          ),
        },
        {
          label: 'Campanha',
          value: lead.campaign,
          editor: (
            <LeadCampaignFact
              workspaceId={workspaceId}
              lead={lead}
              onChanged={onChanged}
            />
          ),
        },
        {
          label: 'Cidade/UF',
          value: [lead.city, lead.state].filter(Boolean).join(' / '),
          editor: (
            <LeadLocationFact
              workspaceId={workspaceId}
              lead={lead}
              onChanged={onChanged}
            />
          ),
        },
        { label: 'Empresa', value: links.data?.company?.name ?? lead.company },
      ]}
      progress={{
        label: `Temperatura: ${TEMPERATURE_LABELS[lead.temperature].toLowerCase()}`,
        value: Math.min(100, Math.max(0, Math.round(score))),
        valueLabel: `${score} pontos acumulados`,
        hint: SCORE_HINT,
        barClassName: TEMPERATURE_BAR[lead.temperature],
      }}
      extra={
        <LeadClassificationPanel
          key={`${lead.score}-${lead.temperature}`}
          workspaceId={workspaceId}
          lead={lead}
          onChanged={onChanged}
        />
      }
      activities={activities}
      notes={links.data?.notes.latest ?? []}
      deleteAction={{
        noun: { singular: 'lead', plural: 'leads' },
        run: async () => {
          const result = await deleteCrmResource(workspaceId, 'leads', lead.id)
          if (!result.ok) {
            notify.error(result.message, 'Erro ao excluir o lead')
            return false
          }
          notify.success('Lead excluído')
          onChanged()
          onClose()
          return true
        },
      }}
      noteTotal={links.data?.notes.total ?? 0}
      noteAction={
        <RecordNoteComposer
          workspaceId={workspaceId}
          target={{ leadId: lead.id }}
          queryKeys={[['crm-lead-links', workspaceId, lead.id]]}
        />
      }
      activityAction={
        <RecordTaskButton
          workspaceId={workspaceId}
          target={{ leadId: lead.id }}
          recordName={lead.name}
          queryKeys={[
            ['crm-lead-record', workspaceId, lead.id],
            ['crm-lead-record-tasks', workspaceId, lead.id],
          ]}
        />
      }
    />
  )
}
