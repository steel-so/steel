import type { EmailEngagementCounts } from '@/src/lib/crm-email-click-rate'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { dbError } from './db-error'

/**
 * Delivered e-mails and recipients who clicked (once each), per product.
 * Archived campaigns and deleted issues stay out, like the dashboards.
 */
export const CrmEmailEngagementRepository = {
  async campaigns(workspaceId: string): Promise<Result<EmailEngagementCounts>> {
    const campaign = { workspaceId, deletedAt: null, archivedAt: null }
    try {
      const [delivered, clicked] = await Promise.all([
        prisma.crmCampaignRecipient.count({
          where: { workspaceId, emailDeliveredAt: { not: null }, campaign },
        }),
        prisma.crmCampaignRecipient.count({
          where: {
            workspaceId,
            emailDeliveredAt: { not: null },
            emailClickedAt: { not: null },
            campaign,
          },
        }),
      ])
      return ok({ delivered, clicked })
    } catch (error) {
      return err(dbError('Failed to count CRM campaign e-mail clicks', error))
    }
  },

  /** Issues and welcome steps of every newsletter of the workspace. */
  async newsletters(
    workspaceId: string,
  ): Promise<Result<EmailEngagementCounts>> {
    const issue = { workspaceId, deletedAt: null }
    try {
      const [issueDelivered, issueClicked, welcomeDelivered, welcomeClicked] =
        await Promise.all([
          prisma.crmNewsletterIssueRecipient.count({
            where: { workspaceId, deliveredAt: { not: null }, issue },
          }),
          prisma.crmNewsletterIssueRecipient.count({
            where: {
              workspaceId,
              deliveredAt: { not: null },
              clickedAt: { not: null },
              issue,
            },
          }),
          prisma.crmNewsletterWelcomeDelivery.count({
            where: { workspaceId, deliveredAt: { not: null } },
          }),
          prisma.crmNewsletterWelcomeDelivery.count({
            where: {
              workspaceId,
              deliveredAt: { not: null },
              clickedAt: { not: null },
            },
          }),
        ])
      return ok({
        delivered: issueDelivered + welcomeDelivered,
        clicked: issueClicked + welcomeClicked,
      })
    } catch (error) {
      return err(dbError('Failed to count CRM newsletter e-mail clicks', error))
    }
  },
}
