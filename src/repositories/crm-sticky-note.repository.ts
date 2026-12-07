import type { CrmStickyNote, Prisma, StickyColor } from '@prisma/client'
import { notFound } from '@/src/errors'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { dbError } from './db-error'

const DEFAULT_CONTENT: Prisma.InputJsonValue = { type: 'doc', content: [] }

export const CrmStickyNoteRepository = {
  async listByWorkspace(workspaceId: string): Promise<Result<CrmStickyNote[]>> {
    try {
      const notes = await prisma.crmStickyNote.findMany({
        where: { workspaceId },
        orderBy: { updatedAt: 'desc' },
      })
      return ok(notes)
    } catch (error) {
      return err(dbError('Failed to list CRM sticky notes', error))
    }
  },

  async findById(
    id: string,
    workspaceId: string,
  ): Promise<Result<CrmStickyNote>> {
    try {
      const note = await prisma.crmStickyNote.findFirst({
        where: { id, workspaceId },
      })
      if (!note) return err(notFound('CrmStickyNote'))
      return ok(note)
    } catch (error) {
      return err(dbError('Failed to find CRM sticky note by id', error))
    }
  },

  async create(data: {
    workspaceId: string
    createdById: string
    content?: Prisma.InputJsonValue
    color?: StickyColor
  }): Promise<Result<CrmStickyNote>> {
    try {
      const note = await prisma.crmStickyNote.create({
        data: {
          workspaceId: data.workspaceId,
          createdById: data.createdById,
          content: data.content ?? DEFAULT_CONTENT,
          color: data.color ?? 'YELLOW',
        },
      })
      return ok(note)
    } catch (error) {
      return err(dbError('Failed to create CRM sticky note', error))
    }
  },

  async update(
    id: string,
    data: { content?: Prisma.InputJsonValue; color?: StickyColor },
  ): Promise<Result<CrmStickyNote>> {
    try {
      const note = await prisma.crmStickyNote.update({ where: { id }, data })
      return ok(note)
    } catch (error) {
      return err(dbError('Failed to update CRM sticky note', error))
    }
  },

  async delete(id: string): Promise<Result<void>> {
    try {
      await prisma.crmStickyNote.delete({ where: { id } })
      return ok(undefined)
    } catch (error) {
      return err(dbError('Failed to delete CRM sticky note', error))
    }
  },
}
