import { logger } from '@/lib/axiom/logger'
import { type LeadSignalKind, signalPoints } from '@/src/lib/crm-lead-signals'
import { ok, type Result } from '@/src/lib/result'
import { CrmLeadScoringRuleRepository } from '@/src/repositories/crm-lead-scoring-rule.repository'
import { CrmLeadSignalRepository } from '@/src/repositories/crm-lead-signal.repository'

export type LeadSignalEvent = {
  workspaceId: string
  contact: { personId?: string | null; email?: string; phone?: string }
  kind: LeadSignalKind
  /** Idempotency key, unique per real-world event. */
  eventKey: string
  source: 'whatsapp' | 'newsletter' | 'ai' | 'system'
  excerpt?: string | null
  /** False when another path already awarded the points (newsletter bridge). */
  awardPoints?: boolean
}

const EXCERPT_MAX = 200

/**
 * Automatic lead classification and scoring (system path, no actor). A signal
 * reaches every open lead of the contact: it is stored once per event, books
 * the points of the workspace's rule (or the default weight) and reclassifies
 * the temperature. Values edited by hand stay untouched.
 */
export const CrmLeadSignalService = {
  async record(event: LeadSignalEvent): Promise<Result<number>> {
    const leads = await CrmLeadSignalRepository.findOpenLeadIds(
      event.workspaceId,
      event.contact,
    )
    if (!leads.ok) return leads
    if (leads.value.length === 0) return ok(0)

    const rules = await CrmLeadScoringRuleRepository.listByWorkspace(
      event.workspaceId,
    )
    if (!rules.ok) return rules
    const rule = rules.value.find((candidate) => candidate.field === event.kind)
    const points =
      event.awardPoints === false ? 0 : signalPoints(event.kind, rules.value)

    let recorded = 0
    for (const leadId of leads.value) {
      const result = await CrmLeadSignalRepository.record({
        workspaceId: event.workspaceId,
        leadId,
        kind: event.kind,
        eventKey: event.eventKey,
        source: event.source,
        excerpt: event.excerpt?.slice(0, EXCERPT_MAX) ?? null,
        ruleId: rule?.id ?? `default:${event.kind}`,
        points,
        interaction: event.kind !== 'no_interaction',
      })
      if (!result.ok) return result
      if (result.value.recorded) recorded++
    }

    if (recorded > 0) {
      logger.info('crm.lead.signal_recorded', {
        component: 'CrmLeadSignalService',
        workspaceId: event.workspaceId,
        kind: event.kind,
        source: event.source,
        leads: recorded,
      })
    }
    return ok(recorded)
  },

  /** Marks the leads silent for `idleDays` as `no_interaction`, once per stretch. */
  async markIdleLeads(
    now: Date,
    idleDays: number,
    batch: number,
  ): Promise<Result<{ candidates: number; marked: number }>> {
    const before = new Date(now.getTime() - idleDays * 86_400_000)
    const idle = await CrmLeadSignalRepository.listIdleLeads(before, batch)
    if (!idle.ok) return idle

    const rulesByWorkspace = new Map<
      string,
      Awaited<ReturnType<typeof CrmLeadScoringRuleRepository.listByWorkspace>>
    >()
    let marked = 0
    for (const lead of idle.value) {
      let rules = rulesByWorkspace.get(lead.workspaceId)
      if (!rules) {
        rules = await CrmLeadScoringRuleRepository.listByWorkspace(
          lead.workspaceId,
        )
        rulesByWorkspace.set(lead.workspaceId, rules)
      }
      if (!rules.ok) return rules
      const rule = rules.value.find((item) => item.field === 'no_interaction')
      const result = await CrmLeadSignalRepository.record({
        workspaceId: lead.workspaceId,
        leadId: lead.id,
        kind: 'no_interaction',
        eventKey: `idle:${before.toISOString().slice(0, 10)}`,
        source: 'system',
        ruleId: rule?.id ?? 'default:no_interaction',
        points: signalPoints('no_interaction', rules.value),
        interaction: false,
      })
      if (!result.ok) return result
      if (result.value.recorded) marked++
    }
    return ok({ candidates: idle.value.length, marked })
  },
}
