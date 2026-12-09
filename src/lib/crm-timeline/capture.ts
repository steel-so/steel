import { Prisma } from '@prisma/client'
import { logger } from '@/lib/axiom/logger'
import { resolveTimelineActor } from './context'
import {
  diffFields,
  type FieldChange,
  formatValue,
  toTimelineJson,
} from './diff'
import type {
  TimelineCategory,
  TimelineEntityType,
  TimelineJson,
  TimelineRef,
} from './types'

type Row = Record<string, unknown>

/** The slice of a Prisma delegate the capture needs. */
interface Delegate {
  findUnique(args: { where: unknown }): Promise<Row | null>
  findMany(args: { where?: unknown; take?: number }): Promise<Row[]>
}

interface CaptureClient {
  crmTimelineEvent: {
    createMany(args: {
      data: unknown[]
      skipDuplicates: boolean
    }): Promise<unknown>
  }
  user: Delegate
  crmPipelineStage: Delegate
  crmPipeline: Delegate
  crmCompany: Delegate
  crmMailingList: Delegate
  crmPerson: Delegate
  crmLead: Delegate
  [model: string]: unknown
}

/** Row shape of `crm_timeline_events` (what `createMany` takes). */
export interface DraftEvent {
  workspaceId: string
  entityType: TimelineEntityType
  entityId: string
  relatedEntities: TimelineRef[]
  category: TimelineCategory
  action: string
  summary: string
  occurredAt: Date
  actorId: string | null
  actorLabel: string
  origin: string
  source: string | null
  before: TimelineJson | null
  after: TimelineJson | null
  refType: string | null
  refId: string | null
  requestId: string | null
}

type Classify = (field: string, after: Row) => TimelineCategory

interface ModelConfig {
  delegate: string
  entityType: TimelineEntityType
  /** Columns whose changes are recorded (anything else is ignored). */
  fields: readonly string[]
  classify?: Classify
  /** Other timelines the same change belongs on (`[type, id]` of the row). */
  fanOut?: (
    row: Row,
    category: TimelineCategory,
  ) => [TimelineEntityType, string][]
}

const str = (value: unknown): string | null =>
  typeof value === 'string' && value ? value : null

/**
 * Fields captured per model. Score and the closing columns of a lead are
 * left out on purpose: their history is read from `CrmLeadScoreEvent`,
 * `CrmLeadReopening` and the lead row, so recording them here would show
 * each fact twice. The lead `stage` is left out for the same reason: its
 * history is read from `CrmLeadStageEvent` (`sources/lead-stage.ts`).
 * `capturedAt`, the origin and the temperature are not recorded either: the
 * first two never change and the last is derived from the signals.
 */
export const CAPTURE_MODELS: Record<string, ModelConfig> = {
  crmLead: {
    delegate: 'crmLead',
    entityType: 'LEAD',
    fields: [
      'name',
      'emails',
      'phones',
      'company',
      'companyId',
      'jobTitle',
      'city',
      'linkedin',
      'source',
      'channel',
      'campaign',
      'state',
      'segment',
      'website',
      'ownerId',
      'convertedPersonId',
      'deletedAt',
    ],
    classify: (field) =>
      field === 'ownerId' ? 'COMMERCIAL_MOVE' : 'PROFILE_CHANGE',
  },
  crmPerson: {
    delegate: 'crmPerson',
    entityType: 'PERSON',
    fields: [
      'name',
      'emails',
      'phones',
      'city',
      'jobTitle',
      'linkedin',
      'companyId',
      'deletedAt',
    ],
  },
  crmCompany: {
    delegate: 'crmCompany',
    entityType: 'COMPANY',
    fields: [
      'name',
      'cnpj',
      'domain',
      'employees',
      'linkedin',
      'address',
      'arr',
      'icp',
      'legalName',
      'tradeName',
      'emails',
      'phones',
      'size',
      'accountOwnerId',
      'deletedAt',
    ],
    classify: (field) =>
      field === 'accountOwnerId' ? 'COMMERCIAL_MOVE' : 'PROFILE_CHANGE',
  },
  crmOpportunity: {
    delegate: 'crmOpportunity',
    entityType: 'OPPORTUNITY',
    fields: [
      'name',
      'amount',
      'probability',
      'closeDate',
      'pipelineId',
      'stageId',
      'companyId',
      'leadId',
      'pointOfContactId',
      'ownerId',
      'productId',
      'lossReason',
      'source',
      'deletedAt',
    ],
    classify: (field) =>
      field === 'stageId' || field === 'ownerId' || field === 'pipelineId'
        ? 'COMMERCIAL_MOVE'
        : 'PROFILE_CHANGE',
    fanOut: (row, category) => {
      const companyId = str(row.companyId)
      return companyId && category !== 'PROFILE_CHANGE'
        ? [['COMPANY', companyId]]
        : []
    },
  },
}

const READABLE_FIELDS = new Set([
  'ownerId',
  'accountOwnerId',
  'stageId',
  'pipelineId',
  'companyId',
])

/** Ids in a change become names, so the diff reads "Maria → João". */
async function readableChanges(
  client: CaptureClient,
  changes: FieldChange[],
): Promise<{ changes: FieldChange[]; stageCategory: Map<string, string> }> {
  const stageCategory = new Map<string, string>()
  const wanted = (fields: string[]) => [
    ...new Set(
      changes
        .filter((c) => fields.includes(c.field))
        .flatMap((c) => [c.before, c.after])
        .filter((v): v is string => typeof v === 'string'),
    ),
  ]
  const lookup = async (
    delegate: Delegate,
    ids: string[],
  ): Promise<Map<string, Row>> =>
    ids.length === 0
      ? new Map()
      : new Map(
          (await delegate.findMany({ where: { id: { in: ids } } })).map((r) => [
            String(r.id),
            r,
          ]),
        )
  const [users, stages, pipelines, companies] = await Promise.all([
    lookup(client.user, wanted(['ownerId', 'accountOwnerId'])),
    lookup(client.crmPipelineStage, wanted(['stageId'])),
    lookup(client.crmPipeline, wanted(['pipelineId'])),
    lookup(client.crmCompany, wanted(['companyId'])),
  ])
  for (const [id, stage] of stages) {
    stageCategory.set(id, String(stage.category ?? 'OPEN'))
  }
  const pick = (field: string, value: TimelineJson): TimelineJson => {
    if (typeof value !== 'string' || !READABLE_FIELDS.has(field)) return value
    const source =
      field === 'stageId'
        ? stages
        : field === 'pipelineId'
          ? pipelines
          : field === 'companyId'
            ? companies
            : users
    const found = source.get(value)
    return found ? String(found.name ?? value) : value
  }
  return {
    stageCategory,
    changes: changes.map((c) => ({
      ...c,
      before: pick(c.field, c.before),
      after: pick(c.field, c.after),
    })),
  }
}

function describeChanges(changes: FieldChange[]): string {
  if (changes.length === 1) {
    const [c] = changes
    return `${c.label}: ${formatValue(c.before)} → ${formatValue(c.after)}`
  }
  return `${changes.length} campos alterados (${changes.map((c) => c.label).join(', ')})`
}

function withReason(summary: string, reason: string | null): string {
  return reason ? `${summary} — motivo: ${reason}` : summary
}

/** Field-level events of one row change, grouped by timeline category. */
export async function buildFieldEvents(
  client: CaptureClient,
  config: ModelConfig,
  before: Row,
  after: Row,
): Promise<DraftEvent[]> {
  const raw = diffFields(before, after, config.fields)
  if (raw.length === 0) return []
  const workspaceId = str(after.workspaceId) ?? str(before.workspaceId)
  const entityId = str(after.id) ?? str(before.id)
  if (!workspaceId || !entityId) return []

  const { changes, stageCategory } = await readableChanges(client, raw)
  const actor = resolveTimelineActor()
  const groups = new Map<TimelineCategory, FieldChange[]>()
  for (const change of changes) {
    let category = config.classify?.(change.field, after) ?? 'PROFILE_CHANGE'
    if (change.field === 'stageId') {
      const target = str(after.stageId)
      const kind = target ? stageCategory.get(target) : undefined
      if (kind === 'WON' || kind === 'LOST') category = 'SALE_WON_LOST'
    }
    if (actor.reverts) category = 'AUTOMATION_REVERTED'
    groups.set(category, [...(groups.get(category) ?? []), change])
  }

  const stamp =
    after.updatedAt instanceof Date ? after.updatedAt.getTime() : Date.now()
  const events: DraftEvent[] = []
  for (const [category, list] of groups) {
    const targets: [TimelineEntityType, string][] = [
      [config.entityType, entityId],
      ...(config.fanOut?.(after, category) ?? []),
    ]
    for (const [entityType, targetId] of targets) {
      const isOwn = targetId === entityId && entityType === config.entityType
      events.push({
        workspaceId,
        entityType,
        entityId: targetId,
        relatedEntities: isOwn
          ? []
          : [{ type: config.entityType, id: entityId }],
        category,
        action:
          category === 'AUTOMATION_REVERTED'
            ? 'field.reverted'
            : 'field.updated',
        summary: withReason(describeChanges(list), actor.reason),
        occurredAt: new Date(),
        actorId: actor.actorId,
        actorLabel: actor.actorLabel,
        origin: actor.origin,
        source: actor.source,
        before: Object.fromEntries(list.map((c) => [c.field, c.before])),
        after: Object.fromEntries(list.map((c) => [c.field, c.after])),
        refType: 'FIELD_CHANGE',
        refId: `${config.delegate}:${entityId}:${stamp}:${category}`,
        requestId: actor.requestId,
      })
      if (actor.reverts && events.length > 0) {
        const last = events[events.length - 1]
        last.relatedEntities = [
          ...last.relatedEntities,
          ...(actor.reverts.ref ? [actor.reverts.ref] : []),
        ]
        last.after = {
          ...(last.after as Record<string, TimelineJson>),
          revertedEvent: `${actor.reverts.refType}:${actor.reverts.refId}`,
        }
      }
    }
  }
  return events
}

async function persist(client: CaptureClient, events: DraftEvent[]) {
  if (events.length === 0) return
  try {
    await client.crmTimelineEvent.createMany({
      data: events.map((event) => ({
        ...event,
        before: event.before ?? undefined,
        after: event.after ?? undefined,
      })),
      skipDuplicates: true,
    })
  } catch (error) {
    logger.warn('crm_timeline.capture_failed', {
      reason: error instanceof Error ? error.message : String(error),
    })
  }
}

function baseEvent(
  workspaceId: string,
  entityType: TimelineEntityType,
  entityId: string,
): Pick<
  DraftEvent,
  | 'workspaceId'
  | 'entityType'
  | 'entityId'
  | 'occurredAt'
  | 'actorId'
  | 'actorLabel'
  | 'origin'
  | 'source'
  | 'requestId'
  | 'relatedEntities'
> {
  const actor = resolveTimelineActor()
  return {
    workspaceId,
    entityType,
    entityId,
    occurredAt: new Date(),
    actorId: actor.actorId,
    actorLabel: actor.actorLabel,
    origin: actor.origin,
    source: actor.source,
    requestId: actor.requestId,
    relatedEntities: [],
  }
}

/** Entities a mailing list member or e-mail address belongs to. */
async function contactTargets(
  client: CaptureClient,
  workspaceId: string,
  personId: string | null,
  email: string | null,
): Promise<[TimelineEntityType, string][]> {
  const targets: [TimelineEntityType, string][] = []
  if (personId) targets.push(['PERSON', personId])
  if (email) {
    const lower = email.toLowerCase()
    const [people, leads] = await Promise.all([
      personId
        ? Promise.resolve([] as Row[])
        : client.crmPerson.findMany({
            where: { workspaceId, emails: { has: lower }, deletedAt: null },
            take: 3,
          }),
      client.crmLead.findMany({
        where: { workspaceId, emails: { has: lower }, deletedAt: null },
        take: 3,
      }),
    ])
    for (const p of people) targets.push(['PERSON', String(p.id)])
    for (const l of leads) targets.push(['LEAD', String(l.id)])
  }
  return targets
}

async function listEvents(
  client: CaptureClient,
  action: 'added' | 'removed',
  member: Row,
): Promise<DraftEvent[]> {
  const listId = str(member.mailingListId)
  const list = listId
    ? await client.crmMailingList.findUnique({ where: { id: listId } })
    : null
  const workspaceId = str(list?.workspaceId)
  if (!listId || !workspaceId) return []
  const targets = await contactTargets(
    client,
    workspaceId,
    str(member.personId),
    str(member.email),
  )
  const name = String(list?.name ?? listId)
  const actor = resolveTimelineActor()
  const ref: TimelineRef = { type: 'LIST', id: listId, label: name }
  return targets.map(([entityType, entityId]) => ({
    ...baseEvent(workspaceId, entityType, entityId),
    relatedEntities: [ref],
    category: actor.reverts ? 'AUTOMATION_REVERTED' : 'LIST_MEMBERSHIP',
    action: action === 'added' ? 'list.added' : 'list.removed',
    summary: withReason(
      action === 'added'
        ? `Incluído na lista "${name}"`
        : `Removido da lista "${name}"`,
      actor.reason,
    ),
    before: action === 'removed' ? { list: name } : null,
    after: action === 'added' ? { list: name } : null,
    refType: action === 'added' ? 'LIST_ADDED' : 'LIST_REMOVED',
    refId: String(member.id),
  }))
}

async function optOutRemovedEvents(
  client: CaptureClient,
  row: Row,
): Promise<DraftEvent[]> {
  const workspaceId = str(row.workspaceId)
  if (!workspaceId) return []
  const targets = await contactTargets(
    client,
    workspaceId,
    str(row.personId),
    str(row.email),
  )
  const actor = resolveTimelineActor()
  return targets.map(([entityType, entityId]) => ({
    ...baseEvent(workspaceId, entityType, entityId),
    category: actor.reverts ? 'AUTOMATION_REVERTED' : 'COMMS_BLOCK_OPTOUT',
    action: 'email.opt_out_removed',
    summary: withReason('Descadastro de e-mail removido', actor.reason),
    before: {
      email: toTimelineJson(row.email),
      source: toTimelineJson(row.source),
    },
    after: null,
    refType: 'EMAIL_OPT_OUT_REMOVED',
    refId: String(row.id),
  }))
}

async function blockRemovedEvents(
  client: CaptureClient,
  row: Row,
): Promise<DraftEvent[]> {
  const workspaceId = str(row.workspaceId)
  const contactId = str(row.contactId)
  if (!workspaceId || !contactId) return []
  const contact = await (client.whatsAppContact as Delegate).findUnique({
    where: { id: contactId },
  })
  const personId = str(contact?.crmPersonId)
  if (!personId) return []
  const actor = resolveTimelineActor()
  return [
    {
      ...baseEvent(workspaceId, 'PERSON', personId),
      category: actor.reverts ? 'AUTOMATION_REVERTED' : 'COMMS_BLOCK_OPTOUT',
      action: 'whatsapp.unblocked',
      summary: withReason('Contato desbloqueado no WhatsApp', actor.reason),
      before: { reason: toTimelineJson(row.reason) },
      after: null,
      refType: 'WHATSAPP_UNBLOCKED',
      refId: String(row.id),
    },
  ]
}

async function calendarCanceledEvents(row: Row): Promise<DraftEvent[]> {
  const workspaceId = str(row.workspaceId)
  if (!workspaceId) return []
  const targets: [TimelineEntityType, string][] = []
  const personId = str(row.personId)
  const opportunityId = str(row.opportunityId)
  if (personId) targets.push(['PERSON', personId])
  if (opportunityId) targets.push(['OPPORTUNITY', opportunityId])
  const actor = resolveTimelineActor()
  return targets.map(([entityType, entityId]) => ({
    ...baseEvent(workspaceId, entityType, entityId),
    category: actor.reverts ? 'AUTOMATION_REVERTED' : 'CANCELLATION',
    action: 'meeting.canceled',
    summary: withReason(
      `Reunião "${String(row.title)}" cancelada`,
      actor.reason,
    ),
    before: {
      title: toTimelineJson(row.title),
      startsAt: toTimelineJson(row.startsAt),
    },
    after: null,
    refType: 'MEETING_CANCELED',
    refId: String(row.id),
  }))
}

async function optInRestoredEvents(
  before: Row,
  after: Row,
): Promise<DraftEvent[]> {
  const workspaceId = str(after.workspaceId) ?? str(before.workspaceId)
  const personId = str(after.crmPersonId) ?? str(before.crmPersonId)
  if (!workspaceId || !personId) return []
  if (!before.broadcastOptedOutAt || after.broadcastOptedOutAt) return []
  const actor = resolveTimelineActor()
  return [
    {
      ...baseEvent(workspaceId, 'PERSON', personId),
      category: actor.reverts ? 'AUTOMATION_REVERTED' : 'COMMS_BLOCK_OPTOUT',
      action: 'whatsapp.opt_in_restored',
      summary: withReason(
        'Voltou a receber transmissões no WhatsApp',
        actor.reason,
      ),
      before: {
        broadcastOptedOutAt: toTimelineJson(before.broadcastOptedOutAt),
      },
      after: { broadcastOptedOutAt: null },
      refType: 'WHATSAPP_OPT_IN',
      refId: `${String(after.id)}:${Date.now()}`,
    },
  ]
}

const MAX_BULK = 200

type HookArgs = {
  args: Record<string, unknown>
  query: (a: unknown) => Promise<unknown>
}

async function safely<T>(
  label: string,
  fn: () => Promise<T>,
): Promise<T | null> {
  try {
    return await fn()
  } catch (error) {
    logger.warn('crm_timeline.capture_failed', {
      hook: label,
      reason: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

function touchesTracked(
  args: Record<string, unknown>,
  fields: readonly string[],
) {
  const data = args.data
  if (!data || typeof data !== 'object') return false
  return fields.some((f) => f in (data as object))
}

function fieldHooks(client: CaptureClient, config: ModelConfig) {
  const delegate = client[config.delegate] as Delegate
  return {
    async update({ args, query }: HookArgs) {
      if (!touchesTracked(args, config.fields)) return query(args)
      const before = await safely('read-before', () =>
        delegate.findUnique({ where: args.where }),
      )
      const result = (await query(args)) as Row
      if (before) {
        await safely('update', async () => {
          const after = config.fields.every((f) => f in result)
            ? result
            : await delegate.findUnique({ where: { id: before.id } })
          if (after) {
            await persist(
              client,
              await buildFieldEvents(client, config, before, after),
            )
          }
        })
      }
      return result
    },
    async updateMany({ args, query }: HookArgs) {
      if (!touchesTracked(args, config.fields)) return query(args)
      const before = await safely('read-before-many', () =>
        delegate.findMany({ where: args.where, take: MAX_BULK + 1 }),
      )
      const result = await query(args)
      if (before && before.length > 0 && before.length <= MAX_BULK) {
        await safely('update-many', async () => {
          const after = await delegate.findMany({
            where: { id: { in: before.map((r) => r.id) } },
          })
          const afterById = new Map(after.map((r) => [String(r.id), r]))
          const events: DraftEvent[] = []
          for (const row of before) {
            const next = afterById.get(String(row.id))
            if (next)
              events.push(
                ...(await buildFieldEvents(client, config, row, next)),
              )
          }
          await persist(client, events)
        })
      }
      return result
    },
    async delete({ args, query }: HookArgs) {
      const before = await safely('read-before-delete', () =>
        delegate.findUnique({ where: args.where }),
      )
      const result = await query(args)
      if (before) {
        const workspaceId = str(before.workspaceId)
        const actor = resolveTimelineActor()
        if (workspaceId) {
          await persist(client, [
            {
              ...baseEvent(workspaceId, config.entityType, String(before.id)),
              category: 'PROFILE_CHANGE',
              action: 'record.deleted',
              summary: withReason('Registro excluído', actor.reason),
              before: Object.fromEntries(
                config.fields.map((f) => [f, toTimelineJson(before[f])]),
              ),
              after: null,
              refType: 'RECORD_DELETED',
              refId: String(before.id),
            },
          ])
        }
      }
      return result
    },
  }
}

function removalHooks(
  client: CaptureClient,
  delegateName: string,
  build: (client: CaptureClient, row: Row) => Promise<DraftEvent[]>,
) {
  const delegate = client[delegateName] as Delegate
  return {
    async delete({ args, query }: HookArgs) {
      const before = await safely('read-before-delete', () =>
        delegate.findUnique({ where: args.where }),
      )
      const result = await query(args)
      if (before) {
        await safely('removal', async () =>
          persist(client, await build(client, before)),
        )
      }
      return result
    },
    async deleteMany({ args, query }: HookArgs) {
      const before = await safely('read-before-delete-many', () =>
        delegate.findMany({ where: args.where, take: MAX_BULK + 1 }),
      )
      const result = await query(args)
      if (before && before.length > 0 && before.length <= MAX_BULK) {
        await safely('removal-many', async () => {
          const events: DraftEvent[] = []
          for (const row of before) events.push(...(await build(client, row)))
          await persist(client, events)
        })
      }
      return result
    },
  }
}

/** Query hooks of every captured model (separate from `$extends` for tests). */
export function buildCaptureHooks(client: CaptureClient) {
  const members = removalHooks(client, 'crmMailingListMember', (c, row) =>
    listEvents(c, 'removed', row),
  )
  return {
    crmLead: fieldHooks(client, CAPTURE_MODELS.crmLead),
    crmPerson: fieldHooks(client, CAPTURE_MODELS.crmPerson),
    crmCompany: fieldHooks(client, CAPTURE_MODELS.crmCompany),
    crmOpportunity: fieldHooks(client, CAPTURE_MODELS.crmOpportunity),
    crmMailingListMember: {
      ...members,
      async create({ args, query }: HookArgs) {
        const result = (await query(args)) as Row
        await safely('list-added', async () =>
          persist(client, await listEvents(client, 'added', result)),
        )
        return result
      },
    },
    crmEmailOptOut: removalHooks(client, 'crmEmailOptOut', (c, row) =>
      optOutRemovedEvents(c, row),
    ),
    whatsAppContactBlock: removalHooks(
      client,
      'whatsAppContactBlock',
      (c, row) => blockRemovedEvents(c, row),
    ),
    crmCalendarEvent: removalHooks(client, 'crmCalendarEvent', (_c, row) =>
      calendarCanceledEvents(row),
    ),
    whatsAppContact: {
      async update({ args, query }: HookArgs) {
        if (!touchesTracked(args, ['broadcastOptedOutAt'])) return query(args)
        const delegate = client.whatsAppContact as Delegate
        const before = await safely('read-before', () =>
          delegate.findUnique({ where: args.where }),
        )
        const result = (await query(args)) as Row
        if (before) {
          await safely('opt-in', async () =>
            persist(client, await optInRestoredEvents(before, result)),
          )
        }
        return result
      },
    },
  }
}

/**
 * Prisma extension that records field-level before/after of the CRM records
 * (and list, opt-out, block and meeting removals) into `CrmTimelineEvent`,
 * with the actor from the timeline context. No service is touched, and a
 * failure here never fails the write it observes.
 */
export const crmTimelineCapture = Prisma.defineExtension((client) =>
  client.$extends({
    name: 'crm-timeline-capture',
    query: buildCaptureHooks(client as unknown as CaptureClient) as never,
  }),
)
