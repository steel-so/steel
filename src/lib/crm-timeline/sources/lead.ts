import {
  LEAD_SIGNAL_LABELS,
  type LeadSignalKind,
} from '@/src/lib/crm-lead-signals'
import { contactAttemptOutcomeLabel } from '@/src/lib/whatsapp/lead-contact'
import type { TimelineEntry } from '../types'
import {
  entry,
  hasAny,
  inWindow,
  type TimelineSource,
  uniq,
  windowFilter,
} from './shared'

const CHANNEL_LABELS: Record<string, string> = {
  PHONE: 'Telefone',
  WHATSAPP: 'WhatsApp',
  EMAIL: 'E-mail',
  MEETING: 'Reunião',
  OTHER: 'Outro',
}

/** CAPTURE: when and from where the lead came in. */
export const leadCaptureSource: TimelineSource = {
  id: 'lead-capture',
  entities: ['LEAD'],
  categories: ['CAPTURE'],
  async fetch(db, scope, q) {
    if (!hasAny(scope.leadIds)) return []
    const rows = await db.crmLead.findMany({
      where: {
        workspaceId: scope.workspaceId,
        id: { in: scope.leadIds },
        createdAt: windowFilter(q),
      },
      select: {
        id: true,
        source: true,
        channel: true,
        externalSource: true,
        createdById: true,
        createdAt: true,
      },
      take: q.limit,
    })
    return rows.map((lead) => {
      const via = lead.externalSource
        ? `importação ${lead.externalSource}`
        : (lead.channel ?? lead.source ?? 'cadastro manual')
      return entry('lead-capture', lead.id, {
        category: 'CAPTURE',
        action: 'lead.captured',
        summary: `Lead captado via ${via}`,
        occurredAt: lead.createdAt,
        actorId: lead.externalSource ? null : lead.createdById,
        origin: lead.externalSource ? 'IMPORT' : 'USER',
        source: lead.externalSource ?? lead.channel ?? lead.source,
        after: {
          source: lead.source,
          channel: lead.channel,
        },
      })
    })
  },
}

/** CAPTURE: public forms that created the record. */
export const formSubmissionSource: TimelineSource = {
  id: 'form-submission',
  entities: ['LEAD', 'PERSON', 'COMPANY'],
  categories: ['CAPTURE'],
  async fetch(db, scope, q) {
    const or = [
      ...(hasAny(scope.leadIds)
        ? [{ createdLeadId: { in: scope.leadIds } }]
        : []),
      ...(hasAny(scope.personIds)
        ? [{ createdPersonId: { in: scope.personIds } }]
        : []),
      ...(hasAny(scope.companyIds)
        ? [{ createdCompanyId: { in: scope.companyIds } }]
        : []),
    ]
    if (or.length === 0) return []
    const rows = await db.crmFormSubmission.findMany({
      where: {
        form: { workspaceId: scope.workspaceId },
        OR: or,
        createdAt: windowFilter(q),
      },
      select: {
        id: true,
        formId: true,
        referrer: true,
        createdAt: true,
        form: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: q.limit,
    })
    return rows.map((row) =>
      entry('form-submission', row.id, {
        category: 'CAPTURE',
        action: 'form.submitted',
        summary: `Formulário "${row.form.name}" enviado`,
        occurredAt: row.createdAt,
        origin: 'WEBHOOK',
        actorLabel: `Formulário ${row.form.name}`,
        source: `form:${row.formId}`,
        after: { referrer: row.referrer },
        link: { type: 'FORM', id: row.formId, label: row.form.name },
      }),
    )
  },
}

/** CONVERSATION: contact attempts and meetings registered on the lead. */
export const leadContactSource: TimelineSource = {
  id: 'lead-contact',
  entities: ['LEAD'],
  categories: ['CONVERSATION'],
  async fetch(db, scope, q) {
    if (!hasAny(scope.leadIds)) return []
    const [attempts, meetings] = await Promise.all([
      db.crmLeadContactAttempt.findMany({
        where: {
          workspaceId: scope.workspaceId,
          leadId: { in: scope.leadIds },
          occurredAt: windowFilter(q),
        },
        orderBy: { occurredAt: 'desc' },
        take: q.limit,
      }),
      db.crmLeadMeeting.findMany({
        where: {
          workspaceId: scope.workspaceId,
          leadId: { in: scope.leadIds },
          scheduledAt: windowFilter(q),
        },
        orderBy: { scheduledAt: 'desc' },
        take: q.limit,
      }),
    ])
    return [
      ...attempts.map((a) =>
        entry('lead-contact', `attempt:${a.id}`, {
          category: 'CONVERSATION',
          action:
            a.outcome === 'REACHED' ? 'contact.reached' : 'contact.attempted',
          summary: `${CHANNEL_LABELS[a.channel] ?? a.channel} com ${a.contactedWith}: ${contactAttemptOutcomeLabel(a)}`,
          occurredAt: a.occurredAt,
          actorId: a.createdById,
          origin: 'USER',
          source: a.channel.toLowerCase(),
          snippet: a.note,
        }),
      ),
      ...meetings.map((m) =>
        entry('lead-contact', `meeting:${m.id}`, {
          category: 'CONVERSATION',
          action: 'meeting.registered',
          summary: `Reunião ${m.format === 'ONLINE' ? 'online' : 'presencial'} registrada`,
          occurredAt: m.scheduledAt,
          actorId: m.createdById,
          origin: 'USER',
          source: 'meeting',
          snippet: m.identifiedNeed,
        }),
      ),
    ]
  },
}

/** Signals that show what the customer wants (or refuses), not mere activity. */
const INTENT_SIGNALS: LeadSignalKind[] = [
  'product_interest',
  'info_requested',
  'price_requested',
  'demo_requested',
  'proposal_requested',
  'commercial_refusal',
]

/**
 * CONVERSATION: commercial intent read from the customer's messages (price,
 * demo, proposal, refusal...). Only the signal label is shown, never the
 * message text (LGPD).
 */
export const leadIntentSignalSource: TimelineSource = {
  id: 'lead-intent-signal',
  entities: ['LEAD'],
  categories: ['CONVERSATION'],
  async fetch(db, scope, q) {
    if (!hasAny(scope.leadIds)) return []
    const rows = await db.crmLeadSignal.findMany({
      where: {
        workspaceId: scope.workspaceId,
        leadId: { in: scope.leadIds },
        kind: { in: INTENT_SIGNALS },
        createdAt: windowFilter(q),
      },
      orderBy: { createdAt: 'desc' },
      take: q.limit,
      select: { id: true, kind: true, source: true, createdAt: true },
    })
    return rows.map((row) =>
      entry('lead-intent-signal', row.id, {
        category: 'CONVERSATION',
        action:
          row.kind === 'commercial_refusal'
            ? 'intent.refusal'
            : 'intent.detected',
        summary: LEAD_SIGNAL_LABELS[row.kind as LeadSignalKind] ?? row.kind,
        occurredAt: row.createdAt,
        origin: row.source === 'ai' ? 'AI' : 'AUTOMATION',
        source: row.source,
      }),
    )
  },
}

/**
 * SCORE_CHANGE: every scoring-rule hit, with the running total. Totals are
 * rebuilt from the rule events (the lead's base score is not part of them).
 */
export const leadScoreSource: TimelineSource = {
  id: 'lead-score',
  entities: ['LEAD'],
  categories: ['SCORE_CHANGE'],
  async fetch(db, scope, q) {
    if (!hasAny(scope.leadIds)) return []
    const events = await db.crmLeadScoreEvent.findMany({
      where: {
        workspaceId: scope.workspaceId,
        leadId: { in: scope.leadIds },
      },
      orderBy: { createdAt: 'asc' },
      take: 1000,
    })
    if (events.length === 0) return []
    const rules = await db.crmLeadScoringRule.findMany({
      where: {
        workspaceId: scope.workspaceId,
        id: { in: uniq(events.map((e) => e.ruleId)) },
      },
      select: { id: true, field: true, operator: true, value: true },
    })
    const ruleById = new Map(rules.map((r) => [r.id, r]))
    const totals = new Map<string, number>()
    const out: TimelineEntry[] = []
    for (const event of events) {
      const before = totals.get(event.leadId) ?? 0
      const after = before + event.points
      totals.set(event.leadId, after)
      if (!inWindow(event.createdAt, q)) continue
      const rule = ruleById.get(event.ruleId)
      out.push(
        entry('lead-score', event.id, {
          category: 'SCORE_CHANGE',
          action: 'score.changed',
          summary: `Score ${event.points >= 0 ? '+' : ''}${event.points}${
            rule
              ? ` (${rule.field} ${rule.operator}${rule.value ? ` ${rule.value}` : ''})`
              : ''
          }`,
          occurredAt: event.createdAt,
          origin: 'AUTOMATION',
          actorLabel: 'Automação de score',
          source: `scoring-rule:${event.ruleId}`,
          before: { score: before },
          after: { score: after },
        }),
      )
    }
    return out
  },
}

/** SALE_WON_LOST + COMMERCIAL_MOVE from the lead row and its reopenings. */
export const leadClosingSource: TimelineSource = {
  id: 'lead-closing',
  entities: ['LEAD'],
  categories: ['SALE_WON_LOST', 'COMMERCIAL_MOVE'],
  async fetch(db, scope, q) {
    if (!hasAny(scope.leadIds)) return []
    const [closed, reopenings, qualifications] = await Promise.all([
      db.crmLead.findMany({
        where: {
          workspaceId: scope.workspaceId,
          id: { in: scope.leadIds },
          closeResult: { not: null },
          closedAt: windowFilter(q),
        },
        select: {
          id: true,
          closeResult: true,
          closedAt: true,
          lostReason: true,
          lostNote: true,
          closedAmount: true,
          updatedById: true,
        },
      }),
      db.crmLeadReopening.findMany({
        where: {
          workspaceId: scope.workspaceId,
          leadId: { in: scope.leadIds },
        },
        orderBy: { createdAt: 'desc' },
        take: q.limit,
      }),
      db.crmLeadQualification.findMany({
        where: { leadId: { in: scope.leadIds }, createdAt: windowFilter(q) },
        select: {
          id: true,
          createdAt: true,
          qualifiedById: true,
          decisionMakerName: true,
          decisionMakerRole: true,
        },
      }),
    ])
    const out: TimelineEntry[] = []
    for (const lead of closed) {
      if (!lead.closedAt) continue
      const won = lead.closeResult === 'WON'
      out.push(
        entry('lead-closing', `closed:${lead.id}:${lead.closedAt.getTime()}`, {
          category: 'SALE_WON_LOST',
          action: won ? 'lead.won' : 'lead.lost',
          summary: won
            ? 'Venda realizada'
            : `Venda perdida${lead.lostReason ? `: ${lead.lostReason}` : ''}`,
          occurredAt: lead.closedAt,
          actorId: lead.updatedById,
          origin: 'USER',
          source: 'lead',
          after: {
            closeResult: lead.closeResult,
            lostReason: lead.lostReason,
            lostNote: lead.lostNote,
            closedAmount: lead.closedAmount?.toString() ?? null,
          },
          snippet: lead.lostNote,
        }),
      )
    }
    for (const r of reopenings) {
      if (r.previousClosedAt && inWindow(r.previousClosedAt, q)) {
        out.push(
          entry('lead-closing', `reopened-loss:${r.id}`, {
            category: 'SALE_WON_LOST',
            action: 'lead.lost',
            summary: `Venda perdida${r.previousLostReason ? `: ${r.previousLostReason}` : ''}`,
            occurredAt: r.previousClosedAt,
            origin: 'USER',
            source: 'lead',
            after: {
              closeResult: 'LOST',
              lostReason: r.previousLostReason,
              lostNote: r.previousLostNote,
            },
            snippet: r.previousLostNote,
          }),
        )
      }
      if (inWindow(r.createdAt, q)) {
        out.push(
          entry('lead-closing', `reopening:${r.id}`, {
            category: 'COMMERCIAL_MOVE',
            action: 'lead.reopened',
            summary: 'Lead reaberto',
            occurredAt: r.createdAt,
            actorId: r.reopenedById,
            origin: 'USER',
            source: 'lead',
            before: { stage: 'LOST', lostReason: r.previousLostReason },
            after: { stage: r.toStage },
            snippet: r.reason,
          }),
        )
      }
    }
    for (const qual of qualifications) {
      out.push(
        entry('lead-closing', `qualified:${qual.id}`, {
          category: 'COMMERCIAL_MOVE',
          action: 'lead.qualified',
          summary: `Lead qualificado (decisor: ${qual.decisionMakerName})`,
          occurredAt: qual.createdAt,
          actorId: qual.qualifiedById,
          origin: 'USER',
          source: 'lead',
          after: { decisionMakerRole: qual.decisionMakerRole },
        }),
      )
    }
    return out
  },
}

/** CANCELLATION / CLICK_REPLY: cadence enrollments that stopped. */
export const cadenceSource: TimelineSource = {
  id: 'lead-cadence',
  entities: ['LEAD'],
  categories: ['CANCELLATION', 'CLICK_REPLY'],
  async fetch(db, scope, q) {
    if (!hasAny(scope.leadIds)) return []
    const rows = await db.crmCadenceEnrollment.findMany({
      where: {
        workspaceId: scope.workspaceId,
        leadId: { in: scope.leadIds },
        status: { in: ['STOPPED', 'REPLIED'] },
        finishedAt: windowFilter(q),
      },
      include: { cadence: { select: { name: true } } },
      orderBy: { finishedAt: 'desc' },
      take: q.limit,
    })
    return rows.flatMap((row) => {
      if (!row.finishedAt) return []
      const replied = row.status === 'REPLIED'
      return [
        entry('lead-cadence', row.id, {
          category: replied ? 'CLICK_REPLY' : 'CANCELLATION',
          action: replied ? 'cadence.replied' : 'cadence.stopped',
          summary: replied
            ? `Respondeu à cadência "${row.cadence.name}"`
            : `Cadência "${row.cadence.name}" interrompida${row.stopReason ? ` (${row.stopReason})` : ''}`,
          occurredAt: row.finishedAt,
          origin: 'AUTOMATION',
          actorLabel: `Automação ${row.cadence.name}`,
          source: `cadence:${row.cadenceId}`,
          after: { status: row.status, stopReason: row.stopReason },
        }),
      ]
    })
  },
}
