import type { AiMemory, AiMemorySource, AiScope } from '@prisma/client'
import { aiMemoryNotFound } from '@/src/errors/app-error'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { dbError } from './db-error'

export interface AiMemoryCreateInput {
  workspaceId: string
  scope: AiScope
  userId: string | null
  content: string
  source: AiMemorySource
  sourceConversationId: string | null
  /** Custom agent that owns the fact (null = the default Steel IA). */
  agentId?: string | null
  alwaysUse?: boolean
  createdById: string
}

/** Cap of a single listing (the tab and the prompt both read the newest). */
export const AI_MEMORY_LIST_MAX = 500

/**
 * `agentId` null = the default Steel IA: memories of custom agents never
 * show up there, and an agent only reads its own.
 */
const visibleTo = (
  workspaceId: string,
  userId: string,
  agentId: string | null,
) => ({
  workspaceId,
  deletedAt: null,
  agentId,
  OR: [{ scope: 'WORKSPACE' as const }, { scope: 'PERSONAL' as const, userId }],
})

/** Steel AI memories (soft-deleted rows are never returned). */
export const AiMemoryRepository = {
  /**
   * Workspace memories and the user's personal ones, newest first,
   * optionally filtered by a case-insensitive text search.
   */
  async listVisible(
    workspaceId: string,
    userId: string,
    options: {
      q?: string
      take?: number
      agentId?: string | null
      /** Always-use memories first (so `take` never cuts them off). */
      alwaysUseFirst?: boolean
    } = {},
  ): Promise<Result<AiMemory[]>> {
    try {
      const rows = await prisma.aiMemory.findMany({
        where: {
          ...visibleTo(workspaceId, userId, options.agentId ?? null),
          ...(options.q && {
            content: { contains: options.q, mode: 'insensitive' as const },
          }),
        },
        orderBy: [
          ...(options.alwaysUseFirst
            ? [{ alwaysUse: 'desc' as const }]
            : []),
          { updatedAt: 'desc' as const },
          { id: 'asc' as const },
        ],
        take: options.take ?? AI_MEMORY_LIST_MAX,
      })
      return ok(rows)
    } catch (error) {
      return err(dbError('Failed to list AI memories', error))
    }
  },

  /**
   * Always-use memories the user sees for an agent (same scoping as the
   * prompt: workspace + own personal, not deleted). `excludeId` skips the
   * row being edited.
   */
  async countAlwaysUse(
    workspaceId: string,
    userId: string,
    agentId: string | null,
    excludeId?: string,
  ): Promise<Result<number>> {
    try {
      const count = await prisma.aiMemory.count({
        where: {
          ...visibleTo(workspaceId, userId, agentId),
          alwaysUse: true,
          ...(excludeId && { id: { not: excludeId } }),
        },
      })
      return ok(count)
    } catch (error) {
      return err(dbError('Failed to count always-use AI memories', error))
    }
  },

  async findById(id: string, workspaceId: string): Promise<Result<AiMemory>> {
    try {
      const row = await prisma.aiMemory.findFirst({
        where: { id, workspaceId, deletedAt: null },
      })
      return row ? ok(row) : err(aiMemoryNotFound())
    } catch (error) {
      return err(dbError('Failed to find AI memory', error))
    }
  },

  async create(data: AiMemoryCreateInput): Promise<Result<AiMemory>> {
    try {
      const row = await prisma.aiMemory.create({ data })
      return ok(row)
    } catch (error) {
      return err(dbError('Failed to create AI memory', error))
    }
  },

  async update(
    id: string,
    patch: { content?: string; alwaysUse?: boolean },
  ): Promise<Result<AiMemory>> {
    try {
      const row = await prisma.aiMemory.update({
        where: { id },
        data: {
          ...(patch.content !== undefined && { content: patch.content }),
          ...(patch.alwaysUse !== undefined && { alwaysUse: patch.alwaysUse }),
        },
      })
      return ok(row)
    } catch (error) {
      return err(dbError('Failed to update AI memory', error))
    }
  },

  async softDelete(id: string): Promise<Result<AiMemory>> {
    try {
      const row = await prisma.aiMemory.update({
        where: { id },
        data: { deletedAt: new Date() },
      })
      return ok(row)
    } catch (error) {
      return err(dbError('Failed to delete AI memory', error))
    }
  },

  /** Marks memories as read into a prompt (does not touch `updatedAt`). */
  async touchUsed(ids: string[], at: Date): Promise<Result<number>> {
    if (ids.length === 0) return ok(0)
    try {
      // Raw update: Prisma's @updatedAt would otherwise bump `updated_at`
      // and reshuffle the "newest first" order on every turn.
      const count = await prisma.$executeRaw`
        UPDATE ai_memories SET last_used_at = ${at}
        WHERE id = ANY(${ids}::text[])`
      return ok(count)
    } catch (error) {
      return err(dbError('Failed to mark AI memories as used', error))
    }
  },
}
