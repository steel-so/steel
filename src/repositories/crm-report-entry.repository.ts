import type { CrmReportEntry, CrmReportSavedView, Prisma } from '@prisma/client'
import { conflict } from '@/src/errors'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { dbError } from './db-error'

/** Entries of the CRM > Relatórios hub and the per-user saved views. */

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'P2002'
}

export const CrmReportEntryRepository = {
  async listByWorkspace(
    workspaceId: string,
  ): Promise<Result<CrmReportEntry[]>> {
    try {
      return ok(
        await prisma.crmReportEntry.findMany({
          where: { workspaceId, deletedAt: null },
          orderBy: [
            { isDefault: 'desc' },
            { position: 'asc' },
            { createdAt: 'asc' },
          ],
        }),
      )
    } catch (error) {
      return err(dbError('Failed to list CRM report entries', error))
    }
  },

  async findById(
    workspaceId: string,
    id: string,
  ): Promise<Result<CrmReportEntry | null>> {
    try {
      return ok(
        await prisma.crmReportEntry.findFirst({
          where: { id, workspaceId, deletedAt: null },
        }),
      )
    } catch (error) {
      return err(dbError('Failed to find a CRM report entry', error))
    }
  },

  async findSystem(
    workspaceId: string,
    reportKey: string,
  ): Promise<Result<CrmReportEntry | null>> {
    try {
      return ok(
        await prisma.crmReportEntry.findFirst({
          where: { workspaceId, reportKey, isSystem: true, deletedAt: null },
        }),
      )
    } catch (error) {
      return err(dbError('Failed to find a system CRM report entry', error))
    }
  },

  /**
   * Creates the entry; a concurrent creation of the same system entry
   * (the partial unique index) comes back as a conflict, not as an outage.
   */
  async create(
    data: Prisma.CrmReportEntryUncheckedCreateInput,
  ): Promise<Result<CrmReportEntry>> {
    try {
      return ok(await prisma.crmReportEntry.create({ data }))
    } catch (error) {
      if (isUniqueViolation(error)) {
        return err(conflict('O relatório já existe'))
      }
      return err(dbError('Failed to create a CRM report entry', error))
    }
  },

  async softDelete(id: string): Promise<Result<void>> {
    try {
      await prisma.crmReportEntry.update({
        where: { id },
        data: { deletedAt: new Date() },
      })
      return ok(undefined)
    } catch (error) {
      return err(dbError('Failed to delete a CRM report entry', error))
    }
  },

  async nextPosition(workspaceId: string): Promise<Result<number>> {
    try {
      const last = await prisma.crmReportEntry.aggregate({
        where: { workspaceId, deletedAt: null },
        _max: { position: true },
      })
      return ok((last._max.position ?? -1) + 1)
    } catch (error) {
      return err(dbError('Failed to position a CRM report entry', error))
    }
  },

  async findSavedView(
    workspaceId: string,
    userId: string,
    reportKey: string,
  ): Promise<Result<CrmReportSavedView | null>> {
    try {
      return ok(
        await prisma.crmReportSavedView.findUnique({
          where: {
            workspaceId_userId_reportKey: { workspaceId, userId, reportKey },
          },
        }),
      )
    } catch (error) {
      return err(dbError('Failed to read a CRM report saved view', error))
    }
  },

  async upsertSavedView(
    workspaceId: string,
    userId: string,
    reportKey: string,
    filters: Prisma.InputJsonValue,
  ): Promise<Result<CrmReportSavedView>> {
    try {
      return ok(
        await prisma.crmReportSavedView.upsert({
          where: {
            workspaceId_userId_reportKey: { workspaceId, userId, reportKey },
          },
          create: { workspaceId, userId, reportKey, filters },
          update: { filters },
        }),
      )
    } catch (error) {
      return err(dbError('Failed to save a CRM report view', error))
    }
  },

  async deleteSavedView(
    workspaceId: string,
    userId: string,
    reportKey: string,
  ): Promise<Result<void>> {
    try {
      await prisma.crmReportSavedView.deleteMany({
        where: { workspaceId, userId, reportKey },
      })
      return ok(undefined)
    } catch (error) {
      return err(dbError('Failed to delete a CRM report view', error))
    }
  },
}
