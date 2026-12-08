'use client'

import { Cancel01Icon } from '@hugeicons-pro/core-stroke-rounded'
import Link from 'next/link'
import { type ReactNode, useState } from 'react'
import { LeadNewOpportunityDialog } from '@/app/_components/crm/lead-new-opportunity-dialog'
import { OpportunityReopenDialog } from '@/app/_components/crm/opportunity-reopen-dialog'
import { SteelIcon } from '@/components/icon/icon'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Skeleton } from '@/components/ui/skeleton'
import { notify } from '@/lib/notify'
import {
  useCrmLeadLinkOptions,
  useCrmLeadLinks,
  useUpdateCrmLeadLinks,
} from '@/src/hooks/use-crm-lead-links'
import { crmOpportunityLossReasonLabel } from '@/src/lib/crm-opportunity-loss-reason'

const PROPOSAL_STATUS: Record<string, string> = {
  DRAFT: 'Rascunho',
  SENT: 'Enviada',
  VIEWED: 'Visualizada',
  ACCEPTED: 'Aceita',
  REJECTED: 'Recusada',
  EXPIRED: 'Expirada',
}

const brl = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
})

function Group({
  title,
  action,
  children,
}: {
  title: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <div className='flex flex-col gap-1.5'>
      <div className='flex items-center justify-between gap-2'>
        <span className='font-medium text-muted-foreground text-xs uppercase tracking-wide'>
          {title}
        </span>
        {action}
      </div>
      {children}
    </div>
  )
}

function Empty({ children }: { children: ReactNode }) {
  return <p className='text-muted-foreground text-sm'>{children}</p>
}

function Row({
  href,
  children,
  onRemove,
  removeLabel,
  extra,
}: {
  href?: string
  children: ReactNode
  onRemove?: () => void
  removeLabel?: string
  extra?: ReactNode
}) {
  return (
    <li className='flex min-w-0 items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-sm'>
      {href ? (
        <Link href={href} className='min-w-0 flex-1 hover:underline'>
          {children}
        </Link>
      ) : (
        <span className='min-w-0 flex-1'>{children}</span>
      )}
      {extra}
      {onRemove ? (
        <button
          type='button'
          aria-label={removeLabel}
          title={removeLabel}
          onClick={onRemove}
          className='shrink-0 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground'
        >
          <SteelIcon icon={Cancel01Icon} size={14} />
        </button>
      ) : null}
    </li>
  )
}

/** Search-and-pick popover over the workspace's companies or opportunities. */
function Picker({
  workspaceId,
  leadId,
  kind,
  label,
  onPick,
  disabled,
}: {
  workspaceId: string
  leadId: string
  kind: 'company' | 'opportunity'
  label: string
  onPick: (id: string) => void
  disabled: boolean
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const options = useCrmLeadLinkOptions(
    workspaceId,
    leadId,
    kind,
    query.trim(),
    open,
  )
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        disabled={disabled}
        className='rounded-md px-1.5 py-0.5 font-medium text-primary text-xs hover:bg-muted disabled:opacity-50'
      >
        {label}
      </PopoverTrigger>
      <PopoverContent align='end' className='w-80 gap-2 p-2'>
        <Input
          autoFocus
          aria-label='Buscar'
          placeholder='Buscar…'
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <ul className='flex max-h-60 flex-col overflow-y-auto'>
          {options.isLoading ? (
            <li className='p-2 text-muted-foreground text-xs'>Buscando…</li>
          ) : (options.data ?? []).length === 0 ? (
            <li className='p-2 text-muted-foreground text-xs'>
              Nada encontrado.
            </li>
          ) : (
            (options.data ?? []).map((option) => (
              <li key={option.id}>
                <button
                  type='button'
                  className='flex w-full min-w-0 flex-col rounded px-2 py-1.5 text-left text-sm hover:bg-muted'
                  onClick={() => {
                    onPick(option.id)
                    setOpen(false)
                    setQuery('')
                  }}
                >
                  <span className='truncate'>{option.label}</span>
                  {option.hint ? (
                    <span className='truncate text-muted-foreground text-xs'>
                      {option.hint}
                    </span>
                  ) : null}
                </button>
              </li>
            ))
          )}
        </ul>
      </PopoverContent>
    </Popover>
  )
}

/**
 * "Vínculos": everything the lead owns or is connected to — company,
 * person, opportunities, proposals, campaigns, products, notes, score and
 * origin. Company and opportunities can be linked/unlinked here.
 */
export function LeadLinksSection({
  workspaceId,
  slug,
  leadId,
  companyText,
  readOnly,
}: {
  workspaceId: string
  slug: string
  leadId: string
  /** Free-text company the lead came with. */
  companyText: string | null
  readOnly?: boolean
}) {
  const links = useCrmLeadLinks(workspaceId, leadId)
  const update = useUpdateCrmLeadLinks(workspaceId, leadId)
  const crm = `/${slug}/crm`
  const [newOpportunityOpen, setNewOpportunityOpen] = useState(false)
  const [reopening, setReopening] = useState<{
    id: string
    name: string
  } | null>(null)

  function run(change: Parameters<typeof update.mutate>[0], success: string) {
    update.mutate(change, {
      onSuccess: () => notify.success(success),
      onError: (error) => notify.error(error, 'Erro ao atualizar os vínculos'),
    })
  }

  if (links.isLoading) return <Skeleton className='h-32 rounded-xl' />
  const data = links.data
  if (!data) {
    return <Empty>Não foi possível carregar os vínculos deste lead.</Empty>
  }
  const busy = update.isPending

  return (
    <section
      aria-label='Vínculos do lead'
      className='flex flex-col gap-4 rounded-xl border p-4'
    >
      <h3 className='font-medium text-sm'>Vínculos</h3>

      <Group
        title='Empresa'
        action={
          readOnly ? null : (
            <Picker
              workspaceId={workspaceId}
              leadId={leadId}
              kind='company'
              label={data.company ? 'Trocar' : 'Vincular'}
              disabled={busy}
              onPick={(id) => run({ companyId: id }, 'Empresa vinculada')}
            />
          )
        }
      >
        {data.company ? (
          <ul>
            <Row
              href={`${crm}/companies?record=${data.company.id}`}
              onRemove={
                readOnly
                  ? undefined
                  : () => run({ companyId: null }, 'Empresa desvinculada')
              }
              removeLabel='Desvincular empresa'
            >
              {data.company.name}
            </Row>
          </ul>
        ) : (
          <Empty>
            Sem empresa vinculada
            {companyText ? ` — veio escrito como “${companyText}”.` : '.'}
          </Empty>
        )}
      </Group>

      <Group title='Pessoa'>
        {data.person ? (
          <ul>
            <Row href={`${crm}/people?record=${data.person.id}`}>
              {data.person.name}
            </Row>
          </ul>
        ) : (
          <Empty>Ainda não virou pessoa do CRM.</Empty>
        )}
      </Group>

      <Group
        title={`Oportunidades (${data.opportunities.length})`}
        action={
          readOnly ? null : (
            <span className='flex items-center gap-1'>
              <Button
                size='xs'
                variant='outline'
                onClick={() => setNewOpportunityOpen(true)}
              >
                Nova oportunidade
              </Button>
              <Picker
                workspaceId={workspaceId}
                leadId={leadId}
                kind='opportunity'
                label='Vincular'
                disabled={busy}
                onPick={(id) =>
                  run({ addOpportunityId: id }, 'Oportunidade vinculada')
                }
              />
            </span>
          )
        }
      >
        {data.opportunities.length === 0 ? (
          <Empty>Nenhuma oportunidade vinculada.</Empty>
        ) : (
          <ul className='flex flex-col gap-1.5'>
            {data.opportunities.map((opportunity) => (
              <Row
                key={opportunity.id}
                href={`${crm}/opportunities?record=${opportunity.id}`}
                onRemove={
                  readOnly
                    ? undefined
                    : () =>
                        run(
                          { removeOpportunityId: opportunity.id },
                          'Oportunidade desvinculada',
                        )
                }
                removeLabel={`Desvincular ${opportunity.name}`}
                extra={
                  !readOnly && opportunity.stageCategory === 'LOST' ? (
                    <Button
                      size='xs'
                      variant='outline'
                      aria-label={`Reabrir ${opportunity.name}`}
                      onClick={() =>
                        setReopening({
                          id: opportunity.id,
                          name: opportunity.name,
                        })
                      }
                    >
                      Reabrir
                    </Button>
                  ) : null
                }
              >
                <span className='block truncate'>{opportunity.name}</span>
                <span className='block truncate text-muted-foreground text-xs'>
                  {opportunity.productName
                    ? `${opportunity.productName} · `
                    : ''}
                  {opportunity.pipelineName} · {opportunity.stageName}
                  {opportunity.stageCategory === 'LOST' &&
                  opportunity.lossReason
                    ? ` · ${crmOpportunityLossReasonLabel(opportunity.lossReason)}`
                    : ''}
                  {opportunity.amount === null
                    ? ''
                    : ` · ${brl.format(opportunity.amount)}`}
                </span>
              </Row>
            ))}
          </ul>
        )}
      </Group>

      {data.proposals.length > 0 ? (
        <Group title={`Propostas (${data.proposals.length})`}>
          <ul className='flex flex-col gap-1.5'>
            {data.proposals.map((proposal) => (
              <Row key={proposal.id}>
                <span className='flex min-w-0 items-center justify-between gap-2'>
                  <span className='truncate'>{proposal.name}</span>
                  <Badge variant='outline'>
                    {PROPOSAL_STATUS[proposal.status] ?? proposal.status}
                  </Badge>
                </span>
              </Row>
            ))}
          </ul>
        </Group>
      ) : null}

      {data.campaigns.length > 0 ? (
        <Group title={`Campanhas (${data.campaigns.length})`}>
          <ul className='flex flex-col gap-1.5'>
            {data.campaigns.map((campaign) => (
              <Row key={campaign.id} href={`${crm}/campaigns/${campaign.id}`}>
                <span className='flex min-w-0 flex-col gap-0.5'>
                  <span className='flex min-w-0 items-center justify-between gap-2'>
                    <span className='truncate'>Campanha: {campaign.name}</span>
                    {campaign.converted ? (
                      <Badge variant='outline'>Converteu</Badge>
                    ) : null}
                  </span>
                  {campaign.deliveries.length === 0 ? (
                    <span className='text-muted-foreground text-xs'>
                      Ainda não enviada a este lead
                    </span>
                  ) : (
                    campaign.deliveries.map((d) => (
                      <span
                        key={d.channel}
                        className='text-muted-foreground text-xs'
                      >
                        Meio: {d.channel === 'WHATSAPP' ? 'WhatsApp' : 'E-mail'}{' '}
                        · Status: {d.status}
                        {d.at
                          ? ` · ${new Date(d.at).toLocaleString('pt-BR')}`
                          : ''}
                      </span>
                    ))
                  )}
                </span>
              </Row>
            ))}
          </ul>
        </Group>
      ) : null}

      {data.interestProducts.length > 0 ? (
        <Group title='Produtos de interesse'>
          <div className='flex flex-wrap gap-1.5'>
            {data.interestProducts.map((product) => (
              <Badge key={product.id} variant='outline'>
                {product.name}
              </Badge>
            ))}
          </div>
        </Group>
      ) : null}

      <Group title={`Notas (${data.notes.total})`}>
        {data.notes.latest.length === 0 ? (
          <Empty>Nenhuma nota neste lead.</Empty>
        ) : (
          <ul className='flex flex-col gap-1'>
            {data.notes.latest.map((note) => (
              <li key={note.id} className='truncate text-sm'>
                {note.title || 'Nota sem título'}{' '}
                <span className='text-muted-foreground text-xs'>
                  · {new Date(note.createdAt).toLocaleDateString('pt-BR')}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Group>

      <Group title='Origem e pontuação'>
        <dl className='grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm'>
          <dt className='text-muted-foreground'>Pontuação</dt>
          <dd>
            {data.score.total}
            {data.score.events > 0
              ? ` (${data.score.events} regra${data.score.events === 1 ? '' : 's'} aplicada${data.score.events === 1 ? '' : 's'})`
              : ''}
          </dd>
          {data.origin.formName ? (
            <>
              <dt className='text-muted-foreground'>Formulário</dt>
              <dd className='truncate'>{data.origin.formName}</dd>
            </>
          ) : null}
          {data.origin.adHeadline || data.origin.adSourceType ? (
            <>
              <dt className='text-muted-foreground'>Anúncio</dt>
              <dd className='truncate'>
                {data.origin.adHeadline ??
                  (data.origin.adSourceType === 'post'
                    ? 'Publicação'
                    : 'Anúncio')}
              </dd>
            </>
          ) : null}
        </dl>
      </Group>
      <LeadNewOpportunityDialog
        key={`new-${newOpportunityOpen}`}
        workspaceId={workspaceId}
        leadId={leadId}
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
    </section>
  )
}
