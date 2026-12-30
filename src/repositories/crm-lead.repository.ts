import type {
  CrmLead,
  CrmLeadContactAttempt,
  CrmLeadContactChannel,
  CrmLeadContactOutcome,
  CrmLeadMeeting,
  CrmLeadMeetingFormat,
  CrmLeadProposalFormat,
  CrmLeadProposalPresentation,
  CrmLeadQualification,
  CrmLeadReopening,
  CrmLeadStage,
  CrmLeadTemperature,
  CrmOpportunityLossReason,
  Prisma,
} from '@prisma/client'
import { crmLeadReopenNotAllowed, notFound } from '@/src/errors'
import {
  CRM_LEAD_LOSS_CLEARED,
  crmLeadLossLabel,
} from '@/src/lib/crm-lead-loss'
import type { QueryWindow } from '@/src/lib/page-window'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { LEAD_SNAPSHOT_FIELDS } from './crm-lead-stage-event.repository'
import { dbError } from './db-error'

/** The row `crm_lead_stage_events` gets alongside a stage change. */
export interface CrmLeadStageEventInput {
  mode: 'MANUAL' | 'AUTOMATIC'
  /** Automation event key (`LeadAutomationEvent`); null for manual moves. */
  event?: string | null
  /** Where the move came from: `manual`, `contact-attempt`, `whatsapp`… */
  source: string
  refId?: string | null
  actorId?: string | null
  /** Extra undo data merged over the captured lead fields. */
  snapshot?: Record<string, unknown>
}

function snapshotOf(lead: CrmLead, extra?: Record<string, unknown>) {
  const captured: Record<string, unknown> = {}
  for (const field of LEAD_SNAPSHOT_FIELDS) captured[field] = lead[field]
  return JSON.parse(JSON.stringify({ ...captured, ...extra }))
}

function stageEventData(
  lead: CrmLead,
  updated: CrmLead,
  event: CrmLeadStageEventInput,
): Prisma.CrmLeadStageEventUncheckedCreateInput {
  return {
    leadId: lead.id,
    workspaceId: lead.workspaceId,
    fromStage: lead.stage,
    toStage: updated.stage,
    mode: event.mode,
    event: event.event ?? null,
    source: event.source,
    refId: event.refId ?? null,
    actorId: event.actorId ?? null,
    previousSnapshot: snapshotOf(lead, event.snapshot),
  }
}

export const CrmLeadRepository = {
  async listByWorkspace(
    workspaceId: string,
    filters?: {
      stage?: CrmLeadStage
      ownerId?: string
      createdAt?: { gte?: Date; lte?: Date }
      page?: QueryWindow
    },
  ): Promise<Result<CrmLead[]>> {
    try {
      const leads = await prisma.crmLead.findMany({
        where: {
          workspaceId,
          deletedAt: null,
          ...(filters?.stage ? { stage: filters.stage } : {}),
          ...(filters?.ownerId ? { ownerId: filters.ownerId } : {}),
          ...(filters?.createdAt &&
          (filters.createdAt.gte || filters.createdAt.lte)
            ? { createdAt: filters.createdAt }
            : {}),
        },
        orderBy: [{ position: 'asc' }, { id: 'asc' }],
        ...filters?.page,
      })
      return ok(leads)
    } catch (error) {
      return err(dbError('Failed to list CRM leads', error))
    }
  },

  async findById(id: string, workspaceId: string): Promise<Result<CrmLead>> {
    try {
      const lead = await prisma.crmLead.findFirst({
        where: { id, workspaceId, deletedAt: null },
      })
      if (!lead) return err(notFound('CrmLead'))
      return ok(lead)
    } catch (error) {
      return err(dbError('Failed to find CRM lead by id', error))
    }
  },

  /**
   * Lead (em qualquer etapa, inclusive fechado; só não excluído) mais antigo da workspace que
   * compartilha ao menos um e-mail (case-insensitive) ou telefone (só
   * dígitos). Base do dedupe de entrada de leads em todos os canais.
   * Espera `emails` em minúsculas e `phones` só com dígitos.
   */
  async findOpenByContacts(
    workspaceId: string,
    contacts: { emails: string[]; phones: string[] },
  ): Promise<Result<CrmLead | null>> {
    if (contacts.emails.length === 0 && contacts.phones.length === 0) {
      return ok(null)
    }
    try {
      const rows = await prisma.$queryRaw<{ id: string }[]>`
        SELECT id FROM crm_leads
        WHERE workspace_id = ${workspaceId}
          AND deleted_at IS NULL
          AND (
            EXISTS (
              SELECT 1 FROM unnest(emails) e
              WHERE lower(trim(e)) = ANY(${contacts.emails}::text[])
            )
            OR EXISTS (
              SELECT 1 FROM unnest(phones) p
              WHERE regexp_replace(p, '[^0-9]', '', 'g') = ANY(${contacts.phones}::text[])
            )
          )
        ORDER BY created_at ASC
        LIMIT 1
      `
      if (rows.length === 0) return ok(null)
      const lead = await prisma.crmLead.findUnique({
        where: { id: rows[0].id },
      })
      return ok(lead)
    } catch (error) {
      return err(dbError('Failed to find open CRM lead by contacts', error))
    }
  },

  /**
   * Which of these contact keys already exist in the workspace (active
   * leads only): e-mails (lowercase), phones (digits only) and company
   * domains (lowercase host). A domain matches the host of a lead e-mail or
   * website, or the domain of a CRM company. Returns only the matched keys
   * (a subset of the input), never lead data.
   */
  async findMatchingContactKeys(
    workspaceId: string,
    keys: { emails: string[]; phones: string[]; domains: string[] },
  ): Promise<
    Result<{ emails: Set<string>; phones: Set<string>; domains: Set<string> }>
  > {
    try {
      const [emails, phones, domains] = await Promise.all([
        keys.emails.length === 0
          ? []
          : prisma.$queryRaw<{ key: string }[]>`
              SELECT DISTINCT lower(trim(e)) AS key
              FROM crm_leads, unnest(emails) e
              WHERE workspace_id = ${workspaceId}
                AND deleted_at IS NULL
                AND lower(trim(e)) = ANY(${keys.emails}::text[])
            `,
        keys.phones.length === 0
          ? []
          : prisma.$queryRaw<{ key: string }[]>`
              SELECT DISTINCT regexp_replace(p, '[^0-9]', '', 'g') AS key
              FROM crm_leads, unnest(phones) p
              WHERE workspace_id = ${workspaceId}
                AND deleted_at IS NULL
                AND regexp_replace(p, '[^0-9]', '', 'g') = ANY(${keys.phones}::text[])
            `,
        keys.domains.length === 0
          ? []
          : prisma.$queryRaw<{ key: string }[]>`
              SELECT key FROM (
                SELECT split_part(lower(trim(e)), '@', 2) AS key
                FROM crm_leads, unnest(emails) e
                WHERE workspace_id = ${workspaceId} AND deleted_at IS NULL
                UNION
                SELECT regexp_replace(
                  lower(trim(website)),
                  '^(https?://)?(www\\.)?([^/:?#]+).*$',
                  '\\3'
                ) AS key
                FROM crm_leads
                WHERE workspace_id = ${workspaceId}
                  AND deleted_at IS NULL
                  AND website IS NOT NULL
                UNION
                SELECT lower(trim(domain)) AS key
                FROM crm_companies
                WHERE workspace_id = ${workspaceId}
                  AND deleted_at IS NULL
                  AND domain IS NOT NULL
              ) hosts
              WHERE key = ANY(${keys.domains}::text[])
            `,
      ])
      return ok({
        emails: new Set(emails.map((r) => r.key)),
        phones: new Set(phones.map((r) => r.key)),
        domains: new Set(domains.map((r) => r.key)),
      })
    } catch (error) {
      return err(dbError('Failed to match CRM lead contacts', error))
    }
  },

  /**
   * Which of these external ids were already imported from `source`. Deleted
   * leads count on purpose (the unique key still holds them, and a lead the
   * team removed must not come back with the next import).
   */
  async findExistingExternalIds(
    workspaceId: string,
    source: string,
    externalIds: string[],
  ): Promise<Result<Set<string>>> {
    try {
      const rows = await prisma.crmLead.findMany({
        where: {
          workspaceId,
          externalSource: source,
          externalId: { in: externalIds },
        },
        select: { externalId: true },
      })
      return ok(
        new Set(rows.flatMap((r) => (r.externalId ? [r.externalId] : []))),
      )
    } catch (error) {
      return err(dbError('Failed to find imported CRM leads', error))
    }
  },

  /**
   * E-mails of the active leads imported from `source`, by external id (the
   * import list gets them without spending credits). Removed leads are left
   * out: a lead the team deleted must not be put back on a list.
   */
  async findEmailsByExternalIds(
    workspaceId: string,
    source: string,
    externalIds: string[],
  ): Promise<Result<Map<string, { name: string; emails: string[] }>>> {
    try {
      const rows = await prisma.crmLead.findMany({
        where: {
          workspaceId,
          externalSource: source,
          externalId: { in: externalIds },
          deletedAt: null,
        },
        select: { externalId: true, name: true, emails: true },
      })
      const byId = new Map<string, { name: string; emails: string[] }>()
      for (const row of rows) {
        if (row.externalId) {
          byId.set(row.externalId, { name: row.name, emails: row.emails })
        }
      }
      return ok(byId)
    } catch (error) {
      return err(dbError('Failed to find e-mails of imported CRM leads', error))
    }
  },

  /**
   * Appends phones to the lead imported from an external system, skipping
   * numbers it already has (compared by digits). No intake, no notifications.
   * `found=false` = no such lead; `added` = numbers actually appended.
   */
  async appendPhonesByExternalId(
    workspaceId: string,
    source: string,
    externalId: string,
    phones: string[],
  ): Promise<Result<{ found: boolean; added: number; name?: string }>> {
    try {
      const lead = await prisma.crmLead.findFirst({
        where: { workspaceId, externalSource: source, externalId },
        select: { id: true, phones: true, name: true },
      })
      if (!lead) return ok({ found: false, added: 0 })
      const digits = (value: string) => value.replace(/\D/g, '')
      const known = new Set(lead.phones.map(digits))
      const fresh: string[] = []
      for (const phone of phones) {
        const key = digits(phone)
        if (!key || known.has(key)) continue
        known.add(key)
        fresh.push(phone)
      }
      if (fresh.length === 0) {
        return ok({ found: true, added: 0, name: lead.name })
      }
      await prisma.crmLead.update({
        where: { id: lead.id },
        data: { phones: { push: fresh } },
      })
      return ok({ found: true, added: fresh.length, name: lead.name })
    } catch (error) {
      return err(dbError('Failed to append phones to CRM lead', error))
    }
  },

  async create(data: {
    workspaceId: string
    createdById: string
    name: string
    emails?: string[]
    phones?: string[]
    company?: string
    jobTitle?: string
    city?: string
    state?: string
    segment?: string
    website?: string
    linkedin?: string
    source?: string
    channel?: string
    campaign?: string
    companyId?: string
    score: number
    ownerId?: string | null
    externalSource?: string
    externalId?: string
  }): Promise<Result<CrmLead>> {
    try {
      const position = await prisma.crmLead.count({
        where: { workspaceId: data.workspaceId, deletedAt: null },
      })
      const lead = await prisma.crmLead.create({ data: { ...data, position } })
      return ok(lead)
    } catch (error) {
      return err(dbError('Failed to create CRM lead', error))
    }
  },

  async update(
    id: string,
    data: {
      name?: string
      emails?: string[]
      phones?: string[]
      company?: string
      jobTitle?: string
      city?: string
      state?: string
      segment?: string
      website?: string
      linkedin?: string
      source?: string
      channel?: string
      campaign?: string
      stage?: CrmLeadStage
      /** Field-rules score; the points earned from engagement events
       * (`crm_lead_score_events`) are added on top, so a recompute never
       * drops them. */
      score?: number
      /** Hand-edited score, stored as is (no event points added on top). */
      manualScore?: number
      scoreManual?: boolean
      temperature?: CrmLeadTemperature
      temperatureManual?: boolean
      ownerId?: string | null
      convertedPersonId?: string
      closeResult?: 'WON' | 'LOST'
      closedAt?: Date
      contractSignedAt?: Date
      billingType?: 'ONE_TIME' | 'MONTHLY' | 'YEARLY'
      closedAmount?: number
      lostReason?: string | null
      lostNote?: string | null
      retryAt?: Date | null
      lossReason?: CrmOpportunityLossReason | null
      lossDetail?: string | null
      lossResumeAt?: Date | null
      updatedById?: string
    },
    /** When given, the stage change and its history row commit together. */
    stageEvent?: CrmLeadStageEventInput,
  ): Promise<Result<CrmLead>> {
    try {
      let score = data.score
      if (score !== undefined) {
        const earned = await prisma.crmLeadScoreEvent.aggregate({
          where: { leadId: id },
          _sum: { points: true },
        })
        score += earned._sum.points ?? 0
      }
      const { manualScore, ...rest } = data
      if (stageEvent) {
        return CrmLeadRepository.moveStage(
          id,
          { ...rest, score: manualScore ?? score },
          stageEvent,
        )
      }
      const lead = await prisma.crmLead.update({
        where: { id },
        data: { ...rest, score: manualScore ?? score },
      })
      return ok(lead)
    } catch (error) {
      return err(dbError('Failed to update CRM lead', error))
    }
  },

  /**
   * Applies `data` (which carries the new stage) and writes the matching
   * `crm_lead_stage_events` row in one transaction. Takes raw Prisma data so
   * a move can also clear the closing fields.
   */
  async moveStage(
    id: string,
    data: Prisma.CrmLeadUncheckedUpdateInput,
    stageEvent: CrmLeadStageEventInput,
  ): Promise<Result<CrmLead>> {
    try {
      const lead = await prisma.$transaction(async (tx) => {
        const before = await tx.crmLead.findUniqueOrThrow({ where: { id } })
        const updated = await tx.crmLead.update({ where: { id }, data })
        await tx.crmLeadStageEvent.create({
          data: stageEventData(before, updated, stageEvent),
        })
        return updated
      })
      return ok(lead)
    } catch (error) {
      return err(dbError('Failed to move CRM lead stage', error))
    }
  },

  async softDelete(id: string): Promise<Result<void>> {
    try {
      await prisma.crmLead.update({
        where: { id },
        data: { deletedAt: new Date() },
      })
      return ok(undefined)
    } catch (error) {
      return err(dbError('Failed to delete CRM lead', error))
    }
  },

  async reorder(
    workspaceId: string,
    orderedIds: string[],
  ): Promise<Result<void>> {
    try {
      await prisma.$transaction(
        orderedIds.map((id, position) =>
          prisma.crmLead.update({
            where: { id, workspaceId },
            data: { position },
          }),
        ),
      )
      return ok(undefined)
    } catch (error) {
      return err(dbError('Failed to reorder CRM leads', error))
    }
  },

  // --- 01/02: tentativas e contatos efetivos ---

  async createContactAttempt(data: {
    leadId: string
    workspaceId: string
    createdById: string
    contactedWith: string
    channel: CrmLeadContactChannel
    outcome: CrmLeadContactOutcome
    occurredAt: Date
    note?: string
  }): Promise<Result<CrmLeadContactAttempt>> {
    try {
      const attempt = await prisma.crmLeadContactAttempt.create({ data })
      return ok(attempt)
    } catch (error) {
      return err(dbError('Failed to create CRM lead contact attempt', error))
    }
  },

  async findRecentConversationAttempt(
    leadId: string,
    conversationId: string,
    since: Date,
  ): Promise<Result<CrmLeadContactAttempt | null>> {
    try {
      const attempt = await prisma.crmLeadContactAttempt.findFirst({
        where: {
          leadId,
          note: { contains: conversationId },
          occurredAt: { gte: since },
        },
        orderBy: { occurredAt: 'desc' },
      })
      return ok(attempt)
    } catch (error) {
      return err(dbError('Failed to find CRM lead contact attempt', error))
    }
  },

  async listContactAttempts(
    leadId: string,
  ): Promise<Result<CrmLeadContactAttempt[]>> {
    try {
      const attempts = await prisma.crmLeadContactAttempt.findMany({
        where: { leadId },
        orderBy: { occurredAt: 'desc' },
      })
      return ok(attempts)
    } catch (error) {
      return err(dbError('Failed to list CRM lead contact attempts', error))
    }
  },

  // --- 02: produtos/serviços de interesse ---

  async setInterestProducts(
    leadId: string,
    productIds: string[],
  ): Promise<Result<void>> {
    try {
      await prisma.$transaction([
        prisma.crmLeadInterestProduct.deleteMany({ where: { leadId } }),
        prisma.crmLeadInterestProduct.createMany({
          data: productIds.map((productId) => ({ leadId, productId })),
        }),
      ])
      return ok(undefined)
    } catch (error) {
      return err(dbError('Failed to set CRM lead interest products', error))
    }
  },

  // --- 03: qualificação (único por lead) ---

  async upsertQualification(data: {
    leadId: string
    qualifiedById: string
    expectedCloseAt?: Date
    decisionMakerName: string
    decisionMakerRole: string
  }): Promise<Result<CrmLeadQualification>> {
    try {
      const qualification = await prisma.crmLeadQualification.upsert({
        where: { leadId: data.leadId },
        create: data,
        update: {
          qualifiedById: data.qualifiedById,
          expectedCloseAt: data.expectedCloseAt,
          decisionMakerName: data.decisionMakerName,
          decisionMakerRole: data.decisionMakerRole,
        },
      })
      return ok(qualification)
    } catch (error) {
      return err(dbError('Failed to upsert CRM lead qualification', error))
    }
  },

  async findQualification(
    leadId: string,
  ): Promise<Result<CrmLeadQualification | null>> {
    try {
      const qualification = await prisma.crmLeadQualification.findUnique({
        where: { leadId },
      })
      return ok(qualification)
    } catch (error) {
      return err(dbError('Failed to find CRM lead qualification', error))
    }
  },

  // --- 04: reuniões ---

  async createMeeting(data: {
    leadId: string
    workspaceId: string
    createdById: string
    scheduledAt: Date
    format: CrmLeadMeetingFormat
    contactPersonId?: string
    contactPersonName?: string
    interestDetails: string
    identifiedNeed: string
  }): Promise<Result<CrmLeadMeeting>> {
    try {
      const meeting = await prisma.crmLeadMeeting.create({ data })
      return ok(meeting)
    } catch (error) {
      return err(dbError('Failed to create CRM lead meeting', error))
    }
  },

  async completeMeeting(
    meetingId: string,
    leadId: string,
    completedAt: Date,
  ): Promise<Result<CrmLeadMeeting>> {
    try {
      const existing = await prisma.crmLeadMeeting.findFirst({
        where: { id: meetingId, leadId },
      })
      if (!existing) return err(notFound('CrmLeadMeeting'))
      const meeting = await prisma.crmLeadMeeting.update({
        where: { id: meetingId },
        data: { completedAt: existing.completedAt ?? completedAt },
      })
      return ok(meeting)
    } catch (error) {
      return err(dbError('Failed to complete CRM lead meeting', error))
    }
  },

  async listMeetings(leadId: string): Promise<Result<CrmLeadMeeting[]>> {
    try {
      const meetings = await prisma.crmLeadMeeting.findMany({
        where: { leadId },
        orderBy: { scheduledAt: 'desc' },
      })
      return ok(meetings)
    } catch (error) {
      return err(dbError('Failed to list CRM lead meetings', error))
    }
  },

  // --- 05: apresentações de proposta ---

  async createProposalPresentation(data: {
    leadId: string
    /** Proposal document (ADR 0063). */
    documentId: string
    createdById: string
    presentedAt: Date
    format: CrmLeadProposalFormat
    amount: number
    interestLevel: 'VERY_LOW' | 'LOW' | 'MEDIUM' | 'HIGH' | 'VERY_HIGH'
    interactionsCount: number
  }): Promise<Result<CrmLeadProposalPresentation>> {
    try {
      const presentation = await prisma.crmLeadProposalPresentation.create({
        data,
      })
      return ok(presentation)
    } catch (error) {
      return err(
        dbError('Failed to create CRM lead proposal presentation', error),
      )
    }
  },

  /** Apresentações do lead — só as do documento `documentId`, quando dado. */
  async listProposalPresentations(
    leadId: string,
    documentId?: string,
  ): Promise<Result<CrmLeadProposalPresentation[]>> {
    try {
      const presentations = await prisma.crmLeadProposalPresentation.findMany({
        where: documentId ? { leadId, documentId } : { leadId },
        orderBy: { presentedAt: 'desc' },
      })
      return ok(presentations)
    } catch (error) {
      return err(
        dbError('Failed to list CRM lead proposal presentations', error),
      )
    }
  },

  /**
   * Reabre um lead perdido numa transação: grava o snapshot da perda em
   * `crm_lead_reopenings` e devolve o lead à etapa `toStage` com os campos
   * de fechamento limpos. A leitura dentro da transação garante que só um
   * lead ainda LOST (desta workspace) é reaberto — corrida com outra
   * reabertura/edição cai em CRM_LEAD_REOPEN_NOT_ALLOWED.
   */
  async reopen(
    leadId: string,
    data: {
      workspaceId: string
      toStage: CrmLeadStage
      reason: string
      reopenedById: string
      stageEvent?: CrmLeadStageEventInput
    },
  ): Promise<Result<CrmLead>> {
    try {
      const lead = await prisma.$transaction(async (tx) => {
        const current = await tx.crmLead.findFirst({
          where: {
            id: leadId,
            workspaceId: data.workspaceId,
            closeResult: 'LOST',
            deletedAt: null,
          },
        })
        if (!current) return null

        await tx.crmLeadReopening.create({
          data: {
            leadId,
            workspaceId: data.workspaceId,
            toStage: data.toStage,
            reason: data.reason,
            previousLostReason: crmLeadLossLabel(current),
            previousLostNote: current.lossDetail ?? current.lostNote,
            previousClosedAt: current.closedAt,
            previousRetryAt: current.lossResumeAt ?? current.retryAt,
            reopenedById: data.reopenedById,
          },
        })

        const reopened = await tx.crmLead.update({
          where: { id: leadId },
          data: {
            stage: data.toStage,
            closeResult: null,
            closedAt: null,
            ...CRM_LEAD_LOSS_CLEARED,
            updatedById: data.reopenedById,
          },
        })
        if (data.stageEvent) {
          await tx.crmLeadStageEvent.create({
            data: stageEventData(current, reopened, data.stageEvent),
          })
        }
        return reopened
      })
      if (!lead) return err(crmLeadReopenNotAllowed())
      return ok(lead)
    } catch (error) {
      return err(dbError('Failed to reopen CRM lead', error))
    }
  },

  async listReopenings(leadId: string): Promise<Result<CrmLeadReopening[]>> {
    try {
      const reopenings = await prisma.crmLeadReopening.findMany({
        where: { leadId },
        orderBy: { createdAt: 'desc' },
      })
      return ok(reopenings)
    } catch (error) {
      return err(dbError('Failed to list CRM lead reopenings', error))
    }
  },
}
