'use client'

import {
  Calendar01Icon,
  Download01Icon,
  KanbanIcon,
  ListViewIcon,
  Mail01Icon,
  TelephoneIcon,
  WhatsappIcon,
} from '@hugeicons-pro/core-stroke-rounded'
import { useEffect, useMemo, useState } from 'react'
import { ApolloImportDialog } from '@/app/_components/crm/apollo/apollo-import-dialog'
import { LEAD_STAGES, STAGE_LABELS } from '@/app/_components/crm/crm-lead-stage'
import {
  CreateLeadDialog,
  CrmLeadsBoard,
  LeadPanelShortcuts,
  LeadStagePanel,
  NEXT_STEP_HINT,
} from '@/app/_components/crm/crm-leads-board'
import { CrmImportButton } from '@/app/_components/crm/import/crm-import-dialog'
import { useShortcut } from '@/app/_components/shortcuts/shortcuts-provider'
import { SteelIcon } from '@/components/icon/icon'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { useCrmLeadLinks } from '@/src/hooks/use-crm-lead-links'
import { useCrmLeadRecord } from '@/src/hooks/use-crm-lead-record'
import { useCrmResourceList } from '@/src/hooks/use-crm-resource-list'
import { useCrmWorkspaceLookups } from '@/src/hooks/use-crm-workspace-lookups'
import type { CrmLeadDTO, CrmLeadStageDTO } from '@/types/crm-lead'
import {
  AsideCallout,
  AsideGroup,
  AsideRow,
  CrmRecordAside,
} from './crm-record-aside'
import {
  CrmRecordDetail,
  CrmRecordSection,
  CrmRecordSplit,
} from './crm-record-detail'
import {
  formatBrl,
  formatRecordDateTime,
  isRecent,
  shortAgo,
  whatsappHref,
} from './crm-record-format'
import {
  type ChipTone,
  CrmRecordList,
  RecordChip,
  RecordFilter,
  type RecordListItem,
  RecordViewToggle,
  writeViewParam,
} from './crm-record-list'
import { useSelectedRecord } from './use-selected-record'

const STAGE_TONE: Record<CrmLeadStageDTO, ChipTone> = {
  RECEIVED: 'blue',
  IN_CONTACT: 'amber',
  QUALIFIED: 'emerald',
  OPPORTUNITY: 'violet',
  PROPOSAL: 'orange',
  CLOSED: 'rose',
}

const scoreTone = (score: number): ChipTone =>
  score >= 70 ? 'emerald' : score >= 40 ? 'amber' : 'slate'

const CHANNEL_LABELS = {
  PHONE: 'Telefone',
  WHATSAPP: 'WhatsApp',
  EMAIL: 'E-mail',
  MEETING: 'Reunião',
  OTHER: 'Outro',
} as const

const VIEWS = [
  { value: 'list', label: 'Lista', icon: ListViewIcon },
  { value: 'board', label: 'Kanban', icon: KanbanIcon },
]

function companyKey(lead: CrmLeadDTO): string {
  if (lead.companyId) return lead.companyId
  const name = lead.company?.trim().toLowerCase()
  return name ? `name:${name}` : ''
}

export function CrmLeadWorkspace({
  workspaceId,
  slug,
}: {
  workspaceId: string
  slug: string
}) {
  const [view, setView] = useState('list')
  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get('view')
    if (param === 'board') setView('board')
  }, [])

  const changeView = (next: string) => {
    setView(next)
    writeViewParam(next, 'list')
  }

  return (
    <div className='flex h-full min-h-0 flex-col'>
      <div className='flex shrink-0 items-center justify-end border-b px-4 py-2'>
        <RecordViewToggle views={VIEWS} value={view} onChange={changeView} />
      </div>
      <div className='min-h-0 flex-1'>
        {view === 'board' ? (
          <CrmLeadsBoard workspaceId={workspaceId} slug={slug} />
        ) : (
          <CrmLeadSplit workspaceId={workspaceId} slug={slug} />
        )}
      </div>
    </div>
  )
}

function CrmLeadSplit({
  workspaceId,
  slug,
}: {
  workspaceId: string
  slug: string
}) {
  const {
    items: leads,
    isLoading,
    error,
    refetch,
  } = useCrmResourceList<CrmLeadDTO>(workspaceId, 'leads')
  const [selectedId, select] = useSelectedRecord()
  const [search, setSearch] = useState('')
  const [stage, setStage] = useState('')
  const [source, setSource] = useState('')
  const [company, setCompany] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [apolloOpen, setApolloOpen] = useState(false)
  const [stageSheetOpen, setStageSheetOpen] = useState(false)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('new') === '1') setCreateOpen(true)
    if (params.get('apollo') === '1') setApolloOpen(true)
  }, [])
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

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase()
    return leads.filter((lead) => {
      if (stage && lead.stage !== stage) return false
      if (source && lead.source !== source) return false
      if (company && companyKey(lead) !== company) return false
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
  }, [leads, search, stage, source, company])

  const items: RecordListItem[] = useMemo(
    () =>
      visible.map((lead) => ({
        id: lead.id,
        name: lead.name,
        subtitle: lead.company ?? lead.emails[0],
        ago: shortAgo(lead.updatedAt),
        fresh: lead.stage === 'RECEIVED' && isRecent(lead.createdAt),
        chips: [
          { label: STAGE_LABELS[lead.stage], tone: STAGE_TONE[lead.stage] },
          ...(lead.source ? [{ label: lead.source }] : []),
          { label: `Score ${lead.score}`, tone: scoreTone(lead.score) },
        ],
      })),
    [visible],
  )

  const activeId = selectedId ?? visible[0]?.id ?? null
  const selected = leads.find((lead) => lead.id === activeId) ?? null

  return (
    <>
      <ApolloImportDialog
        open={apolloOpen}
        onOpenChange={setApolloOpen}
        workspaceId={workspaceId}
        slug={slug}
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
      <CrmRecordSplit
        hasSelection={!!selectedId && !!selected}
        list={
          <CrmRecordList
            title='Leads'
            total={visible.length}
            items={items}
            selectedId={activeId}
            onSelect={select}
            search={search}
            onSearch={setSearch}
            searchPlaceholder='Buscar leads…'
            isLoading={isLoading}
            emptyLabel={
              error
                ? `Não foi possível carregar os leads. ${error}`
                : leads.length === 0
                  ? 'Você ainda não tem leads. Crie um ou importe uma lista.'
                  : 'Nenhum lead encontrado.'
            }
            onNew={() => setCreateOpen(true)}
            newLabel='Novo lead'
            activeFilters={(stage ? 1 : 0) + (source ? 1 : 0)}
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
              </>
            }
            headerExtra={
              <>
                <Button
                  size='icon-sm'
                  variant='outline'
                  onClick={() => setApolloOpen(true)}
                  aria-label='Importar da Apollo'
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
        }
        detail={
          selected ? (
            <LeadDetail
              key={selected.id}
              workspaceId={workspaceId}
              slug={slug}
              lead={selected}
              onBack={() => select(null)}
              onOpenStage={() => setStageSheetOpen(true)}
            />
          ) : (
            <div className='flex h-full items-center justify-center p-8 text-center text-muted-foreground text-sm'>
              Selecione um lead para ver os detalhes.
            </div>
          )
        }
        aside={
          selected ? (
            <LeadAside workspaceId={workspaceId} slug={slug} lead={selected} />
          ) : null
        }
      />
      <Sheet open={stageSheetOpen} onOpenChange={setStageSheetOpen}>
        <SheetContent className='overflow-y-auto'>
          {selected && stageSheetOpen ? (
            <>
              <LeadPanelShortcuts onClose={() => setStageSheetOpen(false)} />
              <LeadStagePanel
                workspaceId={workspaceId}
                slug={slug}
                lead={selected}
                onChanged={refetch}
                onClose={() => setStageSheetOpen(false)}
              />
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  )
}

function LeadDetail({
  workspaceId,
  slug,
  lead,
  onBack,
  onOpenStage,
}: {
  workspaceId: string
  slug: string
  lead: CrmLeadDTO
  onBack: () => void
  onOpenStage: () => void
}) {
  const { attempts, meetings } = useCrmLeadRecord(workspaceId, lead.id)
  const links = useCrmLeadLinks(workspaceId, lead.id)

  const history = [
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
      detail:
        item.outcome === 'REACHED'
          ? 'Conseguiu falar'
          : 'Tentativa sem retorno',
    })),
    ...(meetings.data ?? []).map((item) => ({
      id: item.id,
      at: item.scheduledAt,
      icon: Calendar01Icon,
      title: `Reunião ${item.format === 'ONLINE' ? 'online' : 'presencial'}`,
      detail: item.identifiedNeed,
    })),
  ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())

  const notes = links.data?.notes.latest ?? []

  return (
    <CrmRecordDetail
      name={lead.name}
      subtitle={[lead.jobTitle, lead.company].filter(Boolean).join(' · ')}
      badge={
        <RecordChip
          label={STAGE_LABELS[lead.stage]}
          tone={STAGE_TONE[lead.stage]}
        />
      }
      actions={[
        {
          label: 'Ligar',
          icon: TelephoneIcon,
          tone: 'green',
          href: lead.phones[0] ? `tel:${lead.phones[0]}` : undefined,
        },
        {
          label: 'WhatsApp',
          icon: WhatsappIcon,
          tone: 'green',
          href: whatsappHref(lead.phones[0]),
        },
        {
          label: 'E-mail',
          icon: Mail01Icon,
          tone: 'blue',
          href: lead.emails[0] ? `mailto:${lead.emails[0]}` : undefined,
        },
      ]}
      primary={
        <Button size='sm' onClick={onOpenStage}>
          Gerenciar estágio
        </Button>
      }
      fullHref={`/${slug}/crm/leads/${lead.id}`}
      copyPath={`/${slug}/crm/leads?selected=${lead.id}`}
      onBack={onBack}
      aside={<LeadAside workspaceId={workspaceId} slug={slug} lead={lead} />}
    >
      <CrmRecordSection title='Atividades' count={history.length}>
        {history.length === 0 ? (
          <p className='text-muted-foreground text-sm'>
            Nenhum contato registrado ainda.
          </p>
        ) : (
          <ol className='space-y-4'>
            {history.map((item) => (
              <li key={item.id} className='flex gap-3'>
                <span className='mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground'>
                  <SteelIcon
                    icon={item.icon}
                    strokeWidth={2}
                    className='size-3.5'
                  />
                </span>
                <div className='min-w-0'>
                  <p className='font-medium text-sm'>{item.title}</p>
                  {item.detail ? (
                    <p className='text-muted-foreground text-xs'>
                      {item.detail}
                    </p>
                  ) : null}
                  <p className='text-muted-foreground text-xs'>
                    {formatRecordDateTime(item.at)}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </CrmRecordSection>
      <CrmRecordSection title='Notas' count={links.data?.notes.total ?? 0}>
        {notes.length === 0 ? (
          <p className='text-muted-foreground text-sm'>
            Nenhuma nota neste lead.
          </p>
        ) : (
          <ul className='divide-y rounded-lg border'>
            {notes.map((note) => (
              <li
                key={note.id}
                className='flex items-center justify-between gap-3 px-3 py-2 text-sm'
              >
                <span className='truncate'>{note.title ?? 'Sem título'}</span>
                <span className='shrink-0 text-muted-foreground text-xs'>
                  {shortAgo(note.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CrmRecordSection>
    </CrmRecordDetail>
  )
}

function LeadAside({
  workspaceId,
  slug,
  lead,
}: {
  workspaceId: string
  slug: string
  lead: CrmLeadDTO
}) {
  const links = useCrmLeadLinks(workspaceId, lead.id)
  const { lookups } = useCrmWorkspaceLookups(workspaceId, ['users'])
  const data = links.data
  const score = data?.score.total ?? lead.score
  const base = `/${slug}/crm`
  const scoreWidth = Math.min(100, Math.max(0, score))

  return (
    <CrmRecordAside
      title='Informações'
      badge={
        <RecordChip
          label={STAGE_LABELS[lead.stage]}
          tone={STAGE_TONE[lead.stage]}
        />
      }
    >
      <AsideGroup label='Score'>
        <div className='flex items-center justify-between text-sm'>
          <span className='font-semibold text-lg'>{score}</span>
          {data ? (
            <span className='text-muted-foreground text-xs'>
              {data.score.events} eventos
            </span>
          ) : null}
        </div>
        <div className='h-1.5 overflow-hidden rounded-full bg-muted'>
          <div
            className='h-full rounded-full bg-emerald-500'
            style={{ width: `${scoreWidth}%` }}
          />
        </div>
      </AsideGroup>

      <AsideGroup label='Campos'>
        <AsideRow label='Responsável'>
          {lead.ownerId ? lookups.maps.users[lead.ownerId] : null}
        </AsideRow>
        <AsideRow label='Origem'>{lead.source}</AsideRow>
        <AsideRow label='Canal'>{lead.channel}</AsideRow>
        <AsideRow label='Formulário'>{data?.origin.formName}</AsideRow>
        <AsideRow label='Anúncio'>{data?.origin.adHeadline}</AsideRow>
        <AsideRow label='Empresa'>
          {data?.company?.name ?? lead.company}
        </AsideRow>
        <AsideRow label='Cargo'>{lead.jobTitle}</AsideRow>
        <AsideRow label='Cidade'>{lead.city}</AsideRow>
        <AsideRow label='E-mails'>{lead.emails.join(', ')}</AsideRow>
        <AsideRow label='Telefones'>{lead.phones.join(', ')}</AsideRow>
      </AsideGroup>

      <AsideGroup label='Itens ligados'>
        <AsideRow label='Oportunidades'>
          {data
            ? `${data.opportunities.length}${
                data.opportunities.length > 0
                  ? ` · ${formatBrl(
                      data.opportunities.reduce(
                        (sum, item) => sum + (item.amount ?? 0),
                        0,
                      ),
                    )}`
                  : ''
              }`
            : '—'}
        </AsideRow>
        <AsideRow label='Propostas'>{data?.proposals.length ?? '—'}</AsideRow>
        <AsideRow label='Campanhas'>{data?.campaigns.length ?? '—'}</AsideRow>
        {data?.person ? (
          <AsideRow label='Contato'>
            <a
              href={`${base}/people/${data.person.id}`}
              className='text-primary hover:underline'
            >
              {data.person.name}
            </a>
          </AsideRow>
        ) : null}
      </AsideGroup>

      <AsideCallout title='Próxima ação'>
        {NEXT_STEP_HINT[lead.stage]}
      </AsideCallout>
    </CrmRecordAside>
  )
}
