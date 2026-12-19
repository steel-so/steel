import type { AiMemory, AiMemorySource, AiScope } from '@prisma/client'
import { auditMutation } from '@/lib/axiom/audit'
import { logFields } from '@/lib/axiom/log-fields'
import { logger } from '@/lib/axiom/logger'
import { conflict, forbidden, validationError } from '@/src/errors'
import { aiMemoryDisabled, aiMemoryNotFound } from '@/src/errors/app-error'
import {
  isNearDuplicateMemory,
  MAX_ALWAYS_USE_MEMORIES_PER_AGENT,
  memoryGuardProblem,
} from '@/src/lib/ai/context/memory-guard'
import type { AiToolContext } from '@/src/lib/ai/tools/types'
import { err, ok, type Result } from '@/src/lib/result'
import { isSystemAgent } from '@/src/lib/steel-agents/system-agent'
import { toAiMemoryDTO } from '@/src/mappers/ai-memory.mapper'
import { AiMemoryRepository } from '@/src/repositories/ai-memory.repository'
import { WorkspaceAiSettingsRepository } from '@/src/repositories/ai-settings.repository'
import { SteelAgentRepository } from '@/src/repositories/steel-agent.repository'
import type {
  CreateAiMemoryDTO,
  ListAiMemoriesQueryDTO,
  MemorySaveArgs,
  UpdateAiMemoryDTO,
} from '@/src/schemas/ai-memory.schema'
import type { AiMemoryDTO, AiMemoryListDTO } from '@/types/ai-memory'
import { assertMember, type MembershipContext } from './authz'

/**
 * Steel AI memory: short facts kept per workspace (WORKSPACE, shared) or per
 * user (PERSONAL). The model saves them by itself (`memory_save`, no
 * confirmation — it is metadata, not business data) and every member
 * reviews, edits and deletes them in the Memória tab. Workspace memories
 * are managed by OWNER/ADMIN; personal ones only by their user.
 * `WorkspaceAiSettings.memoryEnabled` off: nothing is saved or read back,
 * but existing memories can still be reviewed and deleted.
 */

const FORBIDDEN_WORKSPACE =
  'Só administradores gerenciam a memória do workspace.'

type Viewer = { actorId: string; canManageWorkspace: boolean }

async function memoryEnabled(workspaceId: string): Promise<Result<boolean>> {
  const settings =
    await WorkspaceAiSettingsRepository.findByWorkspace(workspaceId)
  if (!settings.ok) return settings
  return ok(settings.value?.memoryEnabled ?? true)
}

/** Personal memories of someone else do not exist for the caller. */
function authorizeRow(
  row: AiMemory,
  actorId: string,
  membership: MembershipContext,
): Result<true> {
  if (row.scope === 'PERSONAL') {
    return row.userId === actorId ? ok(true) : err(aiMemoryNotFound())
  }
  return membership.isPrivileged
    ? ok(true)
    : err(forbidden(FORBIDDEN_WORKSPACE))
}

/**
 * Owner of a fact: null is the default Steel AI, which the system agent
 * (the "Steel AI" row in the agents list) IS. The chat reads the default
 * agent's memory with a null agent, so a fact saved from the system agent's
 * Memória tab must be stored with null too, or no conversation ever sees it.
 * Err when the agent does not exist in the workspace.
 */
async function resolveMemoryAgentId(
  workspaceId: string,
  agentId: string | null | undefined,
): Promise<Result<string | null>> {
  if (!agentId) return ok(null)
  const agent = await SteelAgentRepository.findById(agentId, workspaceId)
  if (!agent.ok) return agent
  return ok(isSystemAgent(agent.value) ? null : agentId)
}

/** Err(conflict) when the agent already has the maximum of always-use facts. */
async function assertAlwaysUseSlot(
  workspaceId: string,
  actorId: string,
  agentId: string | null,
  excludeId?: string,
): Promise<Result<true>> {
  const count = await AiMemoryRepository.countAlwaysUse(
    workspaceId,
    actorId,
    agentId,
    excludeId,
  )
  if (!count.ok) return count
  if (count.value >= MAX_ALWAYS_USE_MEMORIES_PER_AGENT) {
    return err(
      conflict(
        `Limite de ${MAX_ALWAYS_USE_MEMORIES_PER_AGENT} memórias sempre usadas por agente atingido`,
      ),
    )
  }
  return ok(true)
}

/**
 * Near-identical fact already known in the target scope. A personal fact
 * that repeats a workspace one is also a duplicate (the model reads both).
 */
async function findDuplicate(
  workspaceId: string,
  actorId: string,
  scope: AiScope,
  content: string,
  agentId: string | null,
): Promise<Result<AiMemory | null>> {
  const rows = await AiMemoryRepository.listVisible(workspaceId, actorId, {
    agentId,
  })
  if (!rows.ok) return rows
  const candidates = rows.value.filter(
    (row) => scope === 'PERSONAL' || row.scope === 'WORKSPACE',
  )
  return ok(
    candidates.find((row) => isNearDuplicateMemory(row.content, content)) ??
      null,
  )
}

async function insert(
  actorId: string,
  workspaceId: string,
  input: {
    scope: AiScope
    content: string
    source: AiMemorySource
    sourceConversationId: string | null
    agentId: string | null
    alwaysUse?: boolean
  },
): Promise<Result<AiMemory>> {
  const created = await AiMemoryRepository.create({
    workspaceId,
    scope: input.scope,
    userId: input.scope === 'PERSONAL' ? actorId : null,
    content: input.content,
    source: input.source,
    sourceConversationId: input.sourceConversationId,
    agentId: input.agentId,
    alwaysUse: input.alwaysUse ?? false,
    createdById: actorId,
  })
  if (!created.ok) return created
  auditMutation({
    entity: 'ai_memory',
    action: 'create',
    actorId,
    targetId: created.value.id,
    meta: {
      workspaceId,
      scope: input.scope,
      source: input.source,
      agentId: input.agentId,
    },
  })
  return created
}

async function remove(
  actorId: string,
  workspaceId: string,
  memoryId: string,
  via: 'tab' | 'model',
  /** Model path only: the agent (or default Steel IA) whose memory it is. */
  chatAgentId: string | null = null,
): Promise<Result<AiMemory>> {
  const membership = await assertMember(actorId, workspaceId)
  if (!membership.ok) return membership
  const row = await AiMemoryRepository.findById(memoryId, workspaceId)
  if (!row.ok) return row
  // A model only forgets what belongs to the agent it is acting as.
  if (via === 'model' && row.value.agentId !== chatAgentId) {
    return err(aiMemoryNotFound())
  }
  const allowed = authorizeRow(row.value, actorId, membership.value)
  if (!allowed.ok) return allowed

  const deleted = await AiMemoryRepository.softDelete(memoryId)
  if (!deleted.ok) return deleted
  auditMutation({
    entity: 'ai_memory',
    action: 'delete',
    actorId,
    targetId: memoryId,
    meta: { workspaceId, scope: row.value.scope, via, agentId: row.value.agentId },
  })
  return deleted
}

export const AiMemoryService = {
  /** The Memória tab: workspace and personal facts, newest first. */
  async list(
    actorId: string,
    workspaceId: string,
    query: ListAiMemoriesQueryDTO = {},
  ): Promise<Result<AiMemoryListDTO>> {
    const membership = await assertMember(actorId, workspaceId)
    if (!membership.ok) return membership
    const ownerId = await resolveMemoryAgentId(workspaceId, query.agentId)
    if (!ownerId.ok) return ownerId
    const [enabled, rows] = await Promise.all([
      memoryEnabled(workspaceId),
      AiMemoryRepository.listVisible(workspaceId, actorId, {
        q: query.q,
        agentId: query.agentId ? ownerId.value : undefined,
      }),
    ])
    if (!enabled.ok) return enabled
    if (!rows.ok) return rows

    const viewer: Viewer = {
      actorId,
      canManageWorkspace: membership.value.isPrivileged,
    }
    const dtos = rows.value.map((row) => toAiMemoryDTO(row, viewer))
    return ok({
      memoryEnabled: enabled.value,
      canManageWorkspace: viewer.canManageWorkspace,
      workspace: dtos.filter((m) => m.scope === 'WORKSPACE'),
      personal: dtos.filter((m) => m.scope === 'PERSONAL'),
    })
  },

  /** "Adicionar" in the tab (source MANUAL). */
  async create(
    actorId: string,
    workspaceId: string,
    input: CreateAiMemoryDTO,
  ): Promise<Result<AiMemoryDTO>> {
    const membership = await assertMember(actorId, workspaceId)
    if (!membership.ok) return membership
    if (input.scope === 'WORKSPACE' && !membership.value.isPrivileged) {
      return err(forbidden(FORBIDDEN_WORKSPACE))
    }
    const enabled = await memoryEnabled(workspaceId)
    if (!enabled.ok) return enabled
    if (!enabled.value) return err(aiMemoryDisabled())

    const problem = memoryGuardProblem(input.content)
    if (problem) return err(validationError(problem))
    const ownerId = await resolveMemoryAgentId(workspaceId, input.agentId)
    if (!ownerId.ok) return ownerId
    const duplicate = await findDuplicate(
      workspaceId,
      actorId,
      input.scope,
      input.content,
      ownerId.value,
    )
    if (!duplicate.ok) return duplicate
    if (duplicate.value) {
      return err(conflict('O Steel AI já lembra de um fato igual a este.'))
    }

    if (input.alwaysUse) {
      const slot = await assertAlwaysUseSlot(
        workspaceId,
        actorId,
        ownerId.value,
      )
      if (!slot.ok) return slot
    }

    const created = await insert(actorId, workspaceId, {
      scope: input.scope,
      content: input.content,
      source: 'MANUAL',
      sourceConversationId: null,
      agentId: ownerId.value,
      alwaysUse: input.alwaysUse ?? false,
    })
    if (!created.ok) return created
    return ok(
      toAiMemoryDTO(created.value, {
        actorId,
        canManageWorkspace: membership.value.isPrivileged,
      }),
    )
  },

  async update(
    actorId: string,
    workspaceId: string,
    memoryId: string,
    input: UpdateAiMemoryDTO,
  ): Promise<Result<AiMemoryDTO>> {
    const membership = await assertMember(actorId, workspaceId)
    if (!membership.ok) return membership
    const row = await AiMemoryRepository.findById(memoryId, workspaceId)
    if (!row.ok) return row
    const allowed = authorizeRow(row.value, actorId, membership.value)
    if (!allowed.ok) return allowed
    if (input.content !== undefined) {
      const problem = memoryGuardProblem(input.content)
      if (problem) return err(validationError(problem))
    }

    if (input.alwaysUse && !row.value.alwaysUse) {
      const slot = await assertAlwaysUseSlot(
        workspaceId,
        actorId,
        row.value.agentId,
        memoryId,
      )
      if (!slot.ok) return slot
    }

    const updated = await AiMemoryRepository.update(memoryId, {
      content: input.content,
      alwaysUse: input.alwaysUse,
    })
    if (!updated.ok) return updated
    auditMutation({
      entity: 'ai_memory',
      action: 'update',
      actorId,
      targetId: memoryId,
      meta: {
        workspaceId,
        scope: row.value.scope,
        alwaysUse: updated.value.alwaysUse,
      },
    })
    return ok(
      toAiMemoryDTO(updated.value, {
        actorId,
        canManageWorkspace: membership.value.isPrivileged,
      }),
    )
  },

  async delete(
    actorId: string,
    workspaceId: string,
    memoryId: string,
  ): Promise<Result<{ id: string }>> {
    const deleted = await remove(actorId, workspaceId, memoryId, 'tab')
    if (!deleted.ok) return deleted
    return ok({ id: memoryId })
  },

  /**
   * `memory_save`: runs without confirmation. WORKSPACE only for
   * OWNER/ADMIN (anyone else gets a personal memory, `downgraded`); a
   * near-identical fact is not stored twice (`duplicate`).
   */
  async saveFromModel(
    ctx: AiToolContext,
    args: MemorySaveArgs,
  ): Promise<
    Result<{
      memory: AiMemory
      action: 'saved' | 'duplicate'
      downgraded: boolean
    }>
  > {
    const membership = await assertMember(ctx.actorId, ctx.workspaceId)
    if (!membership.ok) return membership
    const enabled = await memoryEnabled(ctx.workspaceId)
    if (!enabled.ok) return enabled
    if (!enabled.value) return err(aiMemoryDisabled())

    const problem = memoryGuardProblem(args.content)
    if (problem) return err(validationError(problem))

    const downgraded =
      args.scope === 'WORKSPACE' && !membership.value.isPrivileged
    const scope: AiScope = downgraded ? 'PERSONAL' : args.scope
    const duplicate = await findDuplicate(
      ctx.workspaceId,
      ctx.actorId,
      scope,
      args.content,
      ctx.chatAgentId ?? null,
    )
    if (!duplicate.ok) return duplicate
    if (duplicate.value) {
      return ok({ memory: duplicate.value, action: 'duplicate', downgraded })
    }

    const created = await insert(ctx.actorId, ctx.workspaceId, {
      scope,
      content: args.content,
      source: 'AUTO',
      sourceConversationId: ctx.conversationId ?? null,
      agentId: ctx.chatAgentId ?? null,
    })
    if (!created.ok) return created
    logger.info(
      'steel_ai.memory_saved',
      logFields(
        {
          component: 'AiMemoryService',
          workspaceId: ctx.workspaceId,
          conversationId: ctx.conversationId,
        },
        { scope, downgraded },
      ),
    )
    return ok({ memory: created.value, action: 'saved', downgraded })
  },

  /** `memory_forget`: same rules as deleting in the tab. */
  async forgetFromModel(
    ctx: AiToolContext,
    memoryId: string,
  ): Promise<Result<AiMemory>> {
    return remove(
      ctx.actorId,
      ctx.workspaceId,
      memoryId,
      'model',
      ctx.chatAgentId ?? null,
    )
  },

  /**
   * Facts for the system prompt, newest first (null when memory is off).
   * The caller is an already-authorized chat turn.
   */
  async forPrompt(ctx: AiToolContext): Promise<Result<AiMemory[] | null>> {
    const enabled = await memoryEnabled(ctx.workspaceId)
    if (!enabled.ok) return enabled
    if (!enabled.value) return ok(null)
    return AiMemoryRepository.listVisible(ctx.workspaceId, ctx.actorId, {
      take: 100,
      agentId: ctx.chatAgentId,
      alwaysUseFirst: true,
    })
  },

  /** Stamps `lastUsedAt` on the memories a prompt included. */
  async markUsed(ids: string[]): Promise<void> {
    const touched = await AiMemoryRepository.touchUsed(ids, new Date())
    if (!touched.ok) {
      logger.warn(
        'steel_ai.memory_touch_failed',
        logFields({
          component: 'AiMemoryService',
          message: touched.error.message,
        }),
      )
    }
  },
}
