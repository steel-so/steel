import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { dbError } from './db-error'

/** Names behind the ids a report filter holds, and the options of the filter bar. */

export interface ReportFilterIds {
  campaignIds?: string[]
  teamIds?: string[]
  productIds?: string[]
}

export interface ReportFilterOptionsRaw {
  campaigns: { id: string; name: string }[]
  teams: { id: string; name: string }[]
  products: { id: string; name: string }[]
  segments: string[]
}

const MAX_SEGMENTS = 200

export const CrmReportLookupRepository = {
  /** `id -> name` for the campaigns, teams and products of a filter. */
  async names(
    workspaceId: string,
    ids: ReportFilterIds,
  ): Promise<Result<Record<string, string>>> {
    try {
      const [campaigns, teams, products] = await Promise.all([
        ids.campaignIds?.length
          ? prisma.crmCampaign.findMany({
              where: { workspaceId, id: { in: ids.campaignIds } },
              select: { id: true, name: true },
            })
          : [],
        ids.teamIds?.length
          ? prisma.whatsAppTeam.findMany({
              where: { workspaceId, id: { in: ids.teamIds } },
              select: { id: true, name: true },
            })
          : [],
        ids.productIds?.length
          ? prisma.crmProduct.findMany({
              where: { workspaceId, id: { in: ids.productIds } },
              select: { id: true, name: true },
            })
          : [],
      ])
      const names: Record<string, string> = {}
      for (const row of [...campaigns, ...teams, ...products]) {
        names[row.id] = row.name
      }
      return ok(names)
    } catch (error) {
      return err(dbError('Failed to resolve report filter names', error))
    }
  },

  async filterOptions(
    workspaceId: string,
  ): Promise<Result<ReportFilterOptionsRaw>> {
    try {
      const [campaigns, teams, products, leadSegments, crmSegments] =
        await Promise.all([
          prisma.crmCampaign.findMany({
            where: { workspaceId, deletedAt: null, status: { not: 'DRAFT' } },
            select: { id: true, name: true },
            orderBy: { createdAt: 'desc' },
            take: 500,
          }),
          prisma.whatsAppTeam.findMany({
            where: { workspaceId },
            select: { id: true, name: true },
            orderBy: { name: 'asc' },
          }),
          prisma.crmProduct.findMany({
            where: { workspaceId, deletedAt: null },
            select: { id: true, name: true },
            orderBy: { name: 'asc' },
            take: 500,
          }),
          prisma.crmLead.findMany({
            where: { workspaceId, deletedAt: null, segment: { not: null } },
            select: { segment: true },
            distinct: ['segment'],
            take: MAX_SEGMENTS,
          }),
          prisma.crmSegment.findMany({
            where: { workspaceId },
            select: { name: true },
            orderBy: { name: 'asc' },
            take: MAX_SEGMENTS,
          }),
        ])
      const segments = [
        ...new Set([
          ...crmSegments.map((segment) => segment.name),
          ...leadSegments.flatMap((lead) =>
            lead.segment ? [lead.segment] : [],
          ),
        ]),
      ].sort((a, b) => a.localeCompare(b, 'pt-BR'))
      return ok({ campaigns, teams, products, segments })
    } catch (error) {
      return err(dbError('Failed to load report filter options', error))
    }
  },
}
