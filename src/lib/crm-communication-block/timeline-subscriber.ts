import { CrmTimelineService } from '@/src/lib/crm-timeline/service'
import type { TimelineEntityType } from '@/src/lib/crm-timeline/types'
import { prisma } from '@/src/lib/prisma'
import {
  type CommunicationBlockEvent,
  onCommunicationBlockEvent,
} from './events'
import { BLOCK_KIND_LABEL, BLOCK_REASON_LABEL } from './labels'

const ENTITY_MODELS = ['crmLead', 'crmPerson'] as const
const ENTITY_TYPE: Record<(typeof ENTITY_MODELS)[number], TimelineEntityType> =
  { crmLead: 'LEAD', crmPerson: 'PERSON' }

type Match = { type: TimelineEntityType; id: string }

/** Leads and contacts that hold the blocked e-mail or phone (domains are too broad to fan out). */
async function recordsHolding(
  event: CommunicationBlockEvent,
): Promise<Match[]> {
  const value = event.value
  if (!value || (event.kind !== 'EMAIL' && event.kind !== 'PHONE')) return []
  const field = event.kind === 'EMAIL' ? 'emails' : 'phones'
  const where = {
    workspaceId: event.workspaceId,
    deletedAt: null,
    [field]: { has: value },
  }
  const found = await Promise.all(
    ENTITY_MODELS.map(async (model) => {
      const rows = await (
        prisma[model] as unknown as {
          findMany(args: unknown): Promise<{ id: string }[]>
        }
      ).findMany({ where, select: { id: true }, take: 50 })
      return rows.map((row) => ({ type: ENTITY_TYPE[model], id: row.id }))
    }),
  )
  return found.flat()
}

/** Writes the block/unblock of an address on the timeline of every record that holds it. */
export async function recordCommunicationBlockEvent(
  event: CommunicationBlockEvent,
): Promise<void> {
  if (event.action === 'imported' || !event.kind || !event.value) return
  const blocked = event.action === 'blocked'
  const reason = event.reason
    ? (BLOCK_REASON_LABEL[event.reason as keyof typeof BLOCK_REASON_LABEL] ??
      event.reason)
    : null
  const kind =
    BLOCK_KIND_LABEL[event.kind as keyof typeof BLOCK_KIND_LABEL] ?? event.kind

  for (const entity of await recordsHolding(event)) {
    await CrmTimelineService.record({
      workspaceId: event.workspaceId,
      entity,
      category: 'COMMS_BLOCK_OPTOUT',
      action: blocked ? 'comms.blocked' : 'comms.unblocked',
      summary: `${kind} ${event.value} ${blocked ? 'bloqueado' : 'desbloqueado'}${
        reason ? `: ${reason}` : ''
      }`,
      actorId: event.actorId,
      source: 'communication-block',
      before: { blocked: !blocked },
      after: {
        blocked,
        kind: event.kind,
        value: event.value,
        reason: event.reason ?? null,
      },
      refType: 'communication-block',
      refId: `${event.blockId ?? event.value}:${event.action}`,
    })
  }
}

let registered = false

/**
 * Subscribes the timeline to the blocklist events, once per process. Imported
 * for its side effect by the module that emits the events and by the worker
 * entry, so the server and the worker both record; it only depends on the
 * event hook, never on the admin service, so there is no import cycle.
 */
export function registerCommunicationBlockTimeline(): void {
  if (registered) return
  registered = true
  onCommunicationBlockEvent(recordCommunicationBlockEvent)
}

registerCommunicationBlockTimeline()
