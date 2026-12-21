'use client'

import { useQueryClient } from '@tanstack/react-query'
import Link from 'next/link'
import {
  type ReactNode,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react'
import { EmailTemplateThumbnail } from '@/app/_components/crm/campaigns/campaign-email-template-picker'
import { LEGAL_BASIS_LABEL } from '@/app/_components/crm/campaigns/campaign-labels'
import {
  BASE_SOURCE_ITEMS,
  customFieldItems,
  defaultTemplateVariables,
  EMPTY_VARIABLES,
  sourceFromSelectValue,
  sourceSelectValue,
  variableSlots,
  variablesComplete,
  variablesUseLink,
} from '@/app/_components/crm/campaigns/campaign-variables'
import { EmailSenderPicker } from '@/app/_components/crm/email-sender-picker'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { apiFetch, apiFetchJson } from '@/src/hooks/_fetch'
import { useCrmApolloMailingLists } from '@/src/hooks/use-crm-apollo'
import {
  crmCampaignKeys,
  useCreateCrmCampaign,
  useCrmCampaignOptions,
  useCrmCampaigns,
} from '@/src/hooks/use-crm-campaigns'
import { suggestCrmCampaignCopy } from '@/src/hooks/use-crm-email-editor'
import type {
  CrmCampaignCustomFieldOptionDTO,
  CrmCampaignDestinationTypeDTO,
  CrmCampaignDetailDTO,
  CrmCampaignLegalBasisDTO,
  CrmCampaignOptionsDTO,
  CrmCampaignWhatsAppTemplateOptionDTO,
  CrmCampaignWhatsAppVariablesDTO,
} from '@/types/crm-campaign'
import { useSteelAiWorkspace } from './steel-ai-context'

/**
 * Guided campaign card (ADR 0085, amends 0080): one card, a few phases.
 * Format, WhatsApp template (with its variables), e-mail template and subject,
 * link, lists, sender and legal basis (typed by the human here, ADR 0078),
 * summary. Every phase
 * is saved into the DRAFT campaign (so a refresh reopens where it stopped) and
 * nothing is ever sent or scheduled here: launching stays a separate,
 * confirmed step (ADR 0077/0078).
 */

type Step =
  | 'format'
  | 'whatsapp'
  | 'email'
  | 'link'
  | 'lists'
  | 'sending'
  | 'summary'

const STEP_TITLE: Record<Step, string> = {
  format: 'Formato da campanha',
  whatsapp: 'Template do WhatsApp',
  email: 'Template do e-mail',
  link: 'Link da campanha',
  lists: 'Listas de contatos',
  sending: 'Remetente e base legal',
  summary: 'Resumo da campanha',
}

const PLACEHOLDER_NAME = 'Nova campanha'
const RECENT_DRAFT_MS = 24 * 60 * 60 * 1000
const LISTS_PAGE = 10

const storageKey = (workspaceId: string) =>
  `steel-ai:campaign-wizard:${workspaceId}`

function writeStoredId(workspaceId: string, id: string | null) {
  try {
    if (id) window.localStorage.setItem(storageKey(workspaceId), id)
    else window.localStorage.removeItem(storageKey(workspaceId))
  } catch {
    // Storage blocked: the draft is still saved on the server.
  }
}

interface Destination {
  type: CrmCampaignDestinationTypeDTO | ''
  formId: string
  siteId: string
  sitePageId: string
  externalUrl: string
  utmMedium: string
}

const NO_DESTINATION: Destination = {
  type: '',
  formId: '',
  siteId: '',
  sitePageId: '',
  externalUrl: '',
  utmMedium: '',
}

interface Choices {
  email: boolean
  whatsapp: boolean
  connectionId: string | null
  whatsappTemplateId: string | null
  whatsappVariables: CrmCampaignWhatsAppVariablesDTO | null
  emailTemplateId: string | null
  subject: string
  destination: Destination
  listIds: string[]
  emailFrom: string
  legalBasis: CrmCampaignLegalBasisDTO | null
  name: string
}

const EMPTY: Choices = {
  email: false,
  whatsapp: false,
  connectionId: null,
  whatsappTemplateId: null,
  whatsappVariables: null,
  emailTemplateId: null,
  subject: '',
  destination: NO_DESTINATION,
  listIds: [],
  emailFrom: '',
  legalBasis: null,
  name: '',
}

function fromDraft(draft: CrmCampaignDetailDTO): Choices {
  return {
    email: draft.emailEnabled,
    whatsapp: draft.whatsappEnabled,
    connectionId: draft.whatsappConnectionId,
    whatsappTemplateId: draft.whatsappTemplateId,
    whatsappVariables: draft.whatsappVariables ?? null,
    emailTemplateId: draft.emailTemplateId,
    subject: draft.emailSubject ?? '',
    destination: {
      type: draft.destinationType ?? '',
      formId: draft.formId ?? '',
      siteId: draft.siteId ?? '',
      sitePageId: draft.sitePageId ?? '',
      externalUrl: draft.externalUrl ?? '',
      utmMedium: draft.utmMedium ?? '',
    },
    listIds: draft.audience.mailingListIds,
    emailFrom: draft.emailFrom ?? '',
    legalBasis: draft.emailLegalBasis ?? draft.whatsappLegalBasis ?? null,
    name: draft.name === PLACEHOLDER_NAME ? '' : draft.name,
  }
}

function stepsOf(choices: Choices): Step[] {
  return [
    'format',
    ...(choices.whatsapp ? (['whatsapp'] as const) : []),
    ...(choices.email ? (['email'] as const) : []),
    ...(needsLink(choices) ? (['link'] as const) : []),
    'lists',
    'sending',
    'summary',
  ]
}

/** E-mail may carry the link; WhatsApp does when a variable uses it. */
function needsLink(choices: Choices): boolean {
  return (
    choices.email ||
    (choices.whatsapp && variablesUseLink(choices.whatsappVariables))
  )
}

const EMAIL_SHAPE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/
const UTM_SHAPE = /^[a-z0-9_-]{1,60}$/i
const HTTP_URL = /^https?:\/\/\S+$/i

function destinationValid(destination: Destination, required: boolean) {
  const { type } = destination
  const utm = destination.utmMedium.trim()
  if (utm && !UTM_SHAPE.test(utm)) return false
  if (type === '') return !required
  if (type === 'FORM') return Boolean(destination.formId)
  if (type === 'SITE_PAGE') {
    return Boolean(destination.siteId && destination.sitePageId)
  }
  return HTTP_URL.test(destination.externalUrl.trim())
}

/** First phase that still lacks an answer (where a reopened card resumes). */
function firstIncomplete(choices: Choices): Step {
  if (!choices.email && !choices.whatsapp) return 'format'
  if (choices.whatsapp && !choices.whatsappTemplateId) return 'whatsapp'
  if (choices.email && !(choices.emailTemplateId && choices.subject)) {
    return 'email'
  }
  if (choices.listIds.length === 0) return 'lists'
  if (!choices.legalBasis || (choices.email && !choices.emailFrom)) {
    return 'sending'
  }
  return 'summary'
}

function PhaseBody({ children }: { children: ReactNode }) {
  return <div className='min-w-0 space-y-2'>{children}</div>
}

export function SteelAiCampaignWizard({
  campaignId: cardCampaignId,
}: {
  campaignId: string | null
}) {
  const { workspaceId, slug } = useSteelAiWorkspace()
  const queryClient = useQueryClient()
  const options = useCrmCampaignOptions(workspaceId)
  const lists = useCrmApolloMailingLists(workspaceId)
  const campaigns = useCrmCampaigns(workspaceId)
  const createDraft = useCreateCrmCampaign(workspaceId)

  const [draftId, setDraftId] = useState<string | null>(null)
  const [booted, setBooted] = useState(false)
  const [offer, setOffer] = useState<{ id: string; name: string } | null>(null)
  const [choices, setChoices] = useState<Choices>(EMPTY)
  const [step, setStep] = useState<Step>('format')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [created, setCreated] = useState(false)
  const [page, setPage] = useState(1)
  const resumed = useRef(false)

  // Which draft to work on: the card's own, or (asked once) a recent one. A
  // card without a campaign starts empty: it never inherits an old draft. Only after the list of campaigns is known.
  useEffect(() => {
    if (booted) return
    const known = cardCampaignId
    if (known) {
      setDraftId(known)
      setBooted(true)
      return
    }
    if (campaigns.isLoading) return
    const recent = (campaigns.data ?? [])
      .filter(
        (item) =>
          item.status === 'DRAFT' &&
          Date.now() - new Date(item.updatedAt).getTime() < RECENT_DRAFT_MS,
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
    if (recent) setOffer({ id: recent.id, name: recent.name })
    setBooted(true)
  }, [booted, cardCampaignId, workspaceId, campaigns.isLoading, campaigns.data])

  // Reopens a saved draft where it stopped (a stale or sent one is dropped).
  const [resuming, setResuming] = useState(false)
  useEffect(() => {
    if (resumed.current || !draftId) return
    resumed.current = true
    setResuming(true)
    queryClient
      .fetchQuery({
        queryKey: crmCampaignKeys.detail(workspaceId, draftId),
        queryFn: () =>
          apiFetch<CrmCampaignDetailDTO>(
            `/api/workspaces/${workspaceId}/crm/campaigns/${draftId}`,
            undefined,
            'Erro ao buscar a campanha',
          ),
        staleTime: 0,
      })
      .then((draft) => {
        if (draft.status !== 'DRAFT') throw new Error('not a draft')
        const restored = fromDraft(draft)
        setChoices(restored)
        setStep(firstIncomplete(restored))
      })
      .catch(() => {
        writeStoredId(workspaceId, null)
        setDraftId(null)
      })
      .finally(() => setResuming(false))
  }, [draftId, workspaceId, queryClient])

  const steps = useMemo(() => stepsOf(choices), [choices])
  const position = Math.max(steps.indexOf(step), 0)
  // The number of phases depends on the channels: until one is chosen the
  // total is unknown, so the label shows only the step.
  const channelChosen = choices.whatsapp || choices.email
  const whatsapp = options.data?.whatsapp
  const connections = whatsapp?.connections ?? []
  const connection =
    connections.find((item) => item.id === choices.connectionId) ??
    (connections.length === 1 ? connections[0] : undefined)
  const emailTemplates = options.data?.emailTemplates ?? []
  const customFields = options.data?.customFields ?? []
  const chosenTemplate = connection?.templates.find(
    (item) => item.id === choices.whatsappTemplateId,
  )
  const allLists = lists.data ?? []

  const patch = (data: Record<string, unknown>) => {
    const request = async () => {
      let id = draftId
      if (!id) {
        const made = await createDraft.mutateAsync(PLACEHOLDER_NAME)
        id = made.id
        setDraftId(id)
        resumed.current = true
        writeStoredId(workspaceId, id)
      }
      const saved = await apiFetchJson<CrmCampaignDetailDTO>(
        `/api/workspaces/${workspaceId}/crm/campaigns/${id}`,
        'PATCH',
        data,
        'Erro ao salvar a campanha',
      )
      queryClient.setQueryData(crmCampaignKeys.detail(workspaceId, id), saved)
      queryClient.invalidateQueries({
        queryKey: crmCampaignKeys.list(workspaceId),
      })
      return saved
    }
    return request()
  }

  const save = async (data: Record<string, unknown>, next?: Step) => {
    setBusy(true)
    setError(null)
    try {
      await patch(data)
      if (next) setStep(next)
      return true
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : 'Não consegui salvar agora.',
      )
      return false
    } finally {
      setBusy(false)
    }
  }

  const update = (over: Partial<Choices>) =>
    setChoices((current) => ({ ...current, ...over }))

  const go = (target: Step) => {
    setError(null)
    setStep(target)
  }
  const back = () => {
    const previous = steps[position - 1]
    if (previous) go(previous)
  }
  const after = (from: Step, over: Partial<Choices> = {}) => {
    const next = stepsOf({ ...choices, ...over })
    return next[next.indexOf(from) + 1] ?? 'summary'
  }

  // Connection is automatic with a single one.
  const connectionId = connection?.id ?? choices.connectionId

  const saveFormat = () =>
    save(
      {
        emailEnabled: choices.email,
        whatsappEnabled: choices.whatsapp,
        firstChannel: choices.whatsapp ? 'WHATSAPP' : 'EMAIL',
      },
      after('format'),
    )

  const saveWhatsapp = () =>
    save(
      {
        whatsappConnectionId: connectionId,
        whatsappTemplateId: choices.whatsappTemplateId,
        whatsappVariables: choices.whatsappVariables ?? EMPTY_VARIABLES,
      },
      after('whatsapp'),
    )

  const saveEmail = () =>
    save(
      {
        emailTemplateId: choices.emailTemplateId,
        emailSubject: choices.subject.trim(),
      },
      after('email'),
    )

  const saveLink = () => {
    const { destination } = choices
    const type = destination.type || null
    const utm = destination.utmMedium.trim()
    return save(
      {
        destinationType: type,
        formId: type === 'FORM' ? destination.formId : null,
        siteId: type === 'SITE_PAGE' ? destination.siteId : null,
        sitePageId: type === 'SITE_PAGE' ? destination.sitePageId : null,
        externalUrl:
          type === 'EXTERNAL_URL' ? destination.externalUrl.trim() : null,
        ...(utm ? { utmMedium: utm } : {}),
      },
      after('link'),
    )
  }

  const saveSending = () =>
    save(
      {
        ...(choices.email ? { emailFrom: choices.emailFrom.trim() } : {}),
        emailLegalBasis: choices.legalBasis,
        whatsappLegalBasis: choices.legalBasis,
      },
      'summary',
    )

  const saveLists = () =>
    save(
      {
        audience: {
          mailingListIds: choices.listIds,
          allPeople: false,
          leadStages: [],
        },
      },
      'sending',
    )

  const finish = async () => {
    const name = choices.name.trim()
    if (!name) return
    if (await save({ name })) {
      writeStoredId(workspaceId, null)
      setCreated(true)
    }
  }

  const destinationLabel = describeDestination(
    choices.destination,
    options.data,
  )
  const listNames = allLists.filter((item) => choices.listIds.includes(item.id))
  const contacts = listNames.reduce((sum, item) => sum + item.memberCount, 0)

  if (created && draftId) {
    return (
      <section
        aria-label='Rascunho de campanha criado'
        data-kind='campaign_wizard'
        className='w-full max-w-xl space-y-2.5 rounded-xl border border-border/80 bg-card p-3.5 text-card-foreground sm:p-4'
      >
        <h3 className='font-semibold text-sm'>Rascunho de campanha criado</h3>
        <p className='text-muted-foreground text-xs leading-relaxed'>
          “{choices.name.trim()}” foi salva como rascunho. Nada foi enviado nem
          agendado. Para enviar, peça no chat: eu preparo o disparo e você
          confirma na tela.
        </p>
        <Link
          href={`/${slug}/crm/campaigns/${draftId}`}
          className='font-medium text-primary text-xs underline-offset-4 hover:underline'
        >
          Abrir a campanha
        </Link>
      </section>
    )
  }

  return (
    <section
      aria-label='Montar campanha'
      data-kind='campaign_wizard'
      className='w-full max-w-xl space-y-3 rounded-xl border border-border/80 bg-card p-3.5 text-card-foreground sm:p-4'
      onKeyDown={(event) => {
        if (event.key === 'Escape' && position > 0) {
          event.stopPropagation()
          back()
        }
      }}
    >
      <header className='space-y-1.5'>
        <div className='flex items-center justify-between gap-2'>
          <h3 className='font-semibold text-sm leading-snug'>
            {STEP_TITLE[step]}
          </h3>
          <span className='shrink-0 text-muted-foreground text-xs'>
            {channelChosen
              ? `${position + 1}/${steps.length}`
              : `Passo ${position + 1}`}
          </span>
        </div>
        <div
          role='progressbar'
          aria-label='Progresso da campanha'
          aria-valuemin={1}
          aria-valuemax={steps.length}
          aria-valuenow={position + 1}
          className='h-1 overflow-hidden rounded-full bg-muted'
        >
          <div
            className='h-full rounded-full bg-primary transition-[width]'
            style={{ width: `${((position + 1) / steps.length) * 100}%` }}
          />
        </div>
      </header>

      {offer ? (
        <PhaseBody>
          <p className='text-xs leading-relaxed'>
            Você tem um rascunho em andamento: <strong>{offer.name}</strong>.
            Quer continuar nele?
          </p>
          <div className='flex flex-wrap gap-2'>
            <Button
              size='sm'
              onClick={() => {
                writeStoredId(workspaceId, offer.id)
                setDraftId(offer.id)
                setOffer(null)
              }}
            >
              Continuar o rascunho
            </Button>
            <Button size='sm' variant='outline' onClick={() => setOffer(null)}>
              Começar uma nova
            </Button>
          </div>
        </PhaseBody>
      ) : !booted || options.isLoading || resuming ? (
        <Skeleton className='h-24 w-full' />
      ) : (
        <>
          {step === 'format' ? (
            <PhaseBody>
              <p className='text-muted-foreground text-xs'>
                Por onde a campanha vai sair? Marque ao menos um.
              </p>
              <FormatOption
                label='E-mail'
                checked={choices.email}
                onChange={(email) => update({ email })}
              />
              {whatsapp?.available ? (
                <FormatOption
                  label='WhatsApp'
                  checked={choices.whatsapp}
                  onChange={(value) => update({ whatsapp: value })}
                />
              ) : (
                <p className='text-muted-foreground text-xs'>
                  WhatsApp indisponível: ative o módulo Comunicação e conecte um
                  número.
                </p>
              )}
            </PhaseBody>
          ) : null}

          {step === 'whatsapp' ? (
            <PhaseBody>
              {connections.length > 1 ? (
                <label className='block space-y-1 text-xs'>
                  <span className='text-muted-foreground'>Número</span>
                  <select
                    aria-label='Número do WhatsApp'
                    className='h-9 w-full rounded-md border border-input bg-background px-2 text-sm'
                    value={connectionId ?? ''}
                    onChange={(event) =>
                      update({
                        connectionId: event.target.value || null,
                        whatsappTemplateId: null,
                      })
                    }
                  >
                    <option value=''>Escolha o número</option>
                    {connections.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <ul className='max-h-72 space-y-2 overflow-y-auto pr-1'>
                {(connection?.templates ?? []).map((template) => {
                  const selected = choices.whatsappTemplateId === template.id
                  return (
                    <li key={template.id}>
                      <button
                        type='button'
                        aria-pressed={selected}
                        aria-label={`Template ${template.name}`}
                        disabled={Boolean(template.blockedReason)}
                        onClick={() =>
                          update({
                            whatsappTemplateId: template.id,
                            connectionId: connection?.id ?? null,
                            whatsappVariables:
                              selected && choices.whatsappVariables
                                ? choices.whatsappVariables
                                : defaultTemplateVariables(template),
                          })
                        }
                        className={cn(
                          'w-full min-w-0 rounded-lg border p-2.5 text-left text-xs disabled:opacity-50',
                          selected
                            ? 'border-primary bg-primary/5'
                            : 'border-border hover:bg-muted/50',
                        )}
                      >
                        <span className='block break-words font-medium'>
                          {template.name}
                        </span>
                        <span className='mt-1 block whitespace-pre-line break-words rounded-md bg-muted/60 p-2 text-muted-foreground'>
                          {template.fields.bodyText}
                        </span>
                        {template.blockedReason ? (
                          <span className='mt-1 block text-destructive'>
                            {template.blockedReason}
                          </span>
                        ) : null}
                      </button>
                    </li>
                  )
                })}
              </ul>
              {connection && connection.templates.length === 0 ? (
                <p className='text-muted-foreground text-xs'>
                  Este número não tem template aprovado.
                </p>
              ) : null}
              {chosenTemplate ? (
                <VariablesPhase
                  template={chosenTemplate}
                  variables={choices.whatsappVariables ?? EMPTY_VARIABLES}
                  customFields={customFields}
                  onChange={(whatsappVariables) =>
                    update({ whatsappVariables })
                  }
                />
              ) : null}
            </PhaseBody>
          ) : null}

          {step === 'email' ? (
            <EmailPhase
              workspaceId={workspaceId}
              templates={emailTemplates}
              templateId={choices.emailTemplateId}
              subject={choices.subject}
              onTemplate={(templateId, subject) =>
                update({
                  emailTemplateId: templateId,
                  subject: choices.subject || subject,
                })
              }
              onSubject={(subject) => update({ subject })}
            />
          ) : null}

          {step === 'link' ? (
            <LinkPhase
              options={options.data}
              destination={choices.destination}
              required={
                !choices.email && variablesUseLink(choices.whatsappVariables)
              }
              onChange={(destination) => update({ destination })}
            />
          ) : null}

          {step === 'sending' ? (
            <PhaseBody>
              {choices.email ? (
                <EmailSenderPicker
                  workspaceId={workspaceId}
                  workspaceSlug={slug}
                  value={choices.emailFrom}
                  onChange={(emailFrom) => update({ emailFrom })}
                />
              ) : null}
              <label className='block space-y-1 text-xs'>
                <span className='text-muted-foreground'>Base legal (LGPD)</span>
                <select
                  aria-label='Base legal (LGPD)'
                  className='h-9 w-full rounded-md border border-input bg-background px-2 text-sm'
                  value={choices.legalBasis ?? ''}
                  onChange={(event) =>
                    update({
                      legalBasis:
                        (event.target.value as CrmCampaignLegalBasisDTO) ||
                        null,
                    })
                  }
                >
                  <option value=''>Escolha a base legal</option>
                  {(
                    Object.keys(LEGAL_BASIS_LABEL) as CrmCampaignLegalBasisDTO[]
                  ).map((value) => (
                    <option key={value} value={value}>
                      {LEGAL_BASIS_LABEL[value]}
                    </option>
                  ))}
                </select>
              </label>
              <p className='text-muted-foreground text-xs leading-relaxed'>
                Remetente e base legal são decisão sua: a IA nunca os preenche.
                Vale para todos os canais e fica registrada.
              </p>
            </PhaseBody>
          ) : null}

          {step === 'lists' ? (
            <PhaseBody>
              <p className='text-muted-foreground text-xs'>
                Marque as listas que recebem a campanha.
              </p>
              {lists.isLoading ? <Skeleton className='h-20 w-full' /> : null}
              <ul
                aria-label='Listas de contatos'
                className='max-h-64 space-y-1 overflow-y-auto pr-1'
              >
                {allLists.slice(0, page * LISTS_PAGE).map((item) => (
                  <li key={item.id}>
                    <label
                      htmlFor={`wizard-list-${item.id}`}
                      className='flex min-w-0 cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-xs hover:bg-muted/50'
                    >
                      <Checkbox
                        id={`wizard-list-${item.id}`}
                        aria-label={`Lista ${item.name}`}
                        checked={choices.listIds.includes(item.id)}
                        onCheckedChange={(checked) =>
                          update({
                            listIds: checked
                              ? [...choices.listIds, item.id]
                              : choices.listIds.filter((id) => id !== item.id),
                          })
                        }
                      />
                      <span className='min-w-0 flex-1 break-words'>
                        {item.name}
                      </span>
                      <span className='shrink-0 text-muted-foreground'>
                        {item.memberCount.toLocaleString('pt-BR')} contatos
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              {allLists.length > page * LISTS_PAGE ? (
                <Button
                  size='sm'
                  variant='ghost'
                  onClick={() => setPage((value) => value + 1)}
                >
                  Mostrar mais listas
                </Button>
              ) : null}
              {!lists.isLoading && allLists.length === 0 ? (
                <p className='text-muted-foreground text-xs'>
                  Você ainda não tem listas de contatos.
                </p>
              ) : null}
              <Link
                href={`/${slug}/crm/mailing-lists`}
                target='_blank'
                rel='noreferrer'
                className='font-medium text-primary text-xs underline-offset-4 hover:underline'
              >
                Criar lista nova
              </Link>
              <p className='text-muted-foreground text-xs'>
                Abre em outra aba. Ao voltar, a lista nova aparece aqui.
              </p>
            </PhaseBody>
          ) : null}

          {step === 'summary' ? (
            <SummaryPhase
              workspaceId={workspaceId}
              choices={choices}
              templateName={
                emailTemplates.find((item) => item.id === choices.emailTemplateId)
                  ?.name
              }
              whatsappName={connection?.templates.find(
                (item) => item.id === choices.whatsappTemplateId,
              )?.name}
              listNames={listNames.map((item) => item.name)}
              destinationLabel={destinationLabel}
              contacts={contacts}
              onName={(name) => update({ name })}
              slug={slug}
              draftId={draftId}
            />
          ) : null}

          {error ? (
            <p role='alert' className='text-destructive text-xs'>
              {error}
            </p>
          ) : null}

          <footer className='flex flex-wrap items-center justify-between gap-2'>
            <Button
              size='sm'
              variant='ghost'
              onClick={back}
              disabled={position === 0 || busy}
              aria-label='Voltar para a fase anterior'
            >
              Voltar
            </Button>
            {step === 'format' ? (
              <Button
                size='sm'
                disabled={busy || (!choices.email && !choices.whatsapp)}
                onClick={saveFormat}
              >
                Avançar
              </Button>
            ) : null}
            {step === 'whatsapp' ? (
              <Button
                size='sm'
                disabled={
                  busy ||
                  !chosenTemplate ||
                  !variablesComplete(chosenTemplate, choices.whatsappVariables)
                }
                onClick={saveWhatsapp}
              >
                Avançar
              </Button>
            ) : null}
            {step === 'email' ? (
              <Button
                size='sm'
                disabled={
                  busy || !choices.emailTemplateId || !choices.subject.trim()
                }
                onClick={saveEmail}
              >
                Avançar
              </Button>
            ) : null}
            {step === 'link' ? (
              <Button
                size='sm'
                disabled={
                  busy ||
                  !destinationValid(
                    choices.destination,
                    !choices.email &&
                      variablesUseLink(choices.whatsappVariables),
                  )
                }
                onClick={saveLink}
              >
                Avançar
              </Button>
            ) : null}
            {step === 'sending' ? (
              <Button
                size='sm'
                disabled={
                  busy ||
                  !choices.legalBasis ||
                  (choices.email && !EMAIL_SHAPE.test(choices.emailFrom.trim()))
                }
                onClick={saveSending}
              >
                Avançar
              </Button>
            ) : null}
            {step === 'lists' ? (
              <Button
                size='sm'
                disabled={busy || choices.listIds.length === 0}
                onClick={saveLists}
              >
                Avançar
              </Button>
            ) : null}
            {step === 'summary' ? (
              <Button
                size='sm'
                disabled={busy || !choices.name.trim()}
                onClick={finish}
              >
                Criar rascunho
              </Button>
            ) : null}
          </footer>
        </>
      )}
    </section>
  )
}

function FormatOption({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (value: boolean) => void
}) {
  const id = useId()
  return (
    <label
      htmlFor={id}
      className='flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm'
    >
      <Checkbox
        id={id}
        aria-label={label}
        checked={checked}
        onCheckedChange={(value) => onChange(Boolean(value))}
      />
      {label}
    </label>
  )
}

function EmailPhase({
  workspaceId,
  templates,
  templateId,
  subject,
  onTemplate,
  onSubject,
}: {
  workspaceId: string
  templates: { id: string; name: string; subject: string }[]
  templateId: string | null
  subject: string
  onTemplate: (templateId: string, subject: string) => void
  onSubject: (subject: string) => void
}) {
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const asked = useRef<string | null>(null)

  useEffect(() => {
    if (!templateId || asked.current === templateId) return
    asked.current = templateId
    setLoading(true)
    suggestCrmCampaignCopy(workspaceId, { kind: 'subject', templateId })
      .then((result) => setSuggestions(result.options))
      .catch(() => setSuggestions([]))
      .finally(() => setLoading(false))
  }, [templateId, workspaceId])

  return (
    <PhaseBody>
      <ul
        aria-label='Templates de e-mail'
        className='grid max-h-72 grid-cols-2 gap-2 overflow-y-auto pr-1'
      >
        {templates.map((template) => {
          const selected = template.id === templateId
          return (
            <li key={template.id} className='min-w-0'>
              <button
                type='button'
                aria-pressed={selected}
                aria-label={`Template de e-mail ${template.name}`}
                onClick={() => onTemplate(template.id, template.subject)}
                className={cn(
                  'w-full min-w-0 space-y-1 rounded-lg border p-1.5 text-left text-xs',
                  selected
                    ? 'border-primary bg-primary/5'
                    : 'border-border hover:bg-muted/50',
                )}
              >
                <EmailTemplateThumbnail
                  workspaceId={workspaceId}
                  templateId={template.id}
                  name={template.name}
                />
                <span className='block truncate font-medium'>
                  {template.name}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      {templates.length === 0 ? (
        <p className='text-muted-foreground text-xs'>
          Você ainda não tem templates de e-mail.
        </p>
      ) : null}
      {templateId ? (
        <div className='space-y-1.5'>
          <p className='text-muted-foreground text-xs'>
            {loading ? 'A IA está sugerindo assuntos…' : 'Assunto do e-mail'}
          </p>
          <div className='flex flex-wrap gap-1.5'>
            {suggestions.map((option) => (
              <Button
                key={option}
                size='sm'
                variant={option === subject ? 'default' : 'outline'}
                className='h-auto max-w-full whitespace-normal text-left'
                aria-label={`Assunto: ${option}`}
                onClick={() => onSubject(option)}
              >
                {option}
              </Button>
            ))}
          </div>
          <Input
            aria-label='Editar o assunto'
            value={subject}
            maxLength={200}
            onChange={(event) => onSubject(event.target.value)}
          />
        </div>
      ) : null}
    </PhaseBody>
  )
}

function SummaryPhase({
  workspaceId,
  choices,
  templateName,
  whatsappName,
  listNames,
  destinationLabel,
  contacts,
  onName,
  slug,
  draftId,
}: {
  workspaceId: string
  choices: Choices
  templateName?: string
  whatsappName?: string
  listNames: string[]
  destinationLabel?: string
  contacts: number
  onName: (name: string) => void
  slug: string
  draftId: string | null
}) {
  const nameId = useId()
  const [loading, setLoading] = useState(false)
  const asked = useRef(false)
  const channels = [
    choices.email ? 'E-mail' : null,
    choices.whatsapp ? 'WhatsApp' : null,
  ]
    .filter(Boolean)
    .join(' e ')

  useEffect(() => {
    if (asked.current || choices.name) return
    asked.current = true
    setLoading(true)
    suggestCrmCampaignCopy(workspaceId, {
      kind: 'name',
      templateId: choices.emailTemplateId ?? undefined,
      context: `Canais: ${channels}. Listas: ${listNames.join(', ')}`.slice(
        0,
        500,
      ),
    })
      .then((result) => {
        if (result.options[0]) onName(result.options[0])
      })
      .catch(() => undefined)
      .finally(() => setLoading(false))
  }, [workspaceId, choices.name, choices.emailTemplateId, channels, listNames, onName])

  const rows: [string, string | undefined][] = [
    ['Formato', channels],
    ['Template WhatsApp', whatsappName],
    ['Template de e-mail', templateName],
    ['Assunto', choices.subject],
    ['Remetente', choices.email ? choices.emailFrom : undefined],
    ['Link', destinationLabel],
    [
      'Base legal',
      choices.legalBasis ? LEGAL_BASIS_LABEL[choices.legalBasis] : undefined,
    ],
    ['Listas', listNames.join(', ')],
    ['Contatos', contacts.toLocaleString('pt-BR')],
  ]

  return (
    <PhaseBody>
      <label htmlFor={nameId} className='block space-y-1 text-xs'>
        <span className='text-muted-foreground'>
          {loading ? 'A IA está sugerindo um nome…' : 'Nome da campanha'}
        </span>
        <Input
          id={nameId}
          aria-label='Nome da campanha'
          value={choices.name}
          maxLength={120}
          onChange={(event) => onName(event.target.value)}
        />
      </label>
      <dl className='divide-y divide-border/60 rounded-lg bg-muted/50 text-xs'>
        {rows
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div
              key={label}
              className='grid gap-0.5 px-3 py-2 sm:grid-cols-[minmax(0,9rem)_1fr] sm:gap-3'
            >
              <dt className='text-muted-foreground'>{label}</dt>
              <dd className='min-w-0 break-words font-medium'>{value}</dd>
            </div>
          ))}
      </dl>
      <p className='text-muted-foreground text-xs leading-relaxed'>
        Só cria o rascunho: nada é enviado. O disparo é outro passo, com a sua
        confirmação na tela.{' '}
        {draftId ? (
          <Link
            href={`/${slug}/crm/campaigns/${draftId}`}
            className='text-primary underline-offset-4 hover:underline'
          >
            Abrir a campanha
          </Link>
        ) : null}
      </p>
    </PhaseBody>
  )
}

function describeDestination(
  destination: Destination,
  options: CrmCampaignOptionsDTO | undefined,
): string | undefined {
  if (destination.type === 'FORM') {
    const form = options?.forms.find((item) => item.id === destination.formId)
    return form ? `Formulário ${form.name}` : 'Formulário'
  }
  if (destination.type === 'SITE_PAGE') {
    const site = options?.sites.find((item) => item.id === destination.siteId)
    const page = site?.pages.find((item) => item.id === destination.sitePageId)
    return site ? `${site.name}${page ? `, ${page.title}` : ''}` : 'Site'
  }
  if (destination.type === 'EXTERNAL_URL') return destination.externalUrl.trim()
  return undefined
}

const SELECT_CLASS =
  'h-9 w-full rounded-md border border-input bg-background px-2 text-sm'

function VariablesPhase({
  template,
  variables,
  customFields,
  onChange,
}: {
  template: CrmCampaignWhatsAppTemplateOptionDTO
  variables: CrmCampaignWhatsAppVariablesDTO
  customFields: CrmCampaignCustomFieldOptionDTO[]
  onChange: (variables: CrmCampaignWhatsAppVariablesDTO) => void
}) {
  const slots = variableSlots(template)
  if (slots.length === 0) return null
  const items = [...BASE_SOURCE_ITEMS, ...customFieldItems(customFields)]
  return (
    <div className='space-y-2 rounded-lg border border-border p-2.5'>
      <p className='font-medium text-xs'>Variáveis do template</p>
      <p className='text-muted-foreground text-xs'>
        Escolha de onde sai cada valor. O botão de link usa o código do link.
      </p>
      {slots.map((slot) => {
        const current = variables[slot.group][slot.key]
        const set = (value: NonNullable<typeof current>) =>
          onChange({
            ...variables,
            [slot.group]: { ...variables[slot.group], [slot.key]: value },
          })
        return (
          <div key={`${slot.group}-${slot.key}`} className='space-y-1 text-xs'>
            <span className='text-muted-foreground'>{slot.label}</span>
            <select
              aria-label={`Valor de ${slot.label}`}
              className={SELECT_CLASS}
              value={sourceSelectValue(current) ?? ''}
              onChange={(event) =>
                event.target.value
                  ? set(sourceFromSelectValue(event.target.value))
                  : undefined
              }
            >
              <option value=''>Preencher com…</option>
              {items.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
            {current?.source === 'static' ? (
              <Input
                aria-label={`Texto de ${slot.label}`}
                value={current.value ?? ''}
                onChange={(event) =>
                  set({ source: 'static', value: event.target.value })
                }
              />
            ) : null}
          </div>
        )
      })}
    </div>
  )
}

const DESTINATION_LABEL: Record<CrmCampaignDestinationTypeDTO, string> = {
  FORM: 'Formulário',
  SITE_PAGE: 'Página de um site',
  EXTERNAL_URL: 'Link externo',
}

function LinkPhase({
  options,
  destination,
  required,
  onChange,
}: {
  options: CrmCampaignOptionsDTO | undefined
  destination: Destination
  required: boolean
  onChange: (destination: Destination) => void
}) {
  const forms = (options?.forms ?? []).filter((item) => item.published)
  const sites = (options?.sites ?? []).filter((item) => item.published)
  const site = sites.find((item) => item.id === destination.siteId)
  const utmInvalid =
    destination.utmMedium.trim() !== '' &&
    !UTM_SHAPE.test(destination.utmMedium.trim())
  return (
    <PhaseBody>
      <p className='text-muted-foreground text-xs'>
        {required
          ? 'O template usa o link da campanha: escolha para onde ele leva.'
          : 'Para onde o botão do e-mail leva. Sem destino, a campanha sai só como aviso.'}
      </p>
      <select
        aria-label='Destino do link'
        className={SELECT_CLASS}
        value={destination.type}
        onChange={(event) =>
          onChange({
            ...NO_DESTINATION,
            utmMedium: destination.utmMedium,
            type: event.target.value as Destination['type'],
          })
        }
      >
        <option value=''>{required ? 'Escolha o destino' : 'Sem link'}</option>
        {(
          Object.keys(DESTINATION_LABEL) as CrmCampaignDestinationTypeDTO[]
        ).map((value) => (
          <option key={value} value={value}>
            {DESTINATION_LABEL[value]}
          </option>
        ))}
      </select>
      {destination.type === 'FORM' ? (
        <select
          aria-label='Formulário de destino'
          className={SELECT_CLASS}
          value={destination.formId}
          onChange={(event) =>
            onChange({ ...destination, formId: event.target.value })
          }
        >
          <option value=''>Escolha o formulário</option>
          {forms.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      ) : null}
      {destination.type === 'SITE_PAGE' ? (
        <>
          <select
            aria-label='Site de destino'
            className={SELECT_CLASS}
            value={destination.siteId}
            onChange={(event) =>
              onChange({
                ...destination,
                siteId: event.target.value,
                sitePageId: '',
              })
            }
          >
            <option value=''>Escolha o site</option>
            {sites.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
          {site ? (
            <select
              aria-label='Página de destino'
              className={SELECT_CLASS}
              value={destination.sitePageId}
              onChange={(event) =>
                onChange({ ...destination, sitePageId: event.target.value })
              }
            >
              <option value=''>Escolha a página</option>
              {site.pages.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
            </select>
          ) : null}
        </>
      ) : null}
      {destination.type === 'EXTERNAL_URL' ? (
        <Input
          aria-label='Link externo'
          placeholder='https://…'
          value={destination.externalUrl}
          onChange={(event) =>
            onChange({ ...destination, externalUrl: event.target.value })
          }
        />
      ) : null}
      {destination.type === 'EXTERNAL_URL' &&
      destination.externalUrl.trim() !== '' &&
      !HTTP_URL.test(destination.externalUrl.trim()) ? (
        <p role='alert' className='text-destructive text-xs'>
          Informe um link que comece com http:// ou https://.
        </p>
      ) : null}
      {destination.type !== '' ? (
        <label className='block space-y-1 text-xs'>
          <span className='text-muted-foreground'>
            Origem nos relatórios (opcional)
          </span>
          <Input
            aria-label='Origem do link (utm)'
            value={destination.utmMedium}
            maxLength={60}
            onChange={(event) =>
              onChange({ ...destination, utmMedium: event.target.value })
            }
          />
          {utmInvalid ? (
            <span role='alert' className='text-destructive'>
              Use letras, números, "-" ou "_".
            </span>
          ) : null}
        </label>
      ) : null}
    </PhaseBody>
  )
}
