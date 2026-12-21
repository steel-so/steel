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
import type { CrmCampaignDetailDTO } from '@/types/crm-campaign'
import { useSteelAiWorkspace } from './steel-ai-context'

/**
 * Guided campaign card (ADR 0085, amends 0080): one card, five phases. Format,
 * WhatsApp template, e-mail template and subject, lists, summary. Every phase
 * is saved into the DRAFT campaign (so a refresh reopens where it stopped) and
 * nothing is ever sent or scheduled here: launching stays a separate,
 * confirmed step (ADR 0077/0078).
 */

type Step = 'format' | 'whatsapp' | 'email' | 'lists' | 'summary'

const STEP_TITLE: Record<Step, string> = {
  format: 'Formato da campanha',
  whatsapp: 'Template do WhatsApp',
  email: 'Template do e-mail',
  lists: 'Listas de contatos',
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

interface Choices {
  email: boolean
  whatsapp: boolean
  connectionId: string | null
  whatsappTemplateId: string | null
  emailTemplateId: string | null
  subject: string
  listIds: string[]
  name: string
}

const EMPTY: Choices = {
  email: false,
  whatsapp: false,
  connectionId: null,
  whatsappTemplateId: null,
  emailTemplateId: null,
  subject: '',
  listIds: [],
  name: '',
}

function fromDraft(draft: CrmCampaignDetailDTO): Choices {
  return {
    email: draft.emailEnabled,
    whatsapp: draft.whatsappEnabled,
    connectionId: draft.whatsappConnectionId,
    whatsappTemplateId: draft.whatsappTemplateId,
    emailTemplateId: draft.emailTemplateId,
    subject: draft.emailSubject ?? '',
    listIds: draft.audience.mailingListIds,
    name: draft.name === PLACEHOLDER_NAME ? '' : draft.name,
  }
}

function stepsOf(choices: Choices): Step[] {
  return [
    'format',
    ...(choices.whatsapp ? (['whatsapp'] as const) : []),
    ...(choices.email ? (['email'] as const) : []),
    'lists',
    'summary',
  ]
}

/** First phase that still lacks an answer (where a reopened card resumes). */
function firstIncomplete(choices: Choices): Step {
  if (!choices.email && !choices.whatsapp) return 'format'
  if (choices.whatsapp && !choices.whatsappTemplateId) return 'whatsapp'
  if (choices.email && !(choices.emailTemplateId && choices.subject)) {
    return 'email'
  }
  if (choices.listIds.length === 0) return 'lists'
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

  const saveLists = () =>
    save(
      {
        audience: {
          mailingListIds: choices.listIds,
          allPeople: false,
          leadStages: [],
        },
      },
      'summary',
    )

  const finish = async () => {
    const name = choices.name.trim()
    if (!name) return
    if (await save({ name })) {
      writeStoredId(workspaceId, null)
      setCreated(true)
    }
  }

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
          agendado.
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
                disabled={busy || !choices.whatsappTemplateId}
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
        Só cria o rascunho: nada é enviado. Remetente e base legal você define
        na tela da campanha.{' '}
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
