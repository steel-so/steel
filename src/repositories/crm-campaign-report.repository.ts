import type { CrmLeadTemperature, Prisma } from '@prisma/client'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { dbError } from './db-error'

/**
 * Read-only queries behind the campaigns report (CRM > Relatórios). All
 * scoped to one workspace; soft-deleted records never show up. `in` lists
 * are chunked so a large audience never exceeds the bind-parameter limit.
 */

const CHUNK = 5_000

function chunks<T>(items: readonly T[]): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += CHUNK) {
    out.push(items.slice(i, i + CHUNK))
  }
  return out
}

export interface ReportCampaignRow {
  id: string
  name: string
  status: string
  startAt: Date | null
  createdAt: Date
  emailEnabled: boolean
  whatsappEnabled: boolean
  productId: string | null
  investmentAmount: number | null
}

export interface ReportRecipientRow {
  campaignId: string
  leadId: string | null
  personId: string | null
  emailStatus: string
  emailSentAt: Date | null
  emailDeliveredAt: Date | null
  emailOpenedAt: Date | null
  emailClickedAt: Date | null
  emailBouncedAt: Date | null
  whatsappStatus: string
  whatsappSentAt: Date | null
  whatsappDeliveredAt: Date | null
  whatsappReadAt: Date | null
  whatsappClickedAt: Date | null
  whatsappRepliedAt: Date | null
}

export interface ReportTouchRow {
  campaignId: string
  leadId: string | null
  personId: string | null
  at: Date
}

export interface ReportLeadRow {
  id: string
  temperature: CrmLeadTemperature
  stage: string
  source: string | null
  segment: string | null
  state: string | null
  ownerId: string | null
  convertedPersonId: string | null
  closeResult: 'WON' | 'LOST' | null
  closedAt: Date | null
  closedAmount: number | null
}

export interface ReportOpportunityRow {
  id: string
  leadId: string | null
  pointOfContactId: string | null
  createdAt: Date
  amount: number
  wonAt: Date | null
  lostAt: Date | null
  category: 'OPEN' | 'WON' | 'LOST'
}

export interface ReportProposalRow {
  id: string
  opportunityId: string | null
  leadId: string | null
  sentAt: Date | null
}

export interface CampaignReportQuery {
  from: Date
  to: Date
  campaignIds?: string[]
  productIds?: string[]
  channels?: ('EMAIL' | 'WHATSAPP')[]
}

const earliest = (...dates: (Date | null)[]): Date | null => {
  const present = dates.filter((d): d is Date => d !== null)
  return present.length === 0
    ? null
    : new Date(Math.min(...present.map((d) => d.getTime())))
}

export const CrmCampaignReportRepository = {
  /**
   * Campaigns that went out (not drafts) and started in the period; a
   * campaign without `startAt` counts by its creation date.
   */
  async listCampaigns(
    workspaceId: string,
    query: CampaignReportQuery,
  ): Promise<Result<ReportCampaignRow[]>> {
    try {
      const and: Prisma.CrmCampaignWhereInput[] = [
        {
          OR: [
            { startAt: { gte: query.from, lte: query.to } },
            { startAt: null, createdAt: { gte: query.from, lte: query.to } },
          ],
        },
      ]
      if (query.channels && query.channels.length > 0) {
        and.push({
          OR: query.channels.map((channel) =>
            channel === 'EMAIL'
              ? { emailEnabled: true }
              : { whatsappEnabled: true },
          ),
        })
      }
      const rows = await prisma.crmCampaign.findMany({
        where: {
          workspaceId,
          deletedAt: null,
          status: { not: 'DRAFT' },
          ...(query.campaignIds?.length
            ? { id: { in: query.campaignIds } }
            : {}),
          ...(query.productIds?.length
            ? { productId: { in: query.productIds } }
            : {}),
          AND: and,
        },
        select: {
          id: true,
          name: true,
          status: true,
          startAt: true,
          createdAt: true,
          emailEnabled: true,
          whatsappEnabled: true,
          productId: true,
          investmentAmount: true,
        },
        orderBy: [{ startAt: 'desc' }, { createdAt: 'desc' }],
      })
      return ok(
        rows.map((row) => ({
          ...row,
          investmentAmount:
            row.investmentAmount === null ? null : Number(row.investmentAmount),
        })),
      )
    } catch (error) {
      return err(dbError('Failed to list campaigns for the report', error))
    }
  },

  async countRecipients(campaignIds: string[]): Promise<Result<number>> {
    try {
      return ok(
        await prisma.crmCampaignRecipient.count({
          where: { campaignId: { in: campaignIds } },
        }),
      )
    } catch (error) {
      return err(dbError('Failed to count campaign recipients', error))
    }
  },

  async listRecipients(
    campaignIds: string[],
  ): Promise<Result<ReportRecipientRow[]>> {
    try {
      return ok(
        await prisma.crmCampaignRecipient.findMany({
          where: { campaignId: { in: campaignIds } },
          select: {
            campaignId: true,
            leadId: true,
            personId: true,
            emailStatus: true,
            emailSentAt: true,
            emailDeliveredAt: true,
            emailOpenedAt: true,
            emailClickedAt: true,
            emailBouncedAt: true,
            whatsappStatus: true,
            whatsappSentAt: true,
            whatsappDeliveredAt: true,
            whatsappReadAt: true,
            whatsappClickedAt: true,
            whatsappRepliedAt: true,
          },
        }),
      )
    } catch (error) {
      return err(dbError('Failed to list campaign recipients', error))
    }
  },

  /** Conversions of the given campaigns that identify a lead or a person. */
  async listConversionTouches(
    campaignIds: string[],
  ): Promise<Result<ReportTouchRow[]>> {
    try {
      const rows = await prisma.crmCampaignConversion.findMany({
        where: {
          campaignId: { in: campaignIds },
          OR: [{ leadId: { not: null } }, { personId: { not: null } }],
        },
        select: {
          campaignId: true,
          leadId: true,
          personId: true,
          createdAt: true,
        },
      })
      return ok(
        rows.map((row) => ({
          campaignId: row.campaignId,
          leadId: row.leadId,
          personId: row.personId,
          at: row.createdAt,
        })),
      )
    } catch (error) {
      return err(dbError('Failed to list campaign conversions', error))
    }
  },

  /**
   * Every touch (message sent or conversion) the workspace's campaigns made
   * on these leads and people, so the first one wins whatever the campaign.
   */
  async listTouches(
    workspaceId: string,
    leadIds: string[],
    personIds: string[],
  ): Promise<Result<ReportTouchRow[]>> {
    try {
      const touches: ReportTouchRow[] = []
      const campaignScope = { workspaceId, deletedAt: null }

      const identity = [
        ...chunks(leadIds).map((ids) => ({ leadId: { in: ids } })),
        ...chunks(personIds).map((ids) => ({ personId: { in: ids } })),
      ]
      for (const where of identity) {
        const [recipients, conversions] = await Promise.all([
          prisma.crmCampaignRecipient.findMany({
            where: {
              ...where,
              campaign: campaignScope,
              OR: [
                { emailSentAt: { not: null } },
                { whatsappSentAt: { not: null } },
              ],
            },
            select: {
              campaignId: true,
              leadId: true,
              personId: true,
              emailSentAt: true,
              whatsappSentAt: true,
            },
          }),
          prisma.crmCampaignConversion.findMany({
            where: { ...where, campaign: campaignScope },
            select: {
              campaignId: true,
              leadId: true,
              personId: true,
              createdAt: true,
            },
          }),
        ])
        for (const row of recipients) {
          const at = earliest(row.emailSentAt, row.whatsappSentAt)
          if (at) {
            touches.push({
              campaignId: row.campaignId,
              leadId: row.leadId,
              personId: row.personId,
              at,
            })
          }
        }
        for (const row of conversions) {
          touches.push({
            campaignId: row.campaignId,
            leadId: row.leadId,
            personId: row.personId,
            at: row.createdAt,
          })
        }
      }
      return ok(touches)
    } catch (error) {
      return err(dbError('Failed to list campaign touches', error))
    }
  },

  /** Leads by id, plus the leads these people were converted from. */
  async listLeads(
    workspaceId: string,
    leadIds: string[],
    personIds: string[],
  ): Promise<Result<ReportLeadRow[]>> {
    try {
      const byId = new Map<string, ReportLeadRow>()
      const wheres: Prisma.CrmLeadWhereInput[] = [
        ...chunks(leadIds).map((ids) => ({ id: { in: ids } })),
        ...chunks(personIds).map((ids) => ({
          convertedPersonId: { in: ids },
        })),
      ]
      for (const where of wheres) {
        const rows = await prisma.crmLead.findMany({
          where: { workspaceId, deletedAt: null, ...where },
          select: {
            id: true,
            temperature: true,
            stage: true,
            source: true,
            segment: true,
            state: true,
            ownerId: true,
            convertedPersonId: true,
            closeResult: true,
            closedAt: true,
            closedAmount: true,
          },
        })
        for (const row of rows) {
          byId.set(row.id, {
            ...row,
            closedAmount:
              row.closedAmount === null ? null : Number(row.closedAmount),
          })
        }
      }
      return ok([...byId.values()])
    } catch (error) {
      return err(dbError('Failed to list leads for the report', error))
    }
  },

  async listTeamMemberIds(
    workspaceId: string,
    teamIds: string[],
  ): Promise<Result<string[]>> {
    try {
      const members = await prisma.whatsAppTeamMember.findMany({
        where: { teamId: { in: teamIds }, team: { workspaceId } },
        select: { userId: true },
      })
      return ok([...new Set(members.map((member) => member.userId))])
    } catch (error) {
      return err(dbError('Failed to list team members for the report', error))
    }
  },

  /** Statuses of the customers each lead turned into. */
  async listCustomerStatusByLead(
    workspaceId: string,
    leadIds: string[],
  ): Promise<Result<Map<string, string[]>>> {
    try {
      const byLead = new Map<string, string[]>()
      for (const ids of chunks(leadIds)) {
        const rows = await prisma.crmCustomer.findMany({
          where: { workspaceId, sourceLeadId: { in: ids } },
          select: { sourceLeadId: true, status: true },
        })
        for (const row of rows) {
          if (!row.sourceLeadId) continue
          byLead.set(row.sourceLeadId, [
            ...(byLead.get(row.sourceLeadId) ?? []),
            row.status,
          ])
        }
      }
      return ok(byLead)
    } catch (error) {
      return err(dbError('Failed to list customers for the report', error))
    }
  },

  async listOpportunities(
    workspaceId: string,
    leadIds: string[],
    personIds: string[],
  ): Promise<Result<ReportOpportunityRow[]>> {
    try {
      const byId = new Map<string, ReportOpportunityRow>()
      const wheres: Prisma.CrmOpportunityWhereInput[] = [
        ...chunks(leadIds).map((ids) => ({ leadId: { in: ids } })),
        ...chunks(personIds).map((ids) => ({
          pointOfContactId: { in: ids },
        })),
      ]
      for (const where of wheres) {
        const rows = await prisma.crmOpportunity.findMany({
          where: { workspaceId, deletedAt: null, ...where },
          select: {
            id: true,
            leadId: true,
            pointOfContactId: true,
            createdAt: true,
            amount: true,
            wonAt: true,
            stageChangedAt: true,
            updatedAt: true,
            stage: { select: { category: true } },
          },
        })
        for (const row of rows) {
          const category = row.stage.category
          byId.set(row.id, {
            id: row.id,
            leadId: row.leadId,
            pointOfContactId: row.pointOfContactId,
            createdAt: row.createdAt,
            amount: row.amount === null ? 0 : Number(row.amount),
            wonAt: category === 'WON' ? (row.wonAt ?? row.updatedAt) : null,
            lostAt:
              category === 'LOST'
                ? (row.stageChangedAt ?? row.updatedAt)
                : null,
            category,
          })
        }
      }
      return ok([...byId.values()])
    } catch (error) {
      return err(dbError('Failed to list opportunities for the report', error))
    }
  },

  /** Proposals that were sent and hang on these opportunities or leads. */
  async listSentProposals(
    workspaceId: string,
    opportunityIds: string[],
    leadIds: string[],
  ): Promise<Result<ReportProposalRow[]>> {
    try {
      const byId = new Map<string, ReportProposalRow>()
      const wheres: Prisma.CrmProposalWhereInput[] = [
        ...chunks(opportunityIds).map((ids) => ({
          opportunityId: { in: ids },
        })),
        ...chunks(leadIds).map((ids) => ({ leadId: { in: ids } })),
      ]
      for (const where of wheres) {
        const rows = await prisma.crmProposal.findMany({
          where: {
            workspaceId,
            deletedAt: null,
            sentAt: { not: null },
            ...where,
          },
          select: { id: true, opportunityId: true, leadId: true, sentAt: true },
        })
        for (const row of rows) byId.set(row.id, row)
      }
      return ok([...byId.values()])
    } catch (error) {
      return err(dbError('Failed to list proposals for the report', error))
    }
  },
}
