import type { CrmLeadRuleField, CrmLeadTemperature } from '@prisma/client'
import { temperatureFromSignals } from '@/src/lib/crm-lead-signals'
import {
  emitLeadScoreChanged,
  type LeadScoreMove,
} from '@/src/lib/crm-workflow/emit-score'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { dbError } from './db-error'

export type LeadSignalInput = {
  workspaceId: string
  leadId: string
  kind: CrmLeadRuleField
  eventKey: string
  source: 'whatsapp' | 'newsletter' | 'ai' | 'system'
  excerpt?: string | null
  /** Id of the scoring rule that sets the points, or `default:<kind>`. */
  ruleId: string
  points: number
  /** An idle mark is not an interaction: it must not refresh the clock. */
  interaction: boolean
}

export type LeadSignalOutcome = {
  recorded: boolean
  temperature: CrmLeadTemperature | null
}

export const CrmLeadSignalRepository = {
  /** Open leads of the workspace that match a phone, e-mail or person. */
  async findOpenLeadIds(
    workspaceId: string,
    contact: { personId?: string | null; email?: string; phone?: string },
  ): Promise<Result<string[]>> {
    const email = contact.email?.trim().toLowerCase() ?? ''
    const digits = (contact.phone ?? '').replace(/\D/g, '')
    const tail = digits.length >= 8 ? digits.slice(-8) : ''
    const personId = contact.personId ?? null
    if (!email && !tail && !personId) return ok([])
    try {
      const rows = await prisma.$queryRaw<{ id: string }[]>`
        SELECT l.id FROM crm_leads l
        WHERE l.workspace_id = ${workspaceId}
          AND l.deleted_at IS NULL
          AND l.stage NOT IN ('WON', 'LOST')
          AND (
            (${personId}::text IS NOT NULL AND l.converted_person_id = ${personId})
            OR (${email} <> '' AND EXISTS (
              SELECT 1 FROM unnest(l.emails) e WHERE lower(trim(e)) = ${email}
            ))
            OR (${tail} <> '' AND EXISTS (
              SELECT 1 FROM unnest(l.phones) p
              WHERE right(regexp_replace(p, '\\D', '', 'g'), 8) = ${tail}
            ))
          )
        ORDER BY l.created_at ASC`
      return ok(rows.map((row) => row.id))
    } catch (error) {
      return err(dbError('Failed to find the leads of a contact', error))
    }
  },

  /**
   * Files a signal once (`lead × kind × eventKey`), books its points and
   * reclassifies the lead, all in one transaction. A manual score or
   * temperature is kept: the signal and its points are still stored, so going
   * back to automatic picks them up.
   */
  async record(input: LeadSignalInput): Promise<Result<LeadSignalOutcome>> {
    try {
      const moves: LeadScoreMove[] = []
      const outcome = await prisma.$transaction(async (tx) => {
        const created = await tx.crmLeadSignal.createMany({
          data: [
            {
              workspaceId: input.workspaceId,
              leadId: input.leadId,
              kind: input.kind,
              eventKey: input.eventKey,
              source: input.source,
              excerpt: input.excerpt ?? null,
            },
          ],
          skipDuplicates: true,
        })
        if (created.count === 0) {
          return { recorded: false, temperature: null }
        }

        if (input.points !== 0) {
          await tx.crmLeadScoreEvent.createMany({
            data: [
              {
                workspaceId: input.workspaceId,
                leadId: input.leadId,
                ruleId: input.ruleId,
                eventKey: `${input.kind}:${input.eventKey}`,
                points: input.points,
              },
            ],
            skipDuplicates: true,
          })
        }

        const lead = await tx.crmLead.findUnique({
          where: { id: input.leadId },
          select: { scoreManual: true, temperatureManual: true, score: true },
        })
        if (!lead) return { recorded: false, temperature: null }

        const signals = await tx.crmLeadSignal.findMany({
          where: { leadId: input.leadId },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: { kind: true },
        })
        const temperature = temperatureFromSignals(signals)

        await tx.crmLead.update({
          where: { id: input.leadId },
          data: {
            ...(input.interaction ? { lastInteractionAt: new Date() } : {}),
            ...(lead.scoreManual || input.points === 0
              ? {}
              : { score: { increment: input.points } }),
            ...(lead.temperatureManual ? {} : { temperature }),
          },
        })
        await tx.crmLead.updateMany({
          where: { id: input.leadId, score: { lt: 0 } },
          data: { score: 0 },
        })
        if (!lead.scoreManual && input.points !== 0) {
          const fresh = await tx.crmLead.findUnique({
            where: { id: input.leadId },
            select: { score: true },
          })
          moves.push({
            workspaceId: input.workspaceId,
            leadId: input.leadId,
            previousScore: lead.score,
            newScore: fresh?.score ?? lead.score,
            reason: input.kind,
            eventKey: `${input.kind}:${input.eventKey}`,
          })
        }
        return {
          recorded: true,
          temperature: lead.temperatureManual ? null : temperature,
        }
      })
      for (const move of moves) void emitLeadScoreChanged(move)
      return ok(outcome)
    } catch (error) {
      return err(dbError('Failed to record the lead signal', error))
    }
  },

  /** Temperature the signals of a lead add up to (for "back to automatic"). */
  async automaticTemperature(
    leadId: string,
  ): Promise<Result<CrmLeadTemperature>> {
    try {
      const signals = await prisma.crmLeadSignal.findMany({
        where: { leadId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { kind: true },
      })
      return ok(temperatureFromSignals(signals))
    } catch (error) {
      return err(dbError('Failed to read the lead signals', error))
    }
  },

  async listByLead(leadId: string, take = 50) {
    try {
      const rows = await prisma.crmLeadSignal.findMany({
        where: { leadId },
        orderBy: { createdAt: 'desc' },
        take,
      })
      return ok(rows)
    } catch (error) {
      return err(dbError('Failed to list the lead signals', error))
    }
  },

  /**
   * Open leads without interaction since `before` that were not marked idle
   * since then either, so each stretch of silence is penalised once.
   */
  async listIdleLeads(
    before: Date,
    limit: number,
  ): Promise<Result<{ id: string; workspaceId: string }[]>> {
    try {
      const rows = await prisma.$queryRaw<
        { id: string; workspace_id: string }[]
      >`
        SELECT l.id, l.workspace_id FROM crm_leads l
        WHERE l.deleted_at IS NULL
          AND l.stage NOT IN ('WON', 'LOST')
          AND COALESCE(l.last_interaction_at, l.created_at) < ${before}
          AND NOT EXISTS (
            SELECT 1 FROM crm_lead_signals s
            WHERE s.lead_id = l.id
              AND s.kind = 'no_interaction'
              AND s.created_at >= ${before}
          )
        ORDER BY l.created_at ASC
        LIMIT ${limit}`
      return ok(
        rows.map((row) => ({ id: row.id, workspaceId: row.workspace_id })),
      )
    } catch (error) {
      return err(dbError('Failed to list the idle leads', error))
    }
  },
}
