'use client'

import {
  Alert02Icon,
  LinkSquare02Icon,
  Tick02Icon,
} from '@hugeicons-pro/core-stroke-rounded'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { SteelIcon } from '@/components/icon/icon'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { useCrmApolloImports } from '@/src/hooks/use-crm-apollo'
import type { CrmApolloImportStatusDTO } from '@/types/crm-apollo'
import type { AiCampaignCardDTO } from '@/types/steel-ai'
import { SteelAiCampaignWizard } from './steel-ai-campaign-wizard'
import { useOptionalSteelAiWorkspace } from './steel-ai-context'

/**
 * Chat cards of the campaign tools (ADR 0077/0078): Apollo preview, duplicates
 * and cost estimate, the saved draft and the outcome of the two confirmed
 * steps (import and launch). Only what the server already allows: counts, the
 * masked sample, ids and pt-BR hints. No e-mail, phone or message excerpt.
 */

type Card<K extends AiCampaignCardDTO['kind']> = Extract<
  AiCampaignCardDTO,
  { kind: K }
>

const channelLabel = (card: {
  channel: 'WHATSAPP' | 'EMAIL'
  channels?: ('WHATSAPP' | 'EMAIL')[]
}) =>
  card.channels && card.channels.length > 1
    ? 'E-mail e WhatsApp'
    : CHANNEL_LABEL[card.channel]

const SENIORITY_LABEL: Record<string, string> = {
  owner: 'Proprietário',
  founder: 'Fundador',
  c_suite: 'C-Level',
  partner: 'Sócio',
  director: 'Diretor',
  manager: 'Gerente',
}

const number = (value: number) => value.toLocaleString('pt-BR')

const PHONE_LABEL = { YES: 'Sim', MAYBE: 'Possível', NO: 'Não' } as const

const CHANNEL_LABEL = { WHATSAPP: 'WhatsApp', EMAIL: 'E-mail' } as const

const IMPORT_STATUS: Record<
  CrmApolloImportStatusDTO,
  { label: string; failed?: boolean }
> = {
  QUEUED: { label: 'Na fila' },
  RUNNING: { label: 'Importando' },
  DONE: { label: 'Concluída' },
  FAILED: { label: 'Falhou', failed: true },
  PAUSED_RATE_LIMIT: { label: 'Pausada pelo limite da Apollo' },
}

function Rows({ rows }: { rows: [string, ReactNode][] }) {
  const shown = rows.filter(
    ([, value]) => value !== null && value !== undefined && value !== '',
  )
  if (shown.length === 0) return null
  return (
    <dl className='divide-y divide-border/60 rounded-lg bg-muted/50 text-xs'>
      {shown.map(([label, value]) => (
        <div
          key={label}
          className='grid gap-0.5 px-3 py-2 sm:grid-cols-[minmax(0,10rem)_1fr] sm:gap-3'
        >
          <dt className='text-muted-foreground'>{label}</dt>
          <dd className='min-w-0 break-words font-medium'>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

function Warning({ children }: { children: ReactNode }) {
  return (
    <p
      role='alert'
      className='flex items-start gap-1.5 rounded-lg bg-destructive/10 px-3 py-2 text-destructive text-xs leading-relaxed'
    >
      <SteelIcon
        icon={Alert02Icon}
        strokeWidth={2}
        aria-hidden
        className='mt-px size-3.5 shrink-0'
      />
      <span>{children}</span>
    </p>
  )
}

function Note({ children }: { children: ReactNode }) {
  return (
    <p className='text-muted-foreground text-xs leading-relaxed'>{children}</p>
  )
}

function PreviewBody({ card }: { card: Card<'apollo_preview'> }) {
  return (
    <>
      <p className='text-sm'>
        <span className='font-semibold'>{number(card.totalEntries)}</span>{' '}
        pessoa(s) encontrada(s) no Apollo
        <span className='text-muted-foreground'> · 0 crédito gasto</span>
      </p>
      {card.segmentNotFound ? (
        <Warning>
          O segmento não está no catálogo ativo: o resultado usa só os outros
          filtros.
        </Warning>
      ) : null}
      <Rows
        rows={[
          ['Segmento', card.segment],
          ['Cidades', card.cities.join(', ')],
          ['Porte', card.employeeRanges.join(', ')],
          ['Cargos', card.titles.join(', ')],
          [
            'Senioridade',
            card.seniorities
              .map((value) => SENIORITY_LABEL[value] ?? value)
              .join(', '),
          ],
          ['Palavras-chave', card.keywords.join(', ')],
        ]}
      />
      {card.funnel.length > 1 ? (
        <section aria-label='Funil de filtros' className='space-y-1'>
          <p className='font-medium text-muted-foreground text-xs'>
            Onde a base cai (total depois de cada filtro, 0 crédito)
          </p>
          <ol className='divide-y divide-border/60 rounded-lg bg-muted/50 text-xs'>
            {card.funnel.map((step) => (
              <li
                key={step.label}
                className='flex items-center justify-between gap-3 px-3 py-2'
              >
                <span className='text-muted-foreground'>{step.label}</span>
                <span className='font-medium'>{number(step.totalEntries)}</span>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
      {card.sample.length > 0 ? (
        <Note>
          {number(card.sample.filter((p) => p.alreadyImported).length)} de{' '}
          {number(card.sample.length)} da amostra já foram importados da Apollo
          para o CRM. Totais do site, da API e do modal nunca batem 100%.
        </Note>
      ) : null}
      {card.droppedKeywords.length > 0 ? (
        <Note>
          Palavras-chave fora do catálogo ativo (descartadas):{' '}
          {card.droppedKeywords.join(', ')}.
        </Note>
      ) : null}
      {card.sample.length > 0 ? (
        <section aria-label='Amostra de pessoas' className='space-y-1'>
          <p className='font-medium text-muted-foreground text-xs'>
            Amostra (sobrenomes ocultos; contatos só após importar)
          </p>
          <ul className='divide-y divide-border/60 rounded-lg bg-muted/50 text-xs'>
            {card.sample.map((person, index) => (
              <li
                // The sample has no stable id by design (no Apollo ids).
                key={index}
                className='flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2'
              >
                <span className='min-w-0 flex-1 break-words'>
                  <span className='font-medium'>{person.name}</span>
                  {person.title || person.organizationName ? (
                    <span className='text-muted-foreground'>
                      {' — '}
                      {[person.title, person.organizationName]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  ) : null}
                </span>
                <span className='flex flex-wrap gap-1'>
                  {person.hasEmail ? (
                    <Badge variant='secondary'>Tem e-mail</Badge>
                  ) : null}
                  <Badge variant='secondary'>
                    Celular: {PHONE_LABEL[person.directPhone]}
                  </Badge>
                  {person.alreadyImported ? (
                    <Badge variant='outline'>Já importado</Badge>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  )
}

function DuplicatesBody({ card }: { card: Card<'apollo_duplicates'> }) {
  const { sample, provided } = card
  return (
    <>
      {sample ? (
        <>
          <Rows
            rows={[
              ['Pessoas conferidas', number(sample.checked)],
              ['Novas na amostra', number(sample.new)],
              ['Já importadas do Apollo', number(sample.alreadyImported)],
              [
                'Novas no total (estimativa)',
                sample.estimatedNewTotal === null
                  ? null
                  : number(sample.estimatedNewTotal),
              ],
            ]}
          />
          <Note>
            A conferência é pelo id do Apollo: só detecta quem já foi importado
            de lá. Leads de outra origem (cadastro manual, CSV) não aparecem.
          </Note>
        </>
      ) : null}
      {provided ? (
        <>
          <Rows
            rows={[
              [
                'E-mails que já existem',
                `${number(provided.emails.existing)} de ${number(provided.emails.total)}`,
              ],
              [
                'Telefones que já existem',
                `${number(provided.phones.existing)} de ${number(provided.phones.total)}`,
              ],
              [
                'Domínios que já existem',
                `${number(provided.domains.existing)} de ${number(provided.domains.total)}`,
              ],
              [
                'Valores inválidos',
                provided.invalid > 0 ? number(provided.invalid) : null,
              ],
            ]}
          />
          {provided.notice ? <Note>{provided.notice}</Note> : null}
        </>
      ) : null}
    </>
  )
}

function CostBody({ card }: { card: Card<'apollo_cost'> }) {
  return (
    <>
      <p className='font-medium text-sm'>
        Estimativa de créditos (não é valor exato)
      </p>
      <Rows
        rows={[
          ['Pessoas na importação', number(card.quantity)],
          ['Novos (estimativa)', number(card.estimatedNew)],
          [
            'Teto sem celular',
            `${number(card.credits.maxWithoutPhones)} (novos × 1)`,
          ],
          ['Teto com celular', `${number(card.credits.max)} (novos × 9)`],
          ['Esperado (referência)', number(card.credits.expected)],
          [
            'Saldo Apollo',
            card.balance.known && card.balance.credits !== null
              ? number(card.balance.credits)
              : null,
          ],
        ]}
      />
      {card.balance.known ? null : (
        <Warning>
          Saldo desconhecido: a API do Apollo não informa o saldo. Confira no
          painel da Apollo antes de confirmar.
        </Warning>
      )}
      <Note>
        Pessoas já importadas do Apollo são puladas. Leads de outra origem podem
        ser cobrados de novo. Esta consulta não gasta crédito.
      </Note>
    </>
  )
}

function DraftBody({
  card,
  slug,
}: {
  card: Card<'campaign_draft'>
  slug: string | null
}) {
  return (
    <>
      <Rows
        rows={[
          ['Nome', card.name],
          ['Canal', channelLabel(card)],
          ['Listas no público', number(card.lists)],
        ]}
      />
      {card.issues.length > 0 ? (
        <section aria-label='Pendências do rascunho' className='space-y-1'>
          <p className='font-medium text-xs'>
            Falta para iniciar o disparo ({card.issues.length})
          </p>
          <ul className='list-disc space-y-1 pl-5 text-xs leading-relaxed'>
            {card.issues.map((issue) => (
              <li key={`${issue.message}|${issue.where}`}>
                {issue.message}
                <span className='text-muted-foreground'>
                  {' '}
                  — complete em: {issue.where}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <Note>
          Sem pendências. Iniciar o disparo é outro passo, com confirmação
          própria.
        </Note>
      )}
      {slug ? (
        <CardLink href={`/${slug}/crm/campaigns/${card.campaignId}`}>
          Abrir o rascunho
        </CardLink>
      ) : null}
    </>
  )
}

function CardLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className='inline-flex items-center gap-1 font-medium text-primary text-xs underline-offset-2 hover:underline'
    >
      {children}
      <SteelIcon
        icon={LinkSquare02Icon}
        strokeWidth={2}
        aria-hidden
        className='size-3'
      />
    </Link>
  )
}

function ImportBody({
  card,
  workspaceId,
  slug,
}: {
  card: Card<'apollo_import'>
  workspaceId: string | null
  slug: string | null
}) {
  return (
    <>
      <Rows
        rows={[
          ['Lista', card.listName],
          ['Contatos solicitados', number(card.requested)],
          ['Celulares', card.revealPhones ? 'Revelados' : 'Não revelados'],
          ['Teto de créditos', `${number(card.ceilingCredits)} (estimativa)`],
        ]}
      />
      {workspaceId ? (
        <ImportProgress workspaceId={workspaceId} importId={card.importId} />
      ) : null}
      {slug ? (
        <CardLink href={`/${slug}/crm/mailing-lists`}>Abrir as listas</CardLink>
      ) : null}
    </>
  )
}

/** Live outcome of the import (the worker is the only thing that spends). */
function ImportProgress({
  workspaceId,
  importId,
}: {
  workspaceId: string
  importId: string
}) {
  const imports = useCrmApolloImports(workspaceId)
  const current = imports.data?.find((item) => item.id === importId)
  if (!current) {
    return (
      <p role='status' className='text-muted-foreground text-xs'>
        {imports.isError
          ? 'Não foi possível consultar o andamento agora.'
          : 'Importação solicitada; acompanhando o andamento…'}
      </p>
    )
  }
  const status = IMPORT_STATUS[current.status]
  return (
    <div role='status' className='space-y-1.5'>
      <Rows
        rows={[
          ['Andamento', status.label],
          ['Importados', number(current.createdCount)],
          ['Ignorados', number(current.skippedCount)],
          [
            'Com falha',
            current.failedCount > 0 ? number(current.failedCount) : null,
          ],
          ['Créditos consumidos', number(current.creditsConsumed)],
        ]}
      />
      {status.failed ? (
        <Warning>
          A importação falhou. Confira a lista antes de tentar de novo.
        </Warning>
      ) : null}
    </div>
  )
}

function LaunchBody({
  card,
  slug,
}: {
  card: Card<'campaign_launch'>
  slug: string | null
}) {
  return (
    <>
      <Rows
        rows={[
          ['Campanha', card.name],
          ['Situação', card.status === 'SCHEDULED' ? 'Agendada' : 'Iniciada'],
          ['Destinatários', number(card.messages)],
        ]}
      />
      <Note>O envio segue a janela, o ritmo e o descadastro da campanha.</Note>
      {slug ? (
        <CardLink href={`/${slug}/crm/campaigns/${card.campaignId}`}>
          Acompanhar a campanha
        </CardLink>
      ) : null}
    </>
  )
}

function titleOf(card: AiCampaignCardDTO): string {
  switch (card.kind) {
    case 'apollo_preview':
      return 'Prévia da prospecção no Apollo'
    case 'apollo_duplicates':
      return 'Conferência de duplicados'
    case 'apollo_cost':
      return 'Custo estimado em créditos Apollo'
    case 'apollo_import':
      return 'Importação do Apollo confirmada'
    case 'campaign_draft':
      return card.created
        ? 'Rascunho de campanha criado'
        : 'Rascunho de campanha atualizado'
    case 'campaign_wizard':
      return 'Montar campanha'
    case 'campaign_launch':
      return card.status === 'SCHEDULED'
        ? 'Disparo agendado'
        : 'Disparo iniciado'
  }
}

/**
 * One campaign card. `embedded` drops the frame so it can sit inside the
 * confirmation card once the action ran.
 */
export function SteelAiCampaignCard({
  card,
  embedded = false,
}: {
  card: AiCampaignCardDTO
  embedded?: boolean
}) {
  const workspace = useOptionalSteelAiWorkspace()
  const slug = workspace?.slug ?? null
  if (card.kind === 'campaign_wizard') {
    if (card.expired) {
      return (
        <p
          data-state='expired'
          className='w-full max-w-xl rounded-xl border border-border/80 bg-muted/40 p-3.5 text-muted-foreground text-xs'
        >
          Card da campanha expirado: use o mais recente desta conversa.
        </p>
      )
    }
    return <SteelAiCampaignWizard campaignId={card.campaignId} />
  }
  const title = titleOf(card)
  const done = card.kind === 'apollo_import' || card.kind === 'campaign_launch'
  return (
    <section
      aria-label={title}
      data-kind={card.kind}
      className={cn(
        'space-y-2.5',
        !embedded &&
          'w-full max-w-xl rounded-xl border border-border/80 bg-card p-3.5 text-card-foreground sm:p-4',
        embedded && 'border-border/60 border-t pt-3',
      )}
    >
      <h3 className='flex items-center gap-1.5 font-semibold text-sm leading-snug'>
        {done ? (
          <SteelIcon
            icon={Tick02Icon}
            strokeWidth={2}
            aria-hidden
            className='size-4 shrink-0 text-primary'
          />
        ) : null}
        {title}
      </h3>
      {card.kind === 'apollo_preview' ? <PreviewBody card={card} /> : null}
      {card.kind === 'apollo_duplicates' ? (
        <DuplicatesBody card={card} />
      ) : null}
      {card.kind === 'apollo_cost' ? <CostBody card={card} /> : null}
      {card.kind === 'apollo_import' ? (
        <ImportBody
          card={card}
          workspaceId={workspace?.workspaceId ?? null}
          slug={slug}
        />
      ) : null}
      {card.kind === 'campaign_draft' ? (
        <DraftBody card={card} slug={slug} />
      ) : null}
      {card.kind === 'campaign_launch' ? (
        <LaunchBody card={card} slug={slug} />
      ) : null}
    </section>
  )
}
