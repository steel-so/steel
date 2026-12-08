'use client'

import { Download01Icon } from '@hugeicons-pro/core-stroke-rounded'
import { useMemo, useState } from 'react'
import { SteelIcon } from '@/components/icon/icon'
import { cn } from '@/lib/utils'
import {
  type CrmTimelineEntity,
  type CrmTimelineFilters,
  crmTimelineUrl,
  useCrmHistoryTimeline,
} from '@/src/hooks/use-crm-history-timeline'
import { formatDateTimeSp } from '@/src/lib/crm-timeline/diff'
import { CATEGORY_LABELS } from '@/src/lib/crm-timeline/labels'
import type { TimelineEntryDTO } from '@/src/lib/crm-timeline/timeline'
import {
  TIMELINE_CATEGORIES,
  type TimelineCategory,
} from '@/src/lib/crm-timeline/types'
import { CATEGORY_ICONS, CATEGORY_TONES } from './timeline-meta'

const ACTOR_OPTIONS = [
  { value: '', label: 'Todos os responsáveis' },
  { value: 'automation', label: 'Automações' },
  { value: 'ai', label: 'IA' },
  { value: 'system', label: 'Sistema' },
  { value: 'api', label: 'API' },
  { value: 'import', label: 'Importações' },
]

/** Before → after of one entry, field by field. */
export function TimelineDiff({ item }: { item: TimelineEntryDTO }) {
  if (item.diff.length === 0 && !item.snippet) return null
  return (
    <div
      data-testid='timeline-diff'
      className='mt-2 space-y-1 rounded-md border bg-muted/40 p-2 text-xs'
    >
      {item.diff.map((row) => (
        <div key={row.label} className='flex flex-wrap items-baseline gap-1'>
          <span className='font-medium'>{row.label}:</span>
          <span className='text-muted-foreground line-through'>
            {row.before}
          </span>
          <span aria-hidden>→</span>
          <span className='font-medium'>{row.after}</span>
        </div>
      ))}
      {item.snippet ? (
        <p className='text-muted-foreground italic'>“{item.snippet}”</p>
      ) : null}
    </div>
  )
}

function TimelineRow({
  item,
  workspaceSlug,
}: {
  item: TimelineEntryDTO
  workspaceSlug?: string
}) {
  const [open, setOpen] = useState(false)
  const expandable = item.diff.length > 0 || Boolean(item.snippet)
  const conversationHref =
    item.link?.type === 'CONVERSATION' && workspaceSlug
      ? `/${workspaceSlug}/zap?conversation=${item.link.id}`
      : null

  return (
    <li
      data-testid='timeline-entry'
      data-category={item.category}
      className='relative flex gap-3'
    >
      <span
        className={cn(
          'mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-muted',
          CATEGORY_TONES[item.category],
        )}
        title={CATEGORY_LABELS[item.category]}
      >
        <SteelIcon icon={CATEGORY_ICONS[item.category]} className='size-4' />
      </span>
      <div className='min-w-0 flex-1'>
        <p className='font-medium text-sm'>{item.summary}</p>
        <p className='text-muted-foreground text-xs'>
          {formatDateTimeSp(new Date(item.occurredAt))} · {item.actor.label} ·{' '}
          {item.channel}
        </p>
        {conversationHref ? (
          <a href={conversationHref} className='text-primary text-xs underline'>
            Abrir conversa
          </a>
        ) : null}
        {expandable ? (
          <button
            type='button'
            className='ml-0 block text-primary text-xs underline'
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? 'Ocultar detalhes' : 'Ver detalhes'}
          </button>
        ) : null}
        {open ? <TimelineDiff item={item} /> : null}
      </div>
    </li>
  )
}

/**
 * Histórico completo de um registro (lead, pessoa, empresa, oportunidade ou
 * cliente): 14 categorias, filtros por categoria, período e responsável, e
 * o antes/depois de cada alteração. Datas em America/Sao_Paulo.
 */
export function CrmTimeline({
  workspaceId,
  entity,
  workspaceSlug,
  className,
}: {
  workspaceId: string
  entity: CrmTimelineEntity
  workspaceSlug?: string
  className?: string
}) {
  const [categories, setCategories] = useState<TimelineCategory[]>([])
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [actor, setActor] = useState('')

  const filters = useMemo<CrmTimelineFilters>(
    () => ({
      categories,
      from: from || undefined,
      to: to || undefined,
      actor: actor || undefined,
    }),
    [categories, from, to, actor],
  )
  const query = useCrmHistoryTimeline(workspaceId, entity, filters)
  const items = query.data?.pages.flatMap((page) => page?.items ?? []) ?? []

  const toggle = (category: TimelineCategory) =>
    setCategories((current) =>
      current.includes(category)
        ? current.filter((c) => c !== category)
        : [...current, category],
    )

  return (
    <section
      data-testid='crm-timeline'
      className={cn('flex flex-col gap-3', className)}
    >
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <h3 className='font-heading font-semibold text-sm'>Histórico</h3>
        <a
          href={crmTimelineUrl(workspaceId, entity, filters, { format: 'csv' })}
          className='inline-flex items-center gap-1 text-primary text-xs underline'
          download
        >
          <SteelIcon icon={Download01Icon} className='size-3.5' />
          Exportar CSV
        </a>
      </div>

      <fieldset
        className='flex flex-wrap gap-1.5 min-w-0 border-0 p-0 m-0'
        aria-label='Categorias'
      >
        {TIMELINE_CATEGORIES.map((category) => {
          const active = categories.includes(category)
          return (
            <button
              key={category}
              type='button'
              data-testid={`timeline-chip-${category}`}
              aria-pressed={active}
              onClick={() => toggle(category)}
              className={cn(
                'rounded-full border px-2.5 py-0.5 text-xs transition-colors',
                active
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:bg-muted',
              )}
            >
              {CATEGORY_LABELS[category]}
            </button>
          )
        })}
      </fieldset>

      <div className='flex flex-wrap items-end gap-2 text-xs'>
        <label className='flex flex-col gap-0.5'>
          De
          <input
            type='date'
            aria-label='De'
            value={from}
            max={to || undefined}
            onChange={(e) => setFrom(e.target.value)}
            className='rounded-md border bg-background px-2 py-1'
          />
        </label>
        <label className='flex flex-col gap-0.5'>
          Até
          <input
            type='date'
            aria-label='Até'
            value={to}
            min={from || undefined}
            onChange={(e) => setTo(e.target.value)}
            className='rounded-md border bg-background px-2 py-1'
          />
        </label>
        <label className='flex flex-col gap-0.5'>
          Responsável
          <select
            aria-label='Responsável'
            value={actor}
            onChange={(e) => setActor(e.target.value)}
            className='rounded-md border bg-background px-2 py-1'
          >
            {ACTOR_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {query.isLoading ? (
        <p className='text-muted-foreground text-sm'>Carregando…</p>
      ) : query.isError ? (
        <p className='text-destructive text-sm'>
          Não foi possível carregar o histórico.
        </p>
      ) : items.length === 0 ? (
        <p className='text-muted-foreground text-sm'>
          Nenhum evento no histórico com esses filtros.
        </p>
      ) : (
        <ol className='space-y-4'>
          {items.map((item) => (
            <TimelineRow
              key={item.id}
              item={item}
              workspaceSlug={workspaceSlug}
            />
          ))}
        </ol>
      )}

      {query.hasNextPage ? (
        <button
          type='button'
          disabled={query.isFetchingNextPage}
          onClick={() => query.fetchNextPage()}
          className='self-start rounded-md border px-3 py-1 text-xs hover:bg-muted'
        >
          {query.isFetchingNextPage ? 'Carregando…' : 'Carregar mais'}
        </button>
      ) : null}
    </section>
  )
}
