import {
  CRM_LEAD_STAGE_LABELS,
  type CrmLeadStageValue,
} from '@/src/lib/crm-funnel'
import type { TimelineEntry } from '../types'
import type { TimelineSource } from './shared'
import { entry, hasAny, inWindow, uniq, windowFilter } from './shared'

const stageLabel = (stage: CrmLeadStageValue) => CRM_LEAD_STAGE_LABELS[stage]

/**
 * COMMERCIAL_MOVE (and SALE_WON_LOST for the closing stages): every stage
 * change of a lead, manual or automatic, from `CrmLeadStageEvent`. A change
 * that was undone also gets an AUTOMATION_REVERTED entry. The lead `stage`
 * column is not captured by the Prisma extension, so a move shows up once.
 */
export const leadStageEventSource: TimelineSource = {
  id: 'lead-stage',
  entities: ['LEAD'],
  categories: ['COMMERCIAL_MOVE', 'SALE_WON_LOST', 'AUTOMATION_REVERTED'],
  async fetch(db, scope, q) {
    if (!hasAny(scope.leadIds)) return []
    const window = windowFilter(q)
    const events = await db.crmLeadStageEvent.findMany({
      where: {
        workspaceId: scope.workspaceId,
        leadId: { in: scope.leadIds },
        ...(window
          ? { OR: [{ createdAt: window }, { revertedAt: window }] }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: q.limit,
    })
    if (events.length === 0) return []

    const actorIds = uniq(
      events.flatMap((event) => [event.actorId, event.revertedById]),
    )
    const users = hasAny(actorIds)
      ? await db.user.findMany({
          where: { id: { in: actorIds } },
          select: { id: true, name: true },
        })
      : []
    const nameById = new Map(users.map((user) => [user.id, user.name]))

    const out: TimelineEntry[] = []
    for (const event of events) {
      const automatic = event.mode === 'AUTOMATIC'
      const closing = event.toStage === 'WON' || event.toStage === 'LOST'
      if (inWindow(event.createdAt, q)) {
        out.push(
          entry('lead-stage', event.id, {
            category: closing ? 'SALE_WON_LOST' : 'COMMERCIAL_MOVE',
            action: automatic ? 'stage.auto_changed' : 'stage.changed',
            summary: `Etapa: ${stageLabel(event.fromStage)} → ${stageLabel(event.toStage)}${event.source === 'commercial_refusal' ? ' (recusa comercial detectada no WhatsApp)' : ''}`,
            occurredAt: event.createdAt,
            actorId: event.actorId,
            actorLabel: automatic
              ? 'Automação do funil'
              : (nameById.get(event.actorId ?? '') ?? null),
            origin: automatic ? 'AUTOMATION' : 'USER',
            source: event.event ?? event.source,
            before: { stage: event.fromStage },
            after: { stage: event.toStage },
          }),
        )
      }
      if (event.revertedAt && inWindow(event.revertedAt, q)) {
        out.push(
          entry('lead-stage', `revert:${event.id}`, {
            category: 'AUTOMATION_REVERTED',
            action: 'stage.reverted',
            summary: `Mudança de etapa desfeita: ${stageLabel(event.toStage)} → ${stageLabel(event.fromStage)}`,
            occurredAt: event.revertedAt,
            actorId: event.revertedById,
            actorLabel: nameById.get(event.revertedById ?? '') ?? null,
            origin: 'USER',
            source: event.event ?? event.source,
            before: { stage: event.toStage },
            after: { stage: event.fromStage },
          }),
        )
      }
    }
    return out
  },
}
