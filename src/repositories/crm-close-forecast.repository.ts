import { notFound } from '@/src/errors'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { dbError } from './db-error'

export interface CloseDatePolicyRow {
  closeDateWarningEnabled: boolean
  closeDateLateStageProbability: number
}

export interface OpenDealWithoutCloseDate {
  id: string
  name: string
  ownerId: string | null
  amount: number | null
  probability: number
  stageName: string
}

export interface OpportunityForecastRow {
  id: string
  closeDate: Date | null
  amount: number | null
  probability: number | null
  stage: { name: string; probability: number; category: string }
}

export const CrmCloseForecastRepository = {
  /** `null` = the workspace never saved CRM settings (defaults apply). */
  async findPolicy(
    workspaceId: string,
  ): Promise<Result<CloseDatePolicyRow | null>> {
    try {
      const row = await prisma.crmSettings.findUnique({
        where: { workspaceId },
        select: {
          closeDateWarningEnabled: true,
          closeDateLateStageProbability: true,
        },
      })
      return ok(row)
    } catch (error) {
      return err(dbError('Failed to read the close date policy', error))
    }
  },

  async upsertPolicy(
    workspaceId: string,
    data: {
      closeDateWarningEnabled?: boolean
      closeDateLateStageProbability?: number
      updatedById: string
    },
  ): Promise<Result<CloseDatePolicyRow>> {
    try {
      const row = await prisma.crmSettings.upsert({
        where: { workspaceId },
        create: { workspaceId, ...data },
        update: data,
        select: {
          closeDateWarningEnabled: true,
          closeDateLateStageProbability: true,
        },
      })
      return ok(row)
    } catch (error) {
      return err(dbError('Failed to save the close date policy', error))
    }
  },

  /** Open deals with no close date: the forecast data-quality bucket. */
  async listOpenWithoutCloseDate(
    workspaceId: string,
  ): Promise<Result<OpenDealWithoutCloseDate[]>> {
    try {
      const rows = await prisma.crmOpportunity.findMany({
        where: {
          workspaceId,
          deletedAt: null,
          closeDate: null,
          stage: { category: 'OPEN' },
        },
        select: {
          id: true,
          name: true,
          ownerId: true,
          amount: true,
          probability: true,
          stage: { select: { name: true, probability: true } },
        },
        orderBy: { createdAt: 'desc' },
      })
      return ok(
        rows.map((row) => ({
          id: row.id,
          name: row.name,
          ownerId: row.ownerId,
          amount: row.amount === null ? null : Number(row.amount),
          probability: row.probability ?? row.stage.probability,
          stageName: row.stage.name,
        })),
      )
    } catch (error) {
      return err(dbError('Failed to list deals without a close date', error))
    }
  },

  async findOpportunity(
    opportunityId: string,
    workspaceId: string,
  ): Promise<Result<OpportunityForecastRow>> {
    try {
      const row = await prisma.crmOpportunity.findFirst({
        where: { id: opportunityId, workspaceId, deletedAt: null },
        select: {
          id: true,
          closeDate: true,
          amount: true,
          probability: true,
          stage: {
            select: { name: true, probability: true, category: true },
          },
        },
      })
      if (!row) return err(notFound('CrmOpportunity'))
      return ok({
        ...row,
        amount: row.amount === null ? null : Number(row.amount),
      })
    } catch (error) {
      return err(dbError('Failed to read the opportunity forecast', error))
    }
  },
}
