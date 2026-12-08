import { Prisma } from '@prisma/client'
import { logger } from '@/lib/axiom/logger'
import { databaseError, notFound } from '@/src/errors'
import { csvDocument } from '@/src/lib/csv-writer'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { assertModuleMember } from '@/src/services/authz'
import { resolveTimelineActor } from './context'
import { formatDateTimeSp } from './diff'
import { CATEGORY_LABELS, ORIGIN_LABELS } from './labels'
import { decodeCursor } from './merge'
import { resolveScope } from './scope'
import {
  buildTimelinePage,
  type TimelineEntryDTO,
  type TimelineListOptions,
  type TimelinePageDTO,
} from './timeline'
import type {
  TimelineCategory,
  TimelineEntityType,
  TimelineJson,
  TimelineOrigin,
  TimelineRef,
} from './types'

/** Permission resource of each timeline: the same as the record's own module. */
const ENTITY_RESOURCE: Record<TimelineEntityType, string> = {
  LEAD: 'leads',
  PERSON: 'people',
  COMPANY: 'companies',
  CUSTOMER: 'companies',
  OPPORTUNITY: 'opportunities',
}

export interface TimelineEntity {
  type: TimelineEntityType
  id: string
}

export interface RecordTimelineInput {
  workspaceId: string
  entity: TimelineEntity
  category: TimelineCategory
  action: string
  summary: string
  occurredAt?: Date
  actorId?: string | null
  actorLabel?: string
  origin?: TimelineOrigin
  source?: string | null
  before?: TimelineJson | null
  after?: TimelineJson | null
  related?: TimelineRef[]
  /** With `refId`: the same fact recorded twice is stored once. */
  refType?: string
  refId?: string
}

const EXPORT_PAGE = 100
const EXPORT_MAX_PAGES = 50

async function authorize(
  actorId: string,
  workspaceId: string,
  type: TimelineEntityType,
) {
  return assertModuleMember(actorId, workspaceId, 'CRM', {
    resource: ENTITY_RESOURCE[type],
    action: 'VIEW',
  })
}

export const CrmTimelineService = {
  /**
   * One page of the record's history, newest first: every source merged with
   * the event table. Same module access as the record itself.
   */
  async list(
    actorId: string,
    workspaceId: string,
    entity: TimelineEntity,
    options: Omit<TimelineListOptions, 'cursor'> & {
      cursor?: string | null
    } = {},
  ): Promise<Result<TimelinePageDTO>> {
    const access = await authorize(actorId, workspaceId, entity.type)
    if (!access.ok) return access

    const scope = await resolveScope(
      prisma,
      workspaceId,
      entity.type,
      entity.id,
    )
    if (!scope) return err(notFound('Registro'))

    return ok(
      await buildTimelinePage(prisma, scope, {
        ...options,
        cursor: decodeCursor(options.cursor),
      }),
    )
  },

  /** CSV of the (filtered) history, up to 5,000 lines. */
  async exportCsv(
    actorId: string,
    workspaceId: string,
    entity: TimelineEntity,
    options: Omit<TimelineListOptions, 'cursor' | 'limit'> = {},
  ): Promise<Result<string>> {
    const access = await authorize(actorId, workspaceId, entity.type)
    if (!access.ok) return access

    const scope = await resolveScope(
      prisma,
      workspaceId,
      entity.type,
      entity.id,
    )
    if (!scope) return err(notFound('Registro'))

    const items: TimelineEntryDTO[] = []
    let cursor: string | null = null
    for (let page = 0; page < EXPORT_MAX_PAGES; page++) {
      const result: TimelinePageDTO = await buildTimelinePage(prisma, scope, {
        ...options,
        limit: EXPORT_PAGE,
        cursor: decodeCursor(cursor),
      })
      items.push(...result.items)
      cursor = result.nextCursor
      if (!cursor) break
    }
    return ok(timelineCsv(items))
  },

  /**
   * Records a fact no source table keeps (explicit writers: a workflow that
   * reverts something, an import). Never throws: a timeline failure must not
   * fail the write it describes.
   */
  async record(input: RecordTimelineInput): Promise<void> {
    try {
      const actor = resolveTimelineActor()
      const origin = input.origin ?? actor.origin
      await prisma.crmTimelineEvent.createMany({
        data: [
          {
            workspaceId: input.workspaceId,
            entityType: input.entity.type,
            entityId: input.entity.id,
            relatedEntities: (input.related ?? []) as never,
            category: input.category,
            action: input.action,
            summary: input.summary,
            occurredAt: input.occurredAt ?? new Date(),
            actorId:
              input.actorId === undefined ? actor.actorId : input.actorId,
            actorLabel: input.actorLabel ?? actor.actorLabel,
            origin,
            source: input.source ?? actor.source,
            before: (input.before ?? undefined) as never,
            after: (input.after ?? undefined) as never,
            refType: input.refType ?? null,
            refId: input.refId ?? null,
            requestId: actor.requestId,
          },
        ],
        skipDuplicates: true,
      })
    } catch (error) {
      logger.warn('crm_timeline.record_failed', {
        action: input.action,
        reason: error instanceof Error ? error.message : String(error),
      })
    }
  },

  /**
   * LGPD erasure of a data subject: the rows stay (the history exists), but
   * what identifies the person is wiped. Call it from the erasure flow of the
   * record; deleting a record never deletes its timeline.
   */
  async anonymize(
    workspaceId: string,
    entity: TimelineEntity,
  ): Promise<Result<{ count: number }>> {
    try {
      const result = await prisma.crmTimelineEvent.updateMany({
        where: {
          workspaceId,
          entityType: entity.type,
          entityId: entity.id,
          anonymizedAt: null,
        },
        data: {
          summary: null,
          before: Prisma.DbNull,
          after: Prisma.DbNull,
          relatedEntities: [],
          actorLabel: 'Anonimizado',
          anonymizedAt: new Date(),
        },
      })
      return ok({ count: result.count })
    } catch (error) {
      logger.error('crm_timeline.anonymize_failed', {
        reason: error instanceof Error ? error.message : String(error),
      })
      return err(databaseError('Falha ao anonimizar a linha do tempo'))
    }
  },
}

export function timelineCsv(items: TimelineEntryDTO[]): string {
  return csvDocument(
    [
      'Data e hora (America/Sao_Paulo)',
      'Categoria',
      'Ação',
      'Responsável',
      'Origem',
      'Canal',
      'Resumo',
      'Antes',
      'Depois',
    ],
    items.map((item) => [
      formatDateTimeSp(new Date(item.occurredAt)),
      CATEGORY_LABELS[item.category],
      item.action,
      item.actor.label,
      ORIGIN_LABELS[item.origin],
      item.channel,
      item.summary,
      item.diff.map((d) => `${d.label}: ${d.before}`).join('; '),
      item.diff.map((d) => `${d.label}: ${d.after}`).join('; '),
    ]),
  )
}
