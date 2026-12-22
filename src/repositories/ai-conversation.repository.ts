import type {
  AiConversation,
  AiConversationMode,
  AiMessage,
  AiMessageRole,
  Prisma,
} from '@prisma/client'
import { conflict } from '@/src/errors'
import { aiConversationNotFound } from '@/src/errors/app-error'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { dbError } from './db-error'

const LIST_LIMIT = 100

/** Steel AI conversations — always scoped by workspace **and** owner. */
export const AiConversationRepository = {
  /**
   * Pinned first, then most recently updated. `q` filters the title.
   * `agentId` scopes the list to one agent (absent = legacy rows without
   * one); `archived` lists the read-only history instead of the active chat.
   */
  async listByUser(
    workspaceId: string,
    userId: string,
    q?: string,
    agentId?: string | null,
    archived = false,
  ): Promise<Result<AiConversation[]>> {
    try {
      const conversations = await prisma.aiConversation.findMany({
        where: {
          workspaceId,
          userId,
          deletedAt: null,
          agentId: agentId ?? null,
          archivedAt: archived ? { not: null } : null,
          ...(q ? { title: { contains: q, mode: 'insensitive' } } : {}),
        },
        orderBy: [
          { pinnedAt: { sort: 'desc', nulls: 'last' } },
          { updatedAt: 'desc' },
        ],
        take: LIST_LIMIT,
      })
      return ok(conversations)
    } catch (error) {
      return err(dbError('Failed to list AI conversations', error))
    }
  },

  async findById(
    id: string,
    workspaceId: string,
    userId: string,
  ): Promise<Result<AiConversation>> {
    try {
      const conversation = await prisma.aiConversation.findFirst({
        where: { id, workspaceId, userId, deletedAt: null },
      })
      if (!conversation) return err(aiConversationNotFound())
      return ok(conversation)
    } catch (error) {
      return err(dbError('Failed to find AI conversation', error))
    }
  },

  /** The active (non-archived) conversation of a user with an agent. */
  async findActive(
    workspaceId: string,
    userId: string,
    agentId: string,
  ): Promise<Result<AiConversation | null>> {
    try {
      const conversation = await prisma.aiConversation.findFirst({
        where: {
          workspaceId,
          userId,
          agentId,
          deletedAt: null,
          archivedAt: null,
        },
        orderBy: { updatedAt: 'desc' },
      })
      return ok(conversation)
    } catch (error) {
      return err(dbError('Failed to find active AI conversation', error))
    }
  },

  /**
   * Creates the active conversation of (agent, user). Under a race the
   * partial unique index rejects the loser (P2002): it gets the winner's row
   * back with `created: false`.
   */
  async createActive(data: {
    workspaceId: string
    userId: string
    agentId: string
    title?: string | null
    mode?: AiConversationMode
    modelKey?: string | null
  }): Promise<Result<{ conversation: AiConversation; created: boolean }>> {
    try {
      const conversation = await prisma.aiConversation.create({ data })
      return ok({ conversation, created: true })
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'P2002') {
        const winner = await this.findActive(
          data.workspaceId,
          data.userId,
          data.agentId,
        )
        if (!winner.ok) return winner
        if (winner.value) {
          return ok({ conversation: winner.value, created: false })
        }
      }
      return err(dbError('Failed to create AI conversation', error))
    }
  },

  async create(data: {
    workspaceId: string
    userId: string
    title?: string | null
    mode?: AiConversationMode
    modelKey?: string | null
    agentId?: string | null
  }): Promise<Result<AiConversation>> {
    try {
      const conversation = await prisma.aiConversation.create({ data })
      return ok(conversation)
    } catch (error) {
      return err(dbError('Failed to create AI conversation', error))
    }
  },

  async update(
    id: string,
    data: {
      title?: string | null
      mode?: AiConversationMode
      pinnedAt?: Date | null
      modelKey?: string | null
      archivedAt?: Date | null
    },
  ): Promise<Result<AiConversation>> {
    try {
      const conversation = await prisma.aiConversation.update({
        where: { id },
        data,
      })
      return ok(conversation)
    } catch (error) {
      return err(dbError('Failed to update AI conversation', error))
    }
  },

  /**
   * Sets the title only while it is still empty, so an auto-title never
   * overwrites one the user typed in the meantime. Returns whether it won.
   */
  async setTitleIfEmpty(id: string, title: string): Promise<Result<boolean>> {
    try {
      const { count } = await prisma.aiConversation.updateMany({
        where: { id, title: null },
        data: { title },
      })
      return ok(count > 0)
    } catch (error) {
      return err(dbError('Failed to set AI conversation title', error))
    }
  },

  async softDelete(id: string): Promise<Result<void>> {
    try {
      await prisma.aiConversation.update({
        where: { id },
        data: { deletedAt: new Date() },
      })
      return ok(undefined)
    } catch (error) {
      return err(dbError('Failed to delete AI conversation', error))
    }
  },
}

export interface CreateAiMessageInput {
  id?: string
  conversationId: string
  role: AiMessageRole
  content: string
  toolCalls?: Prisma.InputJsonValue
  toolCallId?: string | null
  toolName?: string | null
  raw?: Prisma.InputJsonValue
  modelKey?: string | null
  inputTokens?: number
  outputTokens?: number
}

/** Last `createdAt` handed out, so consecutive inserts never tie. */
let lastStamp = 0

function nextStamps(count: number): number {
  const base = Math.max(Date.now(), lastStamp + 1)
  lastStamp = base + count - 1
  return base
}

/** Transcript rows (USER / ASSISTANT / TOOL) of a conversation. */
export const AiMessageRepository = {
  /** Whole transcript, oldest first. */
  async listByConversation(
    conversationId: string,
  ): Promise<Result<AiMessage[]>> {
    try {
      const messages = await prisma.aiMessage.findMany({
        where: { conversationId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      })
      return ok(messages)
    } catch (error) {
      return err(dbError('Failed to list AI messages', error))
    }
  },

  /** The `limit` most recent rows, returned oldest first. */
  async listRecent(
    conversationId: string,
    limit: number,
  ): Promise<Result<AiMessage[]>> {
    try {
      const messages = await prisma.aiMessage.findMany({
        where: { conversationId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit,
      })
      return ok(messages.reverse())
    } catch (error) {
      return err(dbError('Failed to list recent AI messages', error))
    }
  },

  /**
   * Arguments of the most recent call, in one conversation, to one of the
   * named tools (null when there is none). The conversation must belong to
   * the given workspace and user (taken from the server context, never from
   * the model), otherwise nothing is read. Reads the assistant rows only and
   * looks at the latest 40 of them: in a very long chat an old call falls out
   * of the window and the caller behaves as if there was none.
   */
  async lastToolCallArguments(
    scope: { conversationId: string; workspaceId: string; userId: string },
    toolNames: readonly string[],
  ): Promise<Result<Record<string, unknown> | null>> {
    try {
      const rows = await prisma.aiMessage.findMany({
        where: {
          role: 'ASSISTANT',
          conversation: {
            id: scope.conversationId,
            workspaceId: scope.workspaceId,
            userId: scope.userId,
            deletedAt: null,
          },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { toolCalls: true },
        take: 40,
      })
      for (const row of rows) {
        if (!Array.isArray(row.toolCalls)) continue
        for (const call of [...row.toolCalls].reverse()) {
          const found = call as {
            name?: unknown
            arguments?: unknown
          } | null
          if (
            found &&
            typeof found.name === 'string' &&
            toolNames.includes(found.name) &&
            found.arguments &&
            typeof found.arguments === 'object' &&
            !Array.isArray(found.arguments)
          ) {
            return ok(found.arguments as Record<string, unknown>)
          }
        }
      }
      return ok(null)
    } catch (error) {
      return err(dbError('Failed to read the last AI tool call', error))
    }
  },

  /**
   * When the conversation FIRST called one of the named tools (null when it
   * never did). Same ownership rule as `lastToolCallArguments`; reads the
   * assistant rows from the start of the chat (oldest 500), so a long chat
   * does not lose its first call.
   */
  async firstToolCallAt(
    scope: { conversationId: string; workspaceId: string; userId: string },
    toolNames: readonly string[],
  ): Promise<Result<Date | null>> {
    try {
      const rows = await prisma.aiMessage.findMany({
        where: {
          role: 'ASSISTANT',
          conversation: {
            id: scope.conversationId,
            workspaceId: scope.workspaceId,
            userId: scope.userId,
            deletedAt: null,
          },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { toolCalls: true, createdAt: true },
        take: 500,
      })
      for (const row of rows) {
        if (!Array.isArray(row.toolCalls)) continue
        const called = (row.toolCalls as { name?: unknown }[]).some(
          (call) =>
            typeof call?.name === 'string' && toolNames.includes(call.name),
        )
        if (called) return ok(row.createdAt)
      }
      return ok(null)
    } catch (error) {
      return err(dbError('Failed to read the first AI tool call', error))
    }
  },

  /** The TOOL row of one tool call of a conversation (null when absent). */
  async findToolResult(
    conversationId: string,
    toolCallId: string,
    toolName: string,
  ): Promise<Result<AiMessage | null>> {
    try {
      const row = await prisma.aiMessage.findFirst({
        where: { conversationId, role: 'TOOL', toolCallId, toolName },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      })
      return ok(row)
    } catch (error) {
      return err(dbError('Failed to find AI tool result', error))
    }
  },

  /** Whether the user wrote anything after `after` (a card is then closed). */
  async hasUserMessageAfter(
    conversationId: string,
    after: Date,
  ): Promise<Result<boolean>> {
    try {
      const row = await prisma.aiMessage.findFirst({
        where: { conversationId, role: 'USER', createdAt: { gt: after } },
        select: { id: true },
      })
      return ok(row !== null)
    } catch (error) {
      return err(dbError('Failed to check AI user messages', error))
    }
  },

  async countByRole(
    conversationId: string,
    role: AiMessageRole,
  ): Promise<Result<number>> {
    try {
      const count = await prisma.aiMessage.count({
        where: { conversationId, role },
      })
      return ok(count)
    } catch (error) {
      return err(dbError('Failed to count AI messages', error))
    }
  },

  /**
   * Writes the USER row that answers a choice card. The TOOL row is locked
   * (`FOR UPDATE`) and the "already closed" check runs again under the lock,
   * so two concurrent answers to the same question cannot both be written:
   * the second one waits, sees the first row and gets a CONFLICT.
   */
  async createChoiceAnswer(
    toolMessageId: string,
    row: CreateAiMessageInput,
  ): Promise<Result<AiMessage>> {
    try {
      return await prisma.$transaction(async (tx) => {
        const locked = await tx.$queryRaw<{ created_at: Date }[]>`
          SELECT created_at FROM ai_messages
          WHERE id = ${toolMessageId} AND conversation_id = ${row.conversationId}
          FOR UPDATE`
        if (locked.length === 0) {
          return err(conflict('Esta pergunta já foi respondida ou expirou'))
        }
        const later = await tx.aiMessage.findFirst({
          where: {
            conversationId: row.conversationId,
            role: 'USER',
            createdAt: { gt: locked[0].created_at },
          },
          select: { id: true },
        })
        if (later) {
          return err(conflict('Esta pergunta já foi respondida ou expirou'))
        }
        const created = await tx.aiMessage.create({
          data: { ...row, createdAt: new Date(nextStamps(1)) },
        })
        return ok(created)
      })
    } catch (error) {
      return err(dbError('Failed to create AI choice answer', error))
    }
  },

  /**
   * Inserts the rows of one round in order. `createdAt` is strictly
   * increasing (1 ms apart) so the transcript order survives rows written
   * within the same millisecond.
   */
  async createMany(rows: CreateAiMessageInput[]): Promise<Result<AiMessage[]>> {
    try {
      const base = nextStamps(rows.length)
      const created = await prisma.$transaction(
        rows.map((row, index) =>
          prisma.aiMessage.create({
            data: { ...row, createdAt: new Date(base + index) },
          }),
        ),
      )
      return ok(created)
    } catch (error) {
      return err(dbError('Failed to create AI messages', error))
    }
  },
}
