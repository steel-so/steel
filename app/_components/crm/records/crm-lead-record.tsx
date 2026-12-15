'use client'

import {
  AddCircleIcon,
  Calendar01Icon,
  Mail01Icon,
  Megaphone01Icon,
  StarIcon,
  TargetDollarIcon,
  TelephoneIcon,
  WhatsappIcon,
} from '@hugeicons-pro/core-stroke-rounded'
import Link from 'next/link'
import { useState } from 'react'
import {
  CallButton,
  WhatsAppButton,
} from '@/app/_components/contact-actions/contact-buttons'
import { CrmDemoMeetingsSection } from '@/app/_components/crm/crm-demo-meetings-section'
import { CrmFollowUpsSection } from '@/app/_components/crm/crm-follow-ups-section'
import {
  STAGE_LABELS,
  STAGE_STYLES,
} from '@/app/_components/crm/crm-lead-stage'
import { LeadNewOpportunityDialog } from '@/app/_components/crm/lead-new-opportunity-dialog'
import { OpportunityReopenDialog } from '@/app/_components/crm/opportunity-reopen-dialog'
import { SCORE_HINT } from '@/app/_components/crm/records/crm-lead-temperature'
import { CrmMetricCard } from '@/app/_components/crm/section/crm-metric-card'
import {
  CrmRecordEmpty,
  CrmRecordFields,
  CrmRecordRow,
  CrmRecordShell,
} from '@/app/_components/crm/section/crm-record-shell'
import { CrmTimeline } from '@/app/_components/crm/timeline/crm-timeline'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { useCrmCustomerOfLead } from '@/src/hooks/use-crm-customer-records'
import { useCrmLeadLinks } from '@/src/hooks/use-crm-lead-links'
import { useCrmLeadRecord } from '@/src/hooks/use-crm-lead-record'
import { crmLeadLossLabel } from '@/src/lib/crm-lead-loss'
import { crmOpportunityLossReasonLabel } from '@/src/lib/crm-opportunity-loss-reason'
import { contactAttemptDetail } from '@/src/lib/whatsapp/lead-contact'
import {
  formatBrl,
  formatRecordDate,
  formatRecordDateTime,
} from './crm-record-format'
import { RecordNoteComposer, RecordTaskButton } from './crm-record-quick-add'

const CHANNEL_LABELS = {
  PHONE: 'Telefone',
  WHATSAPP: 'WhatsApp',
  EMAIL: 'E-mail',
  MEETING: 'Reunião',
  OTHER: 'Outro',
} as const

const PROPOSAL_STATUS = {
  DRAFT: 'Rascunho',
  SENT: 'Enviada',
  VIEWED: 'Visualizada',
  ACCEPTED: 'Aceita',
  REJECTED: 'Recusada',
  EXPIRED: 'Expirada',
} as const

export function CrmLeadRecord({
  workspaceId,
  slug,
  leadId,
}: {
  workspaceId: string
  slug: string
  leadId: string
}) {
  const { record, attempts, meetings } = useCrmLeadRecord(workspaceId, leadId)
  const links = useCrmLeadLinks(workspaceId, leadId)
  const customerOfLead = useCrmCustomerOfLead(workspaceId, leadId).data
  const base = `/${slug}/crm`
  const [newOpportunityOpen, setNewOpportunityOpen] = useState(false)
  const [reopening, setReopening] = useState<{
    id: string
    name: string
  } | null>(null)

  if (record.isLoading) {
    return (
      <div className='space-y-4 p-8'>
        <Skeleton className='h-10 w-72' />
        <Skeleton className='h-40 w-full' />
      </div>
    )
  }
  const lead = record.data
  if (!lead) {
    return (
      <div className='p-8'>
        <CrmRecordEmpty>
          {record.error instanceof Error
            ? record.error.message
            : 'Lead não encontrado.'}
        </CrmRecordEmpty>
      </div>
    )
  }

  const data = links.data
  const opportunities = data?.opportunities ?? []
  const proposals = data?.proposals ?? []
  const campaigns = data?.campaigns ?? []
  const noteTotal = data?.notes.total ?? 0
  const attemptList = attempts.data ?? []
  const meetingList = meetings.data ?? []

  const history = [
    ...attemptList.map((item) => ({
      id: item.id,
      at: item.occurredAt,
      title: `${CHANNEL_LABELS[item.channel]} com ${item.contactedWith}`,
      detail: contactAttemptDetail(item),
    })),
    ...meetingList.map((item) => ({
      id: item.id,
      at: item.scheduledAt,
      title: `Reunião ${item.format === 'ONLINE' ? 'online' : 'presencial'}`,
      detail: item.identifiedNeed,
    })),
  ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())

  return (
    <>
      <CrmRecordShell
        backHref={`${base}/leads`}
        backLabel='Leads'
        name={lead.name}
        subtitle={[lead.jobTitle, lead.company].filter(Boolean).join(' · ')}
        badge={
          <div className='flex flex-wrap items-center justify-center gap-1.5'>
            <span
              className={cn(
                'rounded-full px-2.5 py-0.5 font-medium text-xs',
                STAGE_STYLES[lead.stage],
              )}
            >
              {STAGE_LABELS[lead.stage]}
            </span>
            {customerOfLead ? (
              <Link
                href={`${base}/customers/${customerOfLead.id}`}
                className='rounded-full bg-emerald-500/10 px-2.5 py-0.5 font-medium text-emerald-700 text-xs hover:bg-emerald-500/20 dark:text-emerald-400'
              >
                Cliente
              </Link>
            ) : null}
          </div>
        }
        lastActivity={formatRecordDateTime(history[0]?.at ?? lead.updatedAt)}
        actions={[
          {
            label: 'Nova oportunidade',
            icon: AddCircleIcon,
            tone: 'blue',
            onClick: () => setNewOpportunityOpen(true),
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
        ]}
        meta={`Captado em ${formatRecordDate(lead.capturedAt)}`}
        info={
          <CrmRecordFields
            fields={[
              { label: 'Empresa', value: data?.company?.name ?? lead.company },
              { label: 'Cargo', value: lead.jobTitle },
              { label: 'E-mails', value: lead.emails.join(', ') },
              { label: 'Telefones', value: lead.phones.join(', ') },
              { label: 'Segmento', value: lead.segment },
              {
                label: 'Cidade/UF',
                value: [lead.city, lead.state].filter(Boolean).join(' / '),
              },
              { label: 'Site', value: lead.website },
              { label: 'LinkedIn', value: lead.linkedin },
              { label: 'Origem', value: lead.source },
              { label: 'Canal', value: lead.channel },
              { label: 'Campanha', value: lead.campaign },
              { label: 'Formulário', value: data?.origin.formName },
              { label: 'Anúncio', value: data?.origin.adHeadline },
              ...(lead.closeResult === 'LOST'
                ? [
                    {
                      label: 'Motivo da perda',
                      value: crmLeadLossLabel(lead),
                    },
                    { label: 'Detalhes da perda', value: lead.lossDetail },
                    {
                      label: 'Retomada prevista',
                      value: lead.lossResumeAt
                        ? formatRecordDate(lead.lossResumeAt)
                        : null,
                    },
                  ]
                : []),
            ]}
          />
        }
        activity={
          history.length === 0 ? (
            <p className='text-muted-foreground text-sm'>
              Nenhum contato registrado.
            </p>
          ) : (
            <ol className='space-y-4'>
              {history.map((item) => (
                <li key={item.id} className='space-y-0.5'>
                  <p className='font-medium text-sm'>{item.title}</p>
                  <p className='text-muted-foreground text-xs'>{item.detail}</p>
                  <p className='text-muted-foreground text-xs'>
                    {formatRecordDateTime(item.at)}
                  </p>
                </li>
              ))}
            </ol>
          )
        }
        tabs={[
          {
            id: 'overview',
            label: 'Visão geral',
            content: (
              <>
                <div className='grid grid-cols-2 gap-3 lg:grid-cols-4'>
                  <CrmMetricCard
                    icon={StarIcon}
                    label='Pontos acumulados'
                    info={SCORE_HINT}
                    value={data?.score.total ?? lead.score}
                    hint={data ? `${data.score.events} eventos` : undefined}
                  />
                  <CrmMetricCard
                    icon={TargetDollarIcon}
                    label='Oportunidades'
                    value={opportunities.length}
                  />
                  <CrmMetricCard
                    icon={Megaphone01Icon}
                    label='Campanhas'
                    value={campaigns.length}
                  />
                  <CrmMetricCard
                    icon={Calendar01Icon}
                    label='Reuniões'
                    value={meetingList.length}
                    hint={`${attemptList.length} tentativas de contato`}
                  />
                </div>
                {opportunities.length > 0 ? (
                  <div className='space-y-2'>
                    <h3 className='font-heading font-semibold text-sm'>
                      Oportunidades
                    </h3>
                    {opportunities.slice(0, 3).map((item) => (
                      <CrmRecordRow
                        key={item.id}
                        title={item.name}
                        description={`${item.pipelineName} · ${item.stageName}`}
                        trailing={formatBrl(item.amount)}
                        href={`${base}/opportunities?record=${item.id}`}
                      />
                    ))}
                  </div>
                ) : null}
              </>
            ),
          },
          {
            id: 'opportunities',
            label: 'Oportunidades',
            count: opportunities.length,
            content: (
              <div className='space-y-2'>
                <div className='flex justify-end'>
                  <Button
                    size='sm'
                    variant='outline'
                    onClick={() => setNewOpportunityOpen(true)}
                  >
                    Nova oportunidade
                  </Button>
                </div>
                {opportunities.length === 0 ? (
                  <CrmRecordEmpty>
                    Nenhuma oportunidade vinculada.
                  </CrmRecordEmpty>
                ) : (
                  opportunities.map((item) => (
                    <CrmRecordRow
                      key={item.id}
                      title={item.name}
                      description={[
                        item.productName,
                        `${item.pipelineName} · ${item.stageName}`,
                        `fecha em ${item.closeDate ? formatRecordDate(item.closeDate) : 'sem data'}`,
                        item.stageCategory === 'LOST' && item.lossReason
                          ? crmOpportunityLossReasonLabel(item.lossReason)
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                      trailing={`${formatBrl(item.amount)} · pond. ${formatBrl(item.weightedAmount)}`}
                      href={`${base}/opportunities?record=${item.id}`}
                      action={
                        item.stageCategory === 'LOST' ? (
                          <Button
                            size='sm'
                            variant='outline'
                            aria-label={`Reabrir ${item.name}`}
                            onClick={() =>
                              setReopening({ id: item.id, name: item.name })
                            }
                          >
                            Reabrir
                          </Button>
                        ) : null
                      }
                    />
                  ))
                )}
              </div>
            ),
          },
          {
            id: 'demos',
            label: 'Demonstrações',
            content: (
              <CrmDemoMeetingsSection
                workspaceId={workspaceId}
                leadId={leadId}
                schedulingOpportunityId={opportunities[0]?.id}
              />
            ),
          },
          {
            id: 'follow-ups',
            label: 'Follow-ups',
            content: (
              <CrmFollowUpsSection workspaceId={workspaceId} leadId={leadId} />
            ),
          },
          {
            id: 'proposals',
            label: 'Propostas',
            count: proposals.length,
            content:
              proposals.length === 0 ? (
                <CrmRecordEmpty>Nenhuma proposta enviada.</CrmRecordEmpty>
              ) : (
                <div className='space-y-2'>
                  {proposals.map((item) => (
                    <CrmRecordRow
                      key={item.id}
                      title={item.name}
                      trailing={PROPOSAL_STATUS[item.status]}
                      href={`${base}/documents`}
                    />
                  ))}
                </div>
              ),
          },
          {
            id: 'campaigns',
            label: 'Campanhas',
            count: campaigns.length,
            content:
              campaigns.length === 0 ? (
                <CrmRecordEmpty>
                  Este lead ainda não recebeu campanhas.
                </CrmRecordEmpty>
              ) : (
                <div className='space-y-2'>
                  {campaigns.map((item) => (
                    <CrmRecordRow
                      key={item.id}
                      title={item.name}
                      description={`E-mail: ${item.emailStatus} · WhatsApp: ${item.whatsappStatus}`}
                      trailing={item.converted ? 'Converteu' : undefined}
                    />
                  ))}
                </div>
              ),
          },
          {
            id: 'notes',
            label: 'Notas',
            count: noteTotal,
            content: (
              <div className='space-y-3'>
                <div className='flex flex-col items-start gap-2'>
                  <RecordNoteComposer
                    workspaceId={workspaceId}
                    target={{ leadId }}
                    queryKeys={[['crm-lead-links', workspaceId, leadId]]}
                  />
                  <RecordTaskButton
                    workspaceId={workspaceId}
                    target={{ leadId }}
                    recordName={lead.name}
                    queryKeys={[
                      ['crm-lead-record', workspaceId, leadId],
                      ['crm-lead-record-tasks', workspaceId, leadId],
                    ]}
                  />
                </div>
                {(data?.notes.latest.length ?? 0) === 0 ? (
                  <CrmRecordEmpty>Nenhuma nota neste lead.</CrmRecordEmpty>
                ) : (
                  <div className='space-y-2'>
                    {data?.notes.latest.map((note) => (
                      <CrmRecordRow
                        key={note.id}
                        title={note.title ?? note.preview ?? 'Sem título'}
                        trailing={formatRecordDate(note.createdAt)}
                      />
                    ))}
                  </div>
                )}
              </div>
            ),
          },
          {
            id: 'history',
            label: 'Histórico',
            content: (
              <CrmTimeline
                workspaceId={workspaceId}
                workspaceSlug={slug}
                entity={{ type: 'LEAD', id: leadId }}
              />
            ),
          },
        ]}
      />
      <LeadNewOpportunityDialog
        key={`new-${newOpportunityOpen}`}
        workspaceId={workspaceId}
        leadId={leadId}
        defaultName={lead.name}
        open={newOpportunityOpen}
        onOpenChange={setNewOpportunityOpen}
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
        />
      ) : null}
    </>
  )
}
