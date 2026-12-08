'use client'

import { WhatsappIcon } from '@hugeicons-pro/core-stroke-rounded'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { LeadCadencePanel } from '@/app/_components/crm/cadences/lead-cadence-panel'
import {
  STAGE_LABELS,
  STAGE_STYLES,
} from '@/app/_components/crm/crm-lead-stage'
import { LeadStageMovePanel } from '@/app/_components/crm/crm-lead-stage-panel'
import { LeadLinksSection } from '@/app/_components/crm/lead-links-section'
import {
  EMPTY_LEAD_LOSS_DRAFT,
  LeadLossFields,
  leadLossPayload,
} from '@/app/_components/crm/lead-loss-fields'
import { CrmTimeline } from '@/app/_components/crm/timeline/crm-timeline'
import { RecordDocumentsSection } from '@/app/_components/documents/record-documents-section'
import { SdLinkedTicketsSection } from '@/app/_components/servicedesk/ticket-source/sd-linked-tickets'
import { useShortcut } from '@/app/_components/shortcuts/shortcuts-provider'
import { SteelAgentAssignSelect } from '@/app/_components/steel-agents/steel-agent-assign-select'
import { AskSteelAiButton } from '@/app/_components/steel-ai-ask/ask-steel-ai-button'
import { useCan } from '@/app/_components/workspace/workspace-permissions'
import { SteelIcon } from '@/components/icon/icon'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PhoneInput } from '@/components/ui/phone-input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Textarea } from '@/components/ui/textarea'
import { notify } from '@/lib/notify'
import { cn } from '@/lib/utils'
import { apiFetch, isApiErrorCode } from '@/src/hooks/_fetch'
import {
  useCloseCrmLeadLost,
  useCloseCrmLeadWon,
  useCompleteCrmLeadMeeting,
  useCreateCrmLeadProposal,
  useCrmLeadReopenings,
  useRegisterCrmLeadContactAttempt,
  useRegisterCrmLeadMeeting,
  useRegisterCrmLeadProposalPresentation,
  useReopenCrmLead,
  useSetCrmLeadInterestProducts,
  useUpsertCrmLeadQualification,
} from '@/src/hooks/use-crm-lead-pipeline'
import {
  createCrmResource,
  useCrmResourceList,
  useResourceList,
} from '@/src/hooks/use-crm-resource-list'
import { useCrmSettings } from '@/src/hooks/use-crm-settings'
import { useOpenLeadWhatsapp } from '@/src/hooks/use-lead-whatsapp'
import { useSteelAiCapabilities } from '@/src/hooks/use-steel-ai'
import {
  CnpjNotFoundError,
  formatCnpj,
  isCompleteCnpj,
  isValidCnpj,
  normalizeCnpj,
} from '@/src/lib/crm-cnpj'
import { lookupCnpj } from '@/src/lib/crm-cnpj-lookup'
import { isClosedLeadStage } from '@/src/lib/crm-funnel'
import { crmLeadLossLabel } from '@/src/lib/crm-lead-loss'
import { LEAD_ORIGINS } from '@/src/lib/crm-lead-origin'
import { toDisplayPhone } from '@/src/lib/phone-br'
import type { CrmDocumentSummaryDTO } from '@/types/crm-document-summary'
import type {
  CrmLeadContactAttemptDTO,
  CrmLeadDTO,
  CrmLeadInterestLevelDTO,
  CrmLeadMeetingDTO,
  CrmLeadProposalPresentationDTO,
  CrmLeadStageDTO,
} from '@/types/crm-lead'
import type { CrmProductDTO } from '@/types/crm-product'

export const NEXT_STEP_HINT: Record<CrmLeadStageDTO, string> = {
  RECEIVED:
    'Para avançar: qualifique o lead (decisor e previsão) ou registre o primeiro contato.',
  QUALIFIED:
    'Para avançar: inicie o atendimento registrando um contato, ou agende a demonstração (registre a reunião).',
  IN_SERVICE: 'Para avançar: agende a demonstração (registre a reunião).',
  DEMO_SCHEDULED:
    'Para avançar: realize a demonstração e marque a reunião como realizada.',
  DEMO_DONE: 'Para avançar: crie e envie a proposta comercial.',
  PROPOSAL_SENT:
    'Para avançar: registre a apresentação da proposta e negocie com o cliente.',
  NEGOTIATION:
    'Para avançar: aguarde a aprovação, ou feche como ganho ou perdido.',
  AWAITING_APPROVAL:
    'Para avançar: feche como ganho assim que o cliente aprovar, ou como perdido.',
  WON: 'Venda realizada.',
  LOST: 'Venda perdida.',
}

const INTEREST_LEVELS: { value: CrmLeadInterestLevelDTO; label: string }[] = [
  { value: 'VERY_LOW', label: 'Muito baixo' },
  { value: 'LOW', label: 'Baixo' },
  { value: 'MEDIUM', label: 'Médio' },
  { value: 'HIGH', label: 'Alto' },
  { value: 'VERY_HIGH', label: 'Muito alto' },
]

const THERMOMETER_COLORS = [
  'bg-blue-400',
  'bg-emerald-400',
  'bg-amber-400',
  'bg-orange-400',
  'bg-rose-400',
]

function InterestThermometer({
  value,
  onChange,
}: {
  value: CrmLeadInterestLevelDTO | null
  onChange?: (value: CrmLeadInterestLevelDTO) => void
}) {
  const activeIndex = value
    ? INTEREST_LEVELS.findIndex((l) => l.value === value)
    : -1

  return (
    <div className='flex flex-col gap-1.5'>
      <div className='flex items-center gap-1'>
        {INTEREST_LEVELS.map((level, i) => (
          <button
            key={level.value}
            type='button'
            disabled={!onChange}
            onClick={() => onChange?.(level.value)}
            title={level.label}
            className={cn(
              'h-2 flex-1 rounded-full transition-colors',
              i <= activeIndex ? THERMOMETER_COLORS[i] : 'bg-muted',
              onChange && 'cursor-pointer',
            )}
          />
        ))}
      </div>
      <div className='flex items-center justify-between text-[10px] text-muted-foreground'>
        {INTEREST_LEVELS.map((level) => (
          <span
            key={level.value}
            className={cn(
              level.value === value && 'font-medium text-foreground',
            )}
          >
            {level.label}
          </span>
        ))}
      </div>
    </div>
  )
}

/** `U` inside the lead sheet closes it (the sheet traps other keys). */
function LeadContacts({
  workspaceId,
  slug,
  lead,
}: {
  workspaceId: string
  slug: string
  lead: CrmLeadDTO
}) {
  const router = useRouter()
  const capabilities = useSteelAiCapabilities(workspaceId)
  const whatsappEnabled = (capabilities.data?.modules ?? []).includes(
    'COMMUNICATION',
  )
  const openWhatsapp = useOpenLeadWhatsapp(workspaceId, lead.id)

  function open(phone: string) {
    openWhatsapp.mutate(phone, {
      onSuccess: (result) =>
        router.push(`/${slug}/zap?conversa=${result.conversationId}`),
      onError: (error) => {
        if (isApiErrorCode(error, 'WHATSAPP_CONNECTION_NOT_FOUND')) {
          toast.error(
            'Nenhum número de WhatsApp conectado. Conecte um número para conversar com os leads.',
            {
              action: {
                label: 'Conectar número',
                onClick: () => router.push(`/${slug}/settings/whatsapp`),
              },
            },
          )
          return
        }
        notify.error(error, 'Não foi possível abrir a conversa no WhatsApp.')
      },
    })
  }

  return (
    <dl className='grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm'>
      <dt className='text-muted-foreground'>E-mail</dt>
      <dd className='min-w-0 break-words'>
        {lead.emails.length === 0
          ? '—'
          : lead.emails.map((email) => (
              <a
                key={email}
                href={`mailto:${email}`}
                className='block hover:underline'
              >
                {email}
              </a>
            ))}
      </dd>
      <dt className='text-muted-foreground'>Telefone</dt>
      <dd className='min-w-0'>
        {lead.phones.length === 0
          ? '—'
          : lead.phones.map((phone) =>
              whatsappEnabled ? (
                <button
                  key={phone}
                  type='button'
                  title='Abrir conversa no WhatsApp com este número'
                  aria-label={`Abrir conversa no WhatsApp com ${toDisplayPhone(phone)}`}
                  disabled={openWhatsapp.isPending}
                  onClick={() => open(phone)}
                  className='flex items-center gap-1.5 text-left hover:underline disabled:opacity-60'
                >
                  <SteelIcon
                    icon={WhatsappIcon}
                    strokeWidth={2}
                    className='size-3.5 shrink-0 text-emerald-600'
                  />
                  {toDisplayPhone(phone)}
                </button>
              ) : (
                <a
                  key={phone}
                  href={`tel:${phone}`}
                  className='block hover:underline'
                >
                  {toDisplayPhone(phone)}
                </a>
              ),
            )}
      </dd>
    </dl>
  )
}

/** "Atribuir ao agente": hand the lead to a Steel Agent (hidden if none). */
function LeadAgentRow({
  workspaceId,
  leadId,
}: {
  workspaceId: string
  leadId: string
}) {
  return (
    <div className='flex items-center gap-3 text-sm'>
      <span className='text-muted-foreground'>Agente de IA</span>
      <SteelAgentAssignSelect
        workspaceId={workspaceId}
        entityType='CRM_LEAD'
        entityRef={leadId}
        className='h-8 w-56'
      />
    </div>
  )
}

export function LeadPanelShortcuts({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLSpanElement | null>(null)
  useShortcut('crm.record.back', onClose, { ref })
  return <span ref={ref} hidden />
}

export function LeadStagePanel({
  workspaceId,
  slug,
  lead,
  onChanged,
  onClose,
}: {
  workspaceId: string
  slug: string
  lead: CrmLeadDTO
  onChanged: () => void
  onClose: () => void
}) {
  return (
    <>
      <SheetHeader>
        <div className='flex items-center gap-2'>
          <SheetTitle>{lead.name}</SheetTitle>
          <span
            className={cn(
              'rounded-full px-2 py-0.5 font-medium text-xs',
              STAGE_STYLES[lead.stage],
            )}
          >
            {STAGE_LABELS[lead.stage]}
          </span>
          <AskSteelAiButton
            workspaceId={workspaceId}
            reference={{ kind: 'lead', label: lead.name }}
          />
        </div>
        <p className='text-muted-foreground text-sm'>
          {NEXT_STEP_HINT[lead.stage]}
        </p>
        <Link
          href={`/${slug}/crm/leads/${lead.id}`}
          className='font-medium text-primary text-sm hover:underline'
        >
          Abrir ficha completa
        </Link>
      </SheetHeader>

      <div className='flex flex-col gap-6 px-4'>
        <LeadContacts workspaceId={workspaceId} slug={slug} lead={lead} />

        <LeadLinksSection
          workspaceId={workspaceId}
          slug={slug}
          leadId={lead.id}
          companyText={lead.company}
        />

        <SdLinkedTicketsSection
          workspaceId={workspaceId}
          source='lead'
          sourceId={lead.id}
        />

        <LeadAgentRow workspaceId={workspaceId} leadId={lead.id} />

        <LeadCadencePanel
          workspaceId={workspaceId}
          leadId={lead.id}
          canEnroll={!isClosedLeadStage(lead.stage)}
        />

        {lead.stage === 'RECEIVED' ||
        lead.stage === 'QUALIFIED' ||
        lead.stage === 'IN_SERVICE' ? (
          <ContactAttemptForm
            workspaceId={workspaceId}
            lead={lead}
            onChanged={onChanged}
          />
        ) : null}

        {lead.stage === 'RECEIVED' ||
        lead.stage === 'QUALIFIED' ||
        lead.stage === 'IN_SERVICE' ? (
          <QualificationForm
            workspaceId={workspaceId}
            lead={lead}
            onChanged={onChanged}
          />
        ) : null}

        {lead.stage === 'QUALIFIED' ||
        lead.stage === 'IN_SERVICE' ||
        lead.stage === 'DEMO_SCHEDULED' ||
        lead.stage === 'DEMO_DONE' ? (
          <OpportunityForms
            workspaceId={workspaceId}
            lead={lead}
            onChanged={onChanged}
          />
        ) : null}

        {lead.stage === 'PROPOSAL_SENT' ||
        lead.stage === 'NEGOTIATION' ||
        lead.stage === 'AWAITING_APPROVAL' ? (
          <ProposalStageForms
            workspaceId={workspaceId}
            lead={lead}
            onChanged={onChanged}
          />
        ) : null}

        {isClosedLeadStage(lead.stage) ? (
          <ClosedSummary
            workspaceId={workspaceId}
            lead={lead}
            onChanged={onChanged}
          />
        ) : null}

        <RecordDocumentsSection
          workspaceId={workspaceId}
          slug={slug}
          link={{ leadId: lead.id }}
          listBy='leadId'
          defaultKind='PROPOSAL'
          defaultTitle={`Proposta — ${lead.name}`}
        />

        <LeadStageMovePanel
          workspaceId={workspaceId}
          lead={lead}
          onChanged={onChanged}
        />

        <ReopeningHistory workspaceId={workspaceId} leadId={lead.id} />

        <CrmTimeline
          workspaceId={workspaceId}
          workspaceSlug={slug}
          entity={{ type: 'LEAD', id: lead.id }}
        />
      </div>

      {!isClosedLeadStage(lead.stage) ? (
        <SheetFooter>
          <CloseLostAction
            workspaceId={workspaceId}
            lead={lead}
            onChanged={() => {
              onChanged()
              onClose()
            }}
          />
        </SheetFooter>
      ) : null}
    </>
  )
}

const CONTACT_CHANNELS = [
  { value: 'PHONE', label: 'Telefone' },
  { value: 'WHATSAPP', label: 'WhatsApp' },
  { value: 'EMAIL', label: 'E-mail' },
  { value: 'MEETING', label: 'Reunião' },
  { value: 'OTHER', label: 'Outro' },
] as const

const CONTACT_OUTCOMES = [
  { value: 'ATTEMPTED', label: 'Tentativa (sem resposta)' },
  { value: 'REACHED', label: 'Contato efetivo (conversou)' },
] as const

const MEETING_FORMATS = [
  { value: 'IN_PERSON', label: 'Presencial' },
  { value: 'ONLINE', label: 'Online' },
] as const

const PRESENTATION_FORMATS = [
  ...MEETING_FORMATS,
  { value: 'EMAIL', label: 'E-mail' },
  { value: 'OTHER', label: 'Outro' },
] as const

const BILLING_TYPES = [
  { value: 'ONE_TIME', label: 'Pagamento único' },
  { value: 'MONTHLY', label: 'Mensal' },
  { value: 'YEARLY', label: 'Anual' },
] as const

/** The Select shows the raw value unless it is given the item's label. */
const labelOf = (
  options: readonly { value: string; label: string }[],
  value: string,
) => options.find((option) => option.value === value)?.label ?? value

function ContactAttemptForm({
  workspaceId,
  lead,
  onChanged,
}: {
  workspaceId: string
  lead: CrmLeadDTO
  onChanged: () => void
}) {
  const [contactedWith, setContactedWith] = useState('')
  const [channel, setChannel] =
    useState<(typeof CONTACT_CHANNELS)[number]['value']>('WHATSAPP')
  const [outcome, setOutcome] = useState<'ATTEMPTED' | 'REACHED'>('ATTEMPTED')
  const [note, setNote] = useState('')
  const [history, setHistory] = useState<CrmLeadContactAttemptDTO[]>([])
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [historyReload, setHistoryReload] = useState(0)
  const registerAttempt = useRegisterCrmLeadContactAttempt(workspaceId)

  useEffect(() => {
    setHistoryError(null)
    apiFetch<CrmLeadContactAttemptDTO[]>(
      `/api/workspaces/${workspaceId}/crm/leads/${lead.id}/contact-attempts`,
    )
      .then(setHistory)
      .catch((error) => {
        setHistory([])
        setHistoryError(
          error instanceof Error && error.message
            ? error.message
            : 'Não foi possível carregar o histórico de contatos.',
        )
      })
  }, [workspaceId, lead.id, historyReload])

  async function handleSubmit() {
    if (!contactedWith.trim()) {
      notify.error('Informe com quem falou ou tentou falar')
      return
    }
    try {
      await registerAttempt.mutateAsync({
        leadId: lead.id,
        contactedWith: contactedWith.trim(),
        channel,
        outcome,
        note: note.trim() || undefined,
      })
      notify.success('Contato registrado')
      setContactedWith('')
      setNote('')
      onChanged()
    } catch (err) {
      notify.error(err)
    }
  }

  return (
    <div className='flex flex-col gap-3'>
      <p className='font-medium text-sm'>Registrar contato</p>
      <div className='grid gap-1.5'>
        <Label className='text-muted-foreground text-xs'>
          Com quem falou/tentou falar *
        </Label>
        <Input
          value={contactedWith}
          onChange={(e) => setContactedWith(e.target.value)}
        />
      </div>
      <div className='grid grid-cols-2 gap-3'>
        <div className='grid gap-1.5'>
          <Label className='text-muted-foreground text-xs'>
            Forma de contato
          </Label>
          <Select
            value={channel}
            onValueChange={(v) => setChannel(v as typeof channel)}
          >
            <SelectTrigger className='w-full'>
              <SelectValue>{labelOf(CONTACT_CHANNELS, channel)}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {CONTACT_CHANNELS.map((c) => (
                <SelectItem key={c.value} value={c.value}>
                  {c.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className='grid gap-1.5'>
          <Label className='text-muted-foreground text-xs'>Resultado</Label>
          <Select
            value={outcome}
            onValueChange={(v) => setOutcome(v as typeof outcome)}
          >
            <SelectTrigger className='w-full'>
              <SelectValue>{labelOf(CONTACT_OUTCOMES, outcome)}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {CONTACT_OUTCOMES.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className='grid gap-1.5'>
        <Label className='text-muted-foreground text-xs'>Observação</Label>
        <Textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={3}
        />
      </div>
      <Button
        size='sm'
        onClick={handleSubmit}
        disabled={registerAttempt.isPending}
      >
        {registerAttempt.isPending ? 'Registrando…' : 'Registrar contato'}
      </Button>

      {historyError ? (
        <div
          role='alert'
          className='flex flex-col gap-1.5 rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs'
        >
          <span className='text-destructive'>{historyError}</span>
          <Button
            size='xs'
            variant='outline'
            className='self-start'
            onClick={() => setHistoryReload((n) => n + 1)}
          >
            Tentar de novo
          </Button>
        </div>
      ) : null}

      {history.length > 0 ? (
        <div className='flex flex-col gap-1.5 border-t pt-3'>
          <p className='text-muted-foreground text-xs'>Histórico</p>
          {history.map((h) => (
            <div key={h.id} className='text-xs'>
              <span className='font-medium'>{h.contactedWith}</span> ·{' '}
              {h.channel} ·{' '}
              {h.outcome === 'REACHED' ? 'contato efetivo' : 'tentativa'} ·{' '}
              {new Date(h.occurredAt).toLocaleString('pt-BR')}
            </div>
          ))}
        </div>
      ) : null}

      {lead.stage === 'IN_SERVICE' ? (
        <InterestProductsPicker workspaceId={workspaceId} lead={lead} />
      ) : null}
    </div>
  )
}

function InterestProductsPicker({
  workspaceId,
  lead,
}: {
  workspaceId: string
  lead: CrmLeadDTO
}) {
  const { items: products } = useCrmResourceList<CrmProductDTO>(
    workspaceId,
    'products',
  )
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const setInterestProducts = useSetCrmLeadInterestProducts(workspaceId)

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function handleSave() {
    try {
      await setInterestProducts.mutateAsync({
        leadId: lead.id,
        productIds: Array.from(selected),
      })
      notify.success('Produtos de interesse salvos')
    } catch (err) {
      notify.error(err)
    }
  }

  if (products.length === 0) return null

  return (
    <div className='flex flex-col gap-2 border-t pt-3'>
      <p className='font-medium text-sm'>Serviço(s)/produto(s) de interesse</p>
      <div className='flex flex-wrap gap-1.5'>
        {products.map((p) => (
          <button
            key={p.id}
            type='button'
            onClick={() => toggle(p.id)}
            className={cn(
              'rounded-full border px-2.5 py-1 text-xs',
              selected.has(p.id)
                ? 'border-primary bg-primary/10 text-primary'
                : 'text-muted-foreground',
            )}
          >
            {p.name}
          </button>
        ))}
      </div>
      <Button
        size='sm'
        variant='secondary'
        className='w-fit'
        onClick={handleSave}
        disabled={setInterestProducts.isPending || selected.size === 0}
      >
        Salvar interesse
      </Button>
    </div>
  )
}

function QualificationForm({
  workspaceId,
  lead,
  onChanged,
}: {
  workspaceId: string
  lead: CrmLeadDTO
  onChanged: () => void
}) {
  const [expectedCloseAt, setExpectedCloseAt] = useState('')
  const [decisionMakerName, setDecisionMakerName] = useState('')
  const [decisionMakerRole, setDecisionMakerRole] = useState('')
  const upsertQualification = useUpsertCrmLeadQualification(workspaceId)

  async function handleSubmit() {
    if (!decisionMakerName.trim() || !decisionMakerRole.trim()) {
      notify.error('Informe o nome e o cargo do decisor')
      return
    }
    try {
      await upsertQualification.mutateAsync({
        leadId: lead.id,
        expectedCloseAt: expectedCloseAt || undefined,
        decisionMakerName: decisionMakerName.trim(),
        decisionMakerRole: decisionMakerRole.trim(),
      })
      notify.success('Lead qualificado')
      onChanged()
    } catch (err) {
      notify.error(err)
    }
  }

  return (
    <div className='flex flex-col gap-3'>
      <p className='font-medium text-sm'>Qualificar lead</p>
      <div className='grid gap-1.5'>
        <Label className='text-muted-foreground text-xs'>
          Previsão de fechamento
        </Label>
        <Input
          type='date'
          value={expectedCloseAt}
          onChange={(e) => setExpectedCloseAt(e.target.value)}
        />
      </div>
      <div className='grid gap-1.5'>
        <Label className='text-muted-foreground text-xs'>
          Nome do decisor *
        </Label>
        <Input
          value={decisionMakerName}
          onChange={(e) => setDecisionMakerName(e.target.value)}
        />
      </div>
      <div className='grid gap-1.5'>
        <Label className='text-muted-foreground text-xs'>
          Cargo do decisor *
        </Label>
        <Input
          value={decisionMakerRole}
          onChange={(e) => setDecisionMakerRole(e.target.value)}
        />
      </div>
      <Button
        size='sm'
        onClick={handleSubmit}
        disabled={upsertQualification.isPending}
      >
        {upsertQualification.isPending ? 'Salvando…' : 'Confirmar qualificação'}
      </Button>
      <p className='text-muted-foreground text-xs'>
        * Obrigatório. Qualificar leva o lead para "Lead qualificado".
      </p>
    </div>
  )
}

function OpportunityForms({
  workspaceId,
  lead,
  onChanged,
}: {
  workspaceId: string
  lead: CrmLeadDTO
  onChanged: () => void
}) {
  const [scheduledAt, setScheduledAt] = useState('')
  const [format, setFormat] = useState<'IN_PERSON' | 'ONLINE'>('ONLINE')
  const [contactPersonName, setContactPersonName] = useState('')
  const [interestDetails, setInterestDetails] = useState('')
  const [identifiedNeed, setIdentifiedNeed] = useState('')
  const [proposalName, setProposalName] = useState(`Proposta ${lead.name}`)
  const [meetings, setMeetings] = useState<CrmLeadMeetingDTO[]>([])
  const registerMeeting = useRegisterCrmLeadMeeting(workspaceId)
  const completeMeeting = useCompleteCrmLeadMeeting(workspaceId)
  const createProposal = useCreateCrmLeadProposal(workspaceId)
  const showProposal =
    lead.stage === 'DEMO_SCHEDULED' || lead.stage === 'DEMO_DONE'

  useEffect(() => {
    apiFetch<CrmLeadMeetingDTO[]>(
      `/api/workspaces/${workspaceId}/crm/leads/${lead.id}/meetings`,
    )
      .then(setMeetings)
      .catch(() => setMeetings([]))
  }, [workspaceId, lead.id])

  async function handleCompleteMeeting(meetingId: string) {
    try {
      await completeMeeting.mutateAsync({ leadId: lead.id, meetingId })
      notify.success('Reunião concluída')
      onChanged()
      apiFetch<CrmLeadMeetingDTO[]>(
        `/api/workspaces/${workspaceId}/crm/leads/${lead.id}/meetings`,
      ).then(setMeetings)
    } catch (err) {
      notify.error(err)
    }
  }

  async function handleRegisterMeeting() {
    if (!interestDetails.trim() || !identifiedNeed.trim() || !scheduledAt) {
      notify.error('Preencha data, interesse e necessidade identificada')
      return
    }
    try {
      await registerMeeting.mutateAsync({
        leadId: lead.id,
        scheduledAt: new Date(scheduledAt).toISOString(),
        format,
        contactPersonName: contactPersonName.trim() || undefined,
        interestDetails: interestDetails.trim(),
        identifiedNeed: identifiedNeed.trim(),
      })
      notify.success('Reunião registrada')
      onChanged()
      apiFetch<CrmLeadMeetingDTO[]>(
        `/api/workspaces/${workspaceId}/crm/leads/${lead.id}/meetings`,
      ).then(setMeetings)
    } catch (err) {
      notify.error(err)
    }
  }

  async function handleCreateProposal() {
    if (!proposalName.trim()) {
      notify.error('Informe o nome da proposta')
      return
    }
    try {
      await createProposal.mutateAsync({
        leadId: lead.id,
        name: proposalName.trim(),
      })
      notify.success('Proposta criada')
      onChanged()
    } catch (err) {
      notify.error(err)
    }
  }

  return (
    <div className='flex flex-col gap-6'>
      <div className='flex flex-col gap-3'>
        <p className='font-medium text-sm'>Registrar reunião</p>
        <div className='grid gap-1.5'>
          <Label className='text-muted-foreground text-xs'>
            Data e horário
          </Label>
          <Input
            type='datetime-local'
            value={scheduledAt}
            onChange={(e) => setScheduledAt(e.target.value)}
          />
        </div>
        <div className='grid gap-1.5'>
          <Label className='text-muted-foreground text-xs'>Formato</Label>
          <Select
            value={format}
            onValueChange={(v) => setFormat(v as typeof format)}
          >
            <SelectTrigger className='w-full'>
              <SelectValue>{labelOf(MEETING_FORMATS, format)}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {MEETING_FORMATS.map((f) => (
                <SelectItem key={f.value} value={f.value}>
                  {f.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className='grid gap-1.5'>
          <Label className='text-muted-foreground text-xs'>
            Pessoa de contato
          </Label>
          <Input
            value={contactPersonName}
            onChange={(e) => setContactPersonName(e.target.value)}
          />
        </div>
        <div className='grid gap-1.5'>
          <Label className='text-muted-foreground text-xs'>
            Detalhes do interesse
          </Label>
          <Textarea
            value={interestDetails}
            onChange={(e) => setInterestDetails(e.target.value)}
            rows={2}
          />
        </div>
        <div className='grid gap-1.5'>
          <Label className='text-muted-foreground text-xs'>
            Necessidade/demanda identificada
          </Label>
          <Textarea
            value={identifiedNeed}
            onChange={(e) => setIdentifiedNeed(e.target.value)}
            rows={2}
          />
        </div>
        <Button
          size='sm'
          onClick={handleRegisterMeeting}
          disabled={registerMeeting.isPending}
        >
          {registerMeeting.isPending ? 'Registrando…' : 'Registrar reunião'}
        </Button>

        {meetings.length > 0 ? (
          <ul className='flex flex-col gap-1.5'>
            {meetings.map((meeting) => (
              <li
                key={meeting.id}
                className='flex items-center justify-between gap-2 rounded-md border p-2 text-xs'
              >
                <span>
                  {new Date(meeting.scheduledAt).toLocaleString('pt-BR')} ·{' '}
                  {meeting.completedAt ? 'realizada' : 'agendada'}
                </span>
                {meeting.completedAt ? null : (
                  <Button
                    size='xs'
                    variant='outline'
                    onClick={() => void handleCompleteMeeting(meeting.id)}
                    disabled={completeMeeting.isPending}
                  >
                    Marcar como realizada
                  </Button>
                )}
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      {showProposal ? (
        <div className='flex flex-col gap-3 border-t pt-4'>
          <p className='font-medium text-sm'>Criar proposta comercial</p>
          <p className='text-muted-foreground text-xs'>
            Registre ao menos uma reunião antes de criar a proposta.
          </p>
          <div className='grid gap-1.5'>
            <Label className='text-muted-foreground text-xs'>
              Nome da proposta
            </Label>
            <Input
              value={proposalName}
              onChange={(e) => setProposalName(e.target.value)}
            />
          </div>
          <Button
            size='sm'
            variant='secondary'
            onClick={handleCreateProposal}
            disabled={createProposal.isPending || meetings.length === 0}
            title={
              meetings.length === 0
                ? 'Registre ao menos uma reunião (acima) para poder criar a proposta.'
                : undefined
            }
          >
            {createProposal.isPending
              ? 'Criando…'
              : 'Criar e avançar para Proposta'}
          </Button>
        </div>
      ) : null}
    </div>
  )
}

function ProposalStageForms({
  workspaceId,
  lead,
  onChanged,
}: {
  workspaceId: string
  lead: CrmLeadDTO
  onChanged: () => void
}) {
  const params = useParams<{ 'workspace-slug'?: string }>()
  const slug = params?.['workspace-slug'] ?? ''
  const [proposal, setProposal] = useState<CrmDocumentSummaryDTO | null>(null)
  const proposalId = proposal?.id ?? null
  const [presentedAt, setPresentedAt] = useState('')
  const [format, setFormat] = useState<
    'IN_PERSON' | 'ONLINE' | 'EMAIL' | 'OTHER'
  >('ONLINE')
  const [amount, setAmount] = useState('')
  const [interestLevel, setInterestLevel] =
    useState<CrmLeadInterestLevelDTO>('MEDIUM')
  const [interactionsCount, setInteractionsCount] = useState('0')
  const [notes, setNotes] = useState('')
  const [presentations, setPresentations] = useState<
    CrmLeadProposalPresentationDTO[]
  >([])
  const registerPresentation =
    useRegisterCrmLeadProposalPresentation(workspaceId)
  const closeWon = useCloseCrmLeadWon(workspaceId)
  const [contractSignedAt, setContractSignedAt] = useState('')
  const [billingType, setBillingType] = useState<
    'ONE_TIME' | 'MONTHLY' | 'YEARLY'
  >('MONTHLY')
  const [closedAmount, setClosedAmount] = useState('')

  useEffect(() => {
    apiFetch<CrmDocumentSummaryDTO | null>(
      `/api/workspaces/${workspaceId}/crm/leads/${lead.id}/proposal`,
    )
      .then(setProposal)
      .catch(() => setProposal(null))
  }, [workspaceId, lead.id])

  useEffect(() => {
    if (!proposalId) return
    apiFetch<CrmLeadProposalPresentationDTO[]>(
      `/api/workspaces/${workspaceId}/crm/leads/${lead.id}/proposal/${proposalId}/presentations`,
    )
      .then(setPresentations)
      .catch(() => setPresentations([]))
  }, [workspaceId, lead.id, proposalId])

  async function handleRegisterPresentation() {
    if (!proposalId) {
      notify.error('Nenhuma proposta encontrada para este lead')
      return
    }
    if (!presentedAt || !amount) {
      notify.error('Preencha data e valor da proposta')
      return
    }
    try {
      await registerPresentation.mutateAsync({
        leadId: lead.id,
        proposalId,
        presentedAt: new Date(presentedAt).toISOString(),
        format,
        amount: Number(amount),
        interestLevel,
        interactionsCount: Number(interactionsCount) || 0,
        notes: notes.trim() || undefined,
      })
      notify.success('Apresentação registrada')
      onChanged()
      apiFetch<CrmLeadProposalPresentationDTO[]>(
        `/api/workspaces/${workspaceId}/crm/leads/${lead.id}/proposal/${proposalId}/presentations`,
      ).then(setPresentations)
    } catch (err) {
      notify.error(err)
    }
  }

  async function handleCloseWon() {
    if (!contractSignedAt || !closedAmount) {
      notify.error('Preencha a data de assinatura e o valor fechado')
      return
    }
    try {
      await closeWon.mutateAsync({
        leadId: lead.id,
        contractSignedAt: new Date(contractSignedAt).toISOString(),
        billingType,
        closedAmount: Number(closedAmount),
        contractSignedConfirmed: true,
      })
      notify.success(
        'Negócio fechado como ganho — lead convertido em pessoa e cliente registrado',
      )
      onChanged()
    } catch (err) {
      notify.error(err)
    }
  }

  return (
    <div className='flex flex-col gap-6'>
      {proposal ? (
        <div className='flex items-center justify-between gap-3 rounded-md border p-3'>
          <div className='min-w-0'>
            <p className='text-muted-foreground text-xs'>Proposta</p>
            <p className='truncate font-medium text-sm'>{proposal.title}</p>
          </div>
          <Button
            size='sm'
            variant='outline'
            render={<Link href={`/${slug}${proposal.path}/edit`} />}
          >
            Editar proposta
          </Button>
        </div>
      ) : null}
      <div className='flex flex-col gap-3'>
        <p className='font-medium text-sm'>Registrar apresentação</p>
        <div className='grid gap-1.5'>
          <Label className='text-muted-foreground text-xs'>
            Data da apresentação
          </Label>
          <Input
            type='datetime-local'
            value={presentedAt}
            onChange={(e) => setPresentedAt(e.target.value)}
          />
        </div>
        <div className='grid grid-cols-2 gap-3'>
          <div className='grid gap-1.5'>
            <Label className='text-muted-foreground text-xs'>Forma</Label>
            <Select
              value={format}
              onValueChange={(v) => setFormat(v as typeof format)}
            >
              <SelectTrigger className='w-full'>
                <SelectValue>
                  {labelOf(PRESENTATION_FORMATS, format)}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {PRESENTATION_FORMATS.map((f) => (
                  <SelectItem key={f.value} value={f.value}>
                    {f.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className='grid gap-1.5'>
            <Label className='text-muted-foreground text-xs'>Valor (R$)</Label>
            <Input
              type='number'
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </div>
        </div>
        <div className='grid gap-1.5'>
          <Label className='text-muted-foreground text-xs'>
            Termômetro de Interesse
          </Label>
          <InterestThermometer
            value={interestLevel}
            onChange={setInterestLevel}
          />
        </div>
        <div className='grid gap-1.5'>
          <Label className='text-muted-foreground text-xs'>
            Quantidade de perguntas/interações
          </Label>
          <Input
            type='number'
            value={interactionsCount}
            onChange={(e) => setInteractionsCount(e.target.value)}
          />
        </div>
        <div className='grid gap-1.5'>
          <Label className='text-muted-foreground text-xs'>
            Observações e negociações
          </Label>
          <Textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
          />
        </div>
        <Button
          size='sm'
          onClick={handleRegisterPresentation}
          disabled={registerPresentation.isPending}
        >
          {registerPresentation.isPending
            ? 'Registrando…'
            : 'Registrar apresentação'}
        </Button>
        {presentations.length > 0 ? (
          <p className='text-muted-foreground text-xs'>
            {presentations.length} apresentação(ões) registrada(s).
          </p>
        ) : null}
      </div>

      <div className='flex flex-col gap-3 border-t pt-4'>
        <p className='font-medium text-sm'>Fechar como ganho</p>
        <p className='text-muted-foreground text-xs'>
          Registre ao menos uma apresentação antes de fechar.
        </p>
        <div className='grid gap-1.5'>
          <Label className='text-muted-foreground text-xs'>
            Data da assinatura do contrato
          </Label>
          <Input
            type='date'
            value={contractSignedAt}
            onChange={(e) => setContractSignedAt(e.target.value)}
          />
        </div>
        <div className='grid grid-cols-2 gap-3'>
          <div className='grid gap-1.5'>
            <Label className='text-muted-foreground text-xs'>
              Forma de cobrança
            </Label>
            <Select
              value={billingType}
              onValueChange={(v) => setBillingType(v as typeof billingType)}
            >
              <SelectTrigger className='w-full'>
                <SelectValue>{labelOf(BILLING_TYPES, billingType)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {BILLING_TYPES.map((b) => (
                  <SelectItem key={b.value} value={b.value}>
                    {b.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className='grid gap-1.5'>
            <Label className='text-muted-foreground text-xs'>
              Valor fechado (R$)
            </Label>
            <Input
              type='number'
              value={closedAmount}
              onChange={(e) => setClosedAmount(e.target.value)}
            />
          </div>
        </div>
        <Button
          size='sm'
          onClick={handleCloseWon}
          disabled={closeWon.isPending || presentations.length === 0}
        >
          {closeWon.isPending
            ? 'Fechando…'
            : 'Confirmar contrato assinado — Venda realizada'}
        </Button>
      </div>
    </div>
  )
}

function ClosedSummary({
  workspaceId,
  lead,
  onChanged,
}: {
  workspaceId: string
  lead: CrmLeadDTO
  onChanged: () => void
}) {
  if (lead.closeResult === 'WON') {
    return (
      <div className='flex flex-col gap-2'>
        <Badge className='w-fit bg-emerald-500/15 text-emerald-600'>
          Venda realizada
        </Badge>
        <p className='text-sm'>
          Contrato assinado em{' '}
          {lead.contractSignedAt
            ? new Date(lead.contractSignedAt).toLocaleDateString('pt-BR')
            : '—'}
        </p>
        <p className='text-muted-foreground text-sm'>
          Valor: {lead.closedAmount ?? '—'} · Cobrança:{' '}
          {lead.billingType ?? '—'}
        </p>
      </div>
    )
  }
  if (lead.closeResult === 'LOST') {
    return (
      <div className='flex flex-col gap-2'>
        <Badge className='w-fit bg-rose-500/15 text-rose-600'>
          Venda perdida
        </Badge>
        <p className='text-sm' data-testid='lead-loss-reason'>
          Motivo: {crmLeadLossLabel(lead) ?? '—'}
        </p>
        {lead.lossDetail || lead.lostNote ? (
          <p className='text-muted-foreground text-sm'>
            {lead.lossDetail ?? lead.lostNote}
          </p>
        ) : null}
        {lead.lossResumeAt || lead.retryAt ? (
          <p className='text-muted-foreground text-xs'>
            Retomada prevista para{' '}
            {new Date(
              (lead.lossResumeAt ?? lead.retryAt) as string,
            ).toLocaleDateString('pt-BR')}
          </p>
        ) : null}
        <ReopenLeadAction
          workspaceId={workspaceId}
          lead={lead}
          onChanged={onChanged}
        />
      </div>
    )
  }
  return (
    <p className='text-muted-foreground text-sm'>Sem resultado registrado.</p>
  )
}

/**
 * Reabre um lead perdido (motivo obrigatório). O destino é a etapa das
 * configurações do CRM, limitada pelo que os registros do lead permitem —
 * o servidor decide e a mensagem de sucesso mostra onde o lead caiu.
 */
function ReopenLeadAction({
  workspaceId,
  lead,
  onChanged,
}: {
  workspaceId: string
  lead: CrmLeadDTO
  onChanged: () => void
}) {
  const canEdit = useCan('leads', 'EDIT')
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const reopen = useReopenCrmLead(workspaceId)
  const { data: settings } = useCrmSettings(open ? workspaceId : '')

  if (!canEdit) return null

  async function handleSubmit() {
    if (!reason.trim()) {
      notify.error('Informe o motivo da reabertura')
      return
    }
    try {
      const updated = await reopen.mutateAsync({
        leadId: lead.id,
        reason: reason.trim(),
      })
      notify.success(`Lead reaberto em "${STAGE_LABELS[updated.stage]}"`)
      setOpen(false)
      setReason('')
      onChanged()
    } catch (err) {
      notify.error(err)
    }
  }

  if (!open) {
    return (
      <Button
        size='sm'
        variant='outline'
        className='w-fit'
        onClick={() => setOpen(true)}
      >
        Reabrir lead
      </Button>
    )
  }

  return (
    <div className='flex flex-col gap-2 rounded-md border p-3'>
      <Label>Motivo da reabertura</Label>
      <Textarea
        placeholder='Ex.: cliente voltou a responder e pediu nova proposta'
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        rows={2}
      />
      <p className='text-muted-foreground text-xs'>
        {settings
          ? `O lead volta para "${STAGE_LABELS[settings.leadReopenStage]}" — ou para a etapa mais avançada que os registros dele permitem.`
          : 'O lead volta para a etapa definida nas configurações do CRM.'}{' '}
        O motivo e a perda anterior ficam no histórico.
      </p>
      <div className='flex gap-2'>
        <Button size='sm' variant='ghost' onClick={() => setOpen(false)}>
          Cancelar
        </Button>
        <Button size='sm' onClick={handleSubmit} disabled={reopen.isPending}>
          {reopen.isPending ? 'Reabrindo…' : 'Confirmar reabertura'}
        </Button>
      </div>
    </div>
  )
}

/** Reaberturas anteriores do lead (motivo + a perda que foi desfeita). */
function ReopeningHistory({
  workspaceId,
  leadId,
}: {
  workspaceId: string
  leadId: string
}) {
  const { data: reopenings } = useCrmLeadReopenings(workspaceId, leadId)
  if (!reopenings?.length) return null

  return (
    <div className='flex flex-col gap-2'>
      <p className='font-medium text-sm'>Histórico de reaberturas</p>
      <ul className='flex flex-col gap-2'>
        {reopenings.map((r) => (
          <li key={r.id} className='rounded-md border p-2 text-xs'>
            <p>
              <span className='font-medium'>
                {new Date(r.createdAt).toLocaleDateString('pt-BR')}
              </span>{' '}
              · reaberto em "{STAGE_LABELS[r.toStage]}"
            </p>
            <p className='text-muted-foreground'>Motivo: {r.reason}</p>
            {r.previousLostReason ? (
              <p className='text-muted-foreground'>
                Perda anterior: {r.previousLostReason}
                {r.previousClosedAt
                  ? ` (${new Date(r.previousClosedAt).toLocaleDateString('pt-BR')})`
                  : ''}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  )
}

function CloseLostAction({
  workspaceId,
  lead,
  onChanged,
}: {
  workspaceId: string
  lead: CrmLeadDTO
  onChanged: () => void
}) {
  const [open, setOpen] = useState(false)
  const [loss, setLoss] = useState(EMPTY_LEAD_LOSS_DRAFT)
  const closeLost = useCloseCrmLeadLost(workspaceId)

  async function handleSubmit() {
    const payload = leadLossPayload(loss)
    if (!payload) {
      notify.error('Selecione o motivo da perda')
      return
    }
    try {
      await closeLost.mutateAsync({ leadId: lead.id, ...payload })
      notify.success('Lead marcado como perdido')
      onChanged()
    } catch (err) {
      notify.error(err)
    }
  }

  if (!open) {
    return (
      <Button size='sm' variant='ghost' onClick={() => setOpen(true)}>
        Marcar como perdido
      </Button>
    )
  }

  return (
    <div className='flex flex-col gap-2' data-testid='close-lost-form'>
      <LeadLossFields value={loss} onChange={setLoss} />
      <div className='flex gap-2'>
        <Button size='sm' variant='ghost' onClick={() => setOpen(false)}>
          Cancelar
        </Button>
        <Button
          size='sm'
          variant='destructive'
          onClick={handleSubmit}
          disabled={closeLost.isPending || !loss.reason}
        >
          {closeLost.isPending ? 'Fechando…' : 'Confirmar perda'}
        </Button>
      </div>
    </div>
  )
}

function LeadCompanyField({
  workspaceId,
  mode,
  onModeChange,
  companyId,
  onCompanyIdChange,
  cnpj,
  onCnpjChange,
  newCompanyName,
  onNewCompanyNameChange,
}: {
  workspaceId: string
  mode: 'existing' | 'new'
  onModeChange: (next: 'existing' | 'new') => void
  companyId: string
  onCompanyIdChange: (next: string) => void
  cnpj: string
  onCnpjChange: (next: string) => void
  newCompanyName: string | null
  onNewCompanyNameChange: (next: string | null) => void
}) {
  const companies = useResourceList<{
    id: string
    name: string
    cnpj?: string | null
  }>(workspaceId, 'crm/companies')
  const [lookingUp, setLookingUp] = useState(false)
  async function handleCnpjChange(raw: string) {
    const masked = formatCnpj(raw)
    onCnpjChange(masked)
    onNewCompanyNameChange(null)
    if (!isCompleteCnpj(masked)) return
    if (!isValidCnpj(masked)) {
      notify.error('CNPJ inválido')
      return
    }
    const known = companies.items.find(
      (company) =>
        company.cnpj && normalizeCnpj(company.cnpj) === normalizeCnpj(masked),
    )
    if (known) {
      onModeChange('existing')
      onCompanyIdChange(known.id)
      notify.success(`Empresa já cadastrada: ${known.name}`)
      return
    }
    setLookingUp(true)
    try {
      const found = await lookupCnpj(workspaceId, masked)
      onNewCompanyNameChange(found.name ?? masked)
    } catch (error) {
      notify.error(
        error instanceof CnpjNotFoundError
          ? 'CNPJ não encontrado na Receita'
          : 'Não foi possível consultar o CNPJ',
      )
    } finally {
      setLookingUp(false)
    }
  }

  return (
    <div className='grid gap-1.5'>
      <div className='flex items-center justify-between'>
        <Label className='text-muted-foreground text-xs'>Empresa</Label>
        <button
          type='button'
          className='text-primary text-xs hover:underline'
          onClick={() => onModeChange(mode === 'existing' ? 'new' : 'existing')}
        >
          {mode === 'existing' ? 'Criar nova por CNPJ' : 'Escolher existente'}
        </button>
      </div>
      {mode === 'existing' ? (
        <select
          aria-label='Empresa'
          value={companyId}
          onChange={(e) => onCompanyIdChange(e.target.value)}
          className='h-9 w-full rounded-md border bg-background px-2 text-sm'
        >
          <option value=''>Sem empresa</option>
          {companies.items.map((company) => (
            <option key={company.id} value={company.id}>
              {company.name}
            </option>
          ))}
        </select>
      ) : (
        <>
          <Input
            value={cnpj}
            inputMode='numeric'
            placeholder='00.000.000/0000-00'
            onChange={(e) => void handleCnpjChange(e.target.value)}
          />
          {lookingUp ? (
            <p className='text-muted-foreground text-xs'>
              Consultando a Receita…
            </p>
          ) : null}
          {newCompanyName ? (
            <p className='text-muted-foreground text-xs'>
              Será criada e vinculada: <strong>{newCompanyName}</strong>
            </p>
          ) : null}
        </>
      )}
    </div>
  )
}

export function CreateLeadDialog({
  workspaceId,
  open,
  onClose,
  onCreated,
}: {
  workspaceId: string
  open: boolean
  onClose: () => void
  onCreated: () => void
}) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [source, setSource] = useState('')
  const [companyMode, setCompanyMode] = useState<'existing' | 'new'>('existing')
  const [companyId, setCompanyId] = useState('')
  const [cnpj, setCnpj] = useState('')
  const [newCompanyName, setNewCompanyName] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  // Each message sits next to its field; the toast repeats the first one.
  const [errors, setErrors] = useState<{
    name?: string
    contact?: string
    source?: string
  }>({})

  function reset() {
    setName('')
    setEmail('')
    setPhone('')
    setSource('')
    setCompanyMode('existing')
    setCompanyId('')
    setCnpj('')
    setNewCompanyName(null)
    setErrors({})
  }

  async function handleSubmit() {
    const found = {
      name: name.trim() ? undefined : 'Informe o nome do lead.',
      contact:
        email.trim() || phone.trim()
          ? undefined
          : 'Informe o e-mail ou o telefone do lead.',
      source: source.trim()
        ? undefined
        : 'Informe de onde veio o lead (origem).',
    }
    setErrors(found)
    const first = found.name ?? found.contact ?? found.source
    if (companyMode === 'new' && cnpj && !newCompanyName) {
      notify.error('Aguarde a consulta do CNPJ ou limpe o campo.')
      return
    }
    if (first) {
      notify.error(first)
      return
    }

    setSubmitting(true)
    try {
      const result = await createCrmResource<CrmLeadDTO>(workspaceId, 'leads', {
        name: name.trim(),
        emails: email.trim() ? [email.trim()] : [],
        phones: phone.trim() ? [phone.trim()] : [],
        source: source.trim(),
        ...(companyMode === 'existing' && companyId ? { companyId } : {}),
        ...(companyMode === 'new' && newCompanyName
          ? { newCompany: { cnpj: normalizeCnpj(cnpj), name: newCompanyName } }
          : {}),
      })
      if (!result.ok) {
        notify.error(result.message ?? 'Não foi possível criar o lead.')
        return
      }
      notify.success('Lead criado')
      reset()
      onCreated()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          reset()
          onClose()
        }
      }}
    >
      <DialogContent className='w-full sm:max-w-md'>
        <DialogTitle>Novo lead</DialogTitle>
        <div className='flex flex-col gap-4'>
          <div className='grid gap-1.5'>
            <Label
              htmlFor='new-lead-name'
              className='text-muted-foreground text-xs'
            >
              Nome *
            </Label>
            <Input
              id='new-lead-name'
              autoFocus
              value={name}
              aria-invalid={errors.name ? true : undefined}
              onChange={(e) => {
                setName(e.target.value)
                setErrors((prev) => ({ ...prev, name: undefined }))
              }}
            />
            {errors.name ? (
              <p role='alert' className='text-destructive text-xs'>
                {errors.name}
              </p>
            ) : null}
          </div>
          <p className='-mb-2 text-muted-foreground text-xs'>
            * Obrigatório. Informe também o e-mail ou o telefone.
          </p>
          <div className='grid grid-cols-2 gap-3'>
            <div className='grid gap-1.5'>
              <Label
                htmlFor='new-lead-email'
                className='text-muted-foreground text-xs'
              >
                E-mail
              </Label>
              <Input
                id='new-lead-email'
                type='email'
                value={email}
                aria-invalid={errors.contact ? true : undefined}
                onChange={(e) => {
                  setEmail(e.target.value)
                  setErrors((prev) => ({ ...prev, contact: undefined }))
                }}
              />
            </div>
            <div className='grid gap-1.5'>
              <Label className='text-muted-foreground text-xs'>Telefone</Label>
              <PhoneInput
                value={phone}
                onValueChange={(next) => {
                  setPhone(next)
                  setErrors((prev) => ({ ...prev, contact: undefined }))
                }}
              />
            </div>
          </div>
          {errors.contact ? (
            <p role='alert' className='-mt-2 text-destructive text-xs'>
              {errors.contact}
            </p>
          ) : null}
          <LeadCompanyField
            workspaceId={workspaceId}
            mode={companyMode}
            onModeChange={(next) => {
              setCompanyMode(next)
              setCompanyId('')
              setCnpj('')
              setNewCompanyName(null)
            }}
            companyId={companyId}
            onCompanyIdChange={setCompanyId}
            cnpj={cnpj}
            onCnpjChange={setCnpj}
            newCompanyName={newCompanyName}
            onNewCompanyNameChange={setNewCompanyName}
          />
          <div className='grid gap-1.5'>
            <Label
              htmlFor='new-lead-source'
              className='text-muted-foreground text-xs'
            >
              Origem *
            </Label>
            <Select
              value={source}
              onValueChange={(v) => {
                setSource(v ?? '')
                setErrors((prev) => ({ ...prev, source: undefined }))
              }}
            >
              <SelectTrigger
                id='new-lead-source'
                className='w-full'
                aria-invalid={errors.source ? true : undefined}
              >
                <SelectValue placeholder='De onde veio este lead?' />
              </SelectTrigger>
              <SelectContent>
                {LEAD_ORIGINS.map((origin) => (
                  <SelectItem key={origin} value={origin}>
                    {origin}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {errors.source ? (
              <p role='alert' className='text-destructive text-xs'>
                {errors.source}
              </p>
            ) : null}
            <p className='text-muted-foreground text-[11px]'>
              Serve para saber quais canais trazem mais clientes.
            </p>
          </div>
        </div>
        <div className='flex justify-end gap-2'>
          <Button variant='ghost' onClick={onClose} disabled={submitting}>
            Cancelar
          </Button>
          <Button onClick={handleSubmit} disabled={submitting}>
            {submitting ? 'Criando…' : 'Criar lead'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
