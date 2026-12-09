import { describeDelivery } from '@/src/lib/crm-campaign-delivery'
import {
  effectiveProbability,
  weightedAmount,
} from '@/src/lib/crm-close-forecast'
import { noteExcerpt } from '@/src/lib/crm-note-excerpt'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import type {
  CrmLeadLinkOptionDTO,
  CrmLeadLinksDTO,
} from '@/types/crm-lead-links'
import { dbError } from './db-error'

const NOTES_PREVIEW = 3

export const CrmLeadLinksRepository = {
  async read(
    leadId: string,
    workspaceId: string,
  ): Promise<Result<CrmLeadLinksDTO | null>> {
    try {
      const lead = await prisma.crmLead.findFirst({
        where: { id: leadId, workspaceId, deletedAt: null },
        select: {
          score: true,
          linkedCompany: { select: { id: true, name: true } },
          convertedPerson: { select: { id: true, name: true } },
          opportunities: {
            where: { workspaceId, deletedAt: null },
            orderBy: { createdAt: 'desc' },
            select: {
              id: true,
              name: true,
              amount: true,
              productId: true,
              lossReason: true,
              product: { select: { name: true } },
              closeDate: true,
              probability: true,
              stage: {
                select: { name: true, category: true, probability: true },
              },
              pipeline: { select: { name: true } },
            },
          },
          proposals: {
            where: { deletedAt: null },
            orderBy: { createdAt: 'desc' },
            select: { id: true, name: true, status: true },
          },
          interestProducts: {
            select: { product: { select: { id: true, name: true } } },
          },
          notes: {
            where: { deletedAt: null },
            orderBy: { createdAt: 'desc' },
            select: { id: true, title: true, body: true, createdAt: true },
          },
          scoreEvents: { select: { points: true } },
        },
      })
      if (!lead) return ok(null)

      const [recipients, submission, referral] = await Promise.all([
        prisma.crmCampaignRecipient.findMany({
          where: { leadId, workspaceId },
          orderBy: { createdAt: 'desc' },
          take: 10,
          select: {
            createdAt: true,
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
            convertedAt: true,
            campaign: { select: { id: true, name: true } },
          },
        }),
        prisma.crmFormSubmission.findFirst({
          where: { createdLeadId: leadId },
          orderBy: { createdAt: 'asc' },
          select: { form: { select: { name: true } } },
        }),
        prisma.whatsAppAdReferral.findFirst({
          where: { leadId, workspaceId },
          orderBy: { receivedAt: 'asc' },
          select: { headline: true, sourceType: true },
        }),
      ])

      return ok({
        company: lead.linkedCompany,
        person: lead.convertedPerson,
        opportunities: lead.opportunities.map((o) => ({
          id: o.id,
          name: o.name,
          amount: o.amount === null ? null : Number(o.amount),
          stageName: o.stage.name,
          pipelineName: o.pipeline.name,
          stageCategory: o.stage.category,
          productId: o.productId,
          productName: o.product?.name ?? null,
          lossReason: o.lossReason,
          closeDate: o.closeDate ? o.closeDate.toISOString() : null,
          probability: effectiveProbability(o.probability, o.stage.probability),
          weightedAmount: weightedAmount(
            o.amount === null ? null : Number(o.amount),
            effectiveProbability(o.probability, o.stage.probability),
          ),
        })),
        proposals: lead.proposals,
        campaigns: recipients.map((r) => ({
          id: r.campaign.id,
          name: r.campaign.name,
          emailStatus: r.emailStatus,
          whatsappStatus: r.whatsappStatus,
          deliveries: [
            describeDelivery('WHATSAPP', {
              status: r.whatsappStatus,
              sentAt: r.whatsappSentAt,
              deliveredAt: r.whatsappDeliveredAt,
              readAt: r.whatsappReadAt,
              clickedAt: r.whatsappClickedAt,
              repliedAt: r.whatsappRepliedAt,
            }),
            describeDelivery('EMAIL', {
              status: r.emailStatus,
              sentAt: r.emailSentAt,
              deliveredAt: r.emailDeliveredAt,
              openedAt: r.emailOpenedAt,
              clickedAt: r.emailClickedAt,
              bouncedAt: r.emailBouncedAt,
            }),
          ].filter((d) => d !== null),
          sentAt: (
            r.whatsappSentAt ??
            r.emailSentAt ??
            r.createdAt
          ).toISOString(),
          converted: r.convertedAt !== null,
        })),
        interestProducts: lead.interestProducts.map((i) => i.product),
        notes: {
          total: lead.notes.length,
          latest: lead.notes.slice(0, NOTES_PREVIEW).map((n) => ({
            id: n.id,
            title: n.title,
            preview: noteExcerpt(n.body),
            createdAt: n.createdAt.toISOString(),
          })),
        },
        score: {
          total: lead.score,
          events: lead.scoreEvents.length,
        },
        origin: {
          formName: submission?.form.name ?? null,
          adHeadline: referral?.headline ?? null,
          adSourceType: referral?.sourceType ?? null,
        },
      })
    } catch (error) {
      return err(dbError('Failed to read CRM lead links', error))
    }
  },

  async setCompany(
    leadId: string,
    workspaceId: string,
    companyId: string | null,
    actorId: string,
  ): Promise<Result<{ companyFound: boolean }>> {
    try {
      if (companyId) {
        const company = await prisma.crmCompany.findFirst({
          where: { id: companyId, workspaceId, deletedAt: null },
          select: { id: true },
        })
        if (!company) return ok({ companyFound: false })
      }
      await prisma.crmLead.update({
        where: { id: leadId },
        data: { companyId, updatedById: actorId },
      })
      return ok({ companyFound: true })
    } catch (error) {
      return err(dbError('Failed to set CRM lead company', error))
    }
  },

  /** Links (or unlinks, `leadId` null) an opportunity of the workspace. */
  async setOpportunityLead(
    opportunityId: string,
    workspaceId: string,
    leadId: string | null,
    onlyIfLead?: string,
  ): Promise<Result<{ found: boolean }>> {
    try {
      const result = await prisma.crmOpportunity.updateMany({
        where: {
          id: opportunityId,
          workspaceId,
          deletedAt: null,
          ...(onlyIfLead ? { leadId: onlyIfLead } : {}),
        },
        data: { leadId },
      })
      return ok({ found: result.count > 0 })
    } catch (error) {
      return err(dbError('Failed to link CRM opportunity to lead', error))
    }
  },

  async options(
    workspaceId: string,
    kind: 'company' | 'opportunity',
    q: string | undefined,
  ): Promise<Result<CrmLeadLinkOptionDTO[]>> {
    try {
      const contains = q
        ? { contains: q, mode: 'insensitive' as const }
        : undefined
      if (kind === 'company') {
        const rows = await prisma.crmCompany.findMany({
          where: {
            workspaceId,
            deletedAt: null,
            ...(contains ? { name: contains } : {}),
          },
          orderBy: { name: 'asc' },
          take: 20,
          select: { id: true, name: true },
        })
        return ok(rows.map((r) => ({ id: r.id, label: r.name, hint: null })))
      }
      const rows = await prisma.crmOpportunity.findMany({
        where: {
          workspaceId,
          deletedAt: null,
          ...(contains ? { name: contains } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: {
          id: true,
          name: true,
          leadId: true,
          stage: { select: { name: true } },
        },
      })
      return ok(
        rows.map((r) => ({
          id: r.id,
          label: r.name,
          hint: r.leadId
            ? `${r.stage.name} · já ligada a outro lead`
            : r.stage.name,
        })),
      )
    } catch (error) {
      return err(dbError('Failed to list CRM lead link options', error))
    }
  },
}
