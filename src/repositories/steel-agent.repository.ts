import {
  type AiConversationMode,
  type AiPendingAction,
  Prisma,
  type SteelAgent,
  type SteelAgentAssignment,
  type SteelAgentAssignmentEntity,
  type SteelAgentMode,
  type SteelAgentRun,
  type SteelAgentRunStatus,
  type SteelAgentRunStep,
  type SteelAgentRunStepKind,
  type SteelAgentRunStepStatus,
  type SteelAgentToolMode,
  type SteelAgentTriggerType,
} from '@prisma/client'
import {
  steelAgentNotFound,
  steelAgentRunNotFound,
} from '@/src/errors/app-error'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import { mentionRootAgentId } from '@/src/lib/steel-agents/mention'
import { RUN_WITHOUT_LEASE_MS } from '@/src/lib/steel-agents/run-state'
import { dbError } from './db-error'

const AGENT_INCLUDE = {
  tools: { orderBy: { toolName: 'asc' } },
  delegates: { select: { targetAgentId: true } },
  owner: { select: { id: true, name: true, email: true, image: true } },
  runs: {
    // Test runs ("Testar agente") never show as the agent's last run.
    where: { isTest: false },
    orderBy: { createdAt: 'desc' },
    take: 1,
    select: {
      id: true,
      status: true,
      triggerType: true,
      createdAt: true,
      finishedAt: true,
    },
  },
} satisfies Prisma.SteelAgentInclude

const MINUTE_MS = 60_000

export type SteelAgentWithRelations = Prisma.SteelAgentGetPayload<{
  include: typeof AGENT_INCLUDE
}>

export type SteelAgentWithTools = Prisma.SteelAgentGetPayload<{
  include: { tools: true }
}>

export type SteelAgentRunWithAgent = SteelAgentRun & {
  agent: SteelAgentWithTools
}

export type SteelAgentRunDetail = SteelAgentRun & {
  agent: Pick<SteelAgent, 'id' | 'name' | 'ownerId'>
  steps: SteelAgentRunStep[]
  pendingActions: AiPendingAction[]
}

export interface SteelAgentToolInput {
  toolName: string
  mode: SteelAgentToolMode
}

export interface SteelAgentWriteInput {
  name: string
  description: string | null
  instructions: string
  mode?: SteelAgentMode
  modelKey?: string | null
  chatMode?: AiConversationMode | null
  reasoningEffort?: string | null
  avatarConfig?: Prisma.InputJsonValue | null
  triggerType: SteelAgentTriggerType
  cron: string | null
  timezone: string
  eventKey: string | null
  enabled: boolean
  ownerId: string
  ownerAcceptedAt?: Date | null
  readOnly?: boolean
  maxToolRounds: number
  monthlyRunCap: number | null
  nextRunAt: Date | null
  /** A2: eval set that gates new versions (null = none). */
  evalSetId?: string | null
  evalMinPassRate?: number
  /** A2+A3: also gate versions on the saved simulation scenarios. */
  simGateEnabled?: boolean
  simGateMinPassRate?: number
}

/** A null avatar is stored as SQL NULL (the default visual). */
function withJsonFields<
  T extends { avatarConfig?: Prisma.InputJsonValue | null },
>(data: T) {
  const { avatarConfig, ...rest } = data
  return {
    ...rest,
    ...(avatarConfig !== undefined && {
      avatarConfig: avatarConfig === null ? Prisma.DbNull : avatarConfig,
    }),
  }
}

/** Steel Agents and their allowed tools. */
export const SteelAgentRepository = {
  /**
   * Agents of the workspace. The Steel AI system agent is left out unless
   * `includeSystem` (only the "Conversar com" list wants it): it is not
   * editable, delegable or assignable like the others.
   */
  async listByWorkspace(
    workspaceId: string,
    includeSystem = false,
  ): Promise<Result<SteelAgentWithRelations[]>> {
    try {
      const agents = await prisma.steelAgent.findMany({
        where: { workspaceId, ...(includeSystem ? {} : { systemKey: null }) },
        include: AGENT_INCLUDE,
        orderBy: { createdAt: 'desc' },
      })
      return ok(agents)
    } catch (error) {
      return err(dbError('Failed to list steel agents', error))
    }
  },

  async countByWorkspace(workspaceId: string): Promise<Result<number>> {
    try {
      // The system agent (Steel AI) never counts against the plan limit.
      return ok(
        await prisma.steelAgent.count({
          where: { workspaceId, systemKey: null },
        }),
      )
    } catch (error) {
      return err(dbError('Failed to count steel agents', error))
    }
  },

  /** The workspace's system agent, if it was already created. */
  async findSystem(
    workspaceId: string,
    systemKey: string,
  ): Promise<Result<SteelAgentWithRelations | null>> {
    try {
      const agent = await prisma.steelAgent.findFirst({
        where: { workspaceId, systemKey },
        include: AGENT_INCLUDE,
      })
      return ok(agent)
    } catch (error) {
      return err(dbError('Failed to find system steel agent', error))
    }
  },

  /**
   * Creates the system agent. `created: false` means another request won the
   * race (unique violation on workspace + key): the caller re-reads it.
   */
  async createSystem(data: {
    workspaceId: string
    systemKey: string
    name: string
    description: string
    instructions: string
  }): Promise<Result<{ created: boolean }>> {
    try {
      await prisma.steelAgent.create({
        data: { ...data, triggerType: 'MANUAL', mode: 'CHAT', enabled: true },
      })
      return ok({ created: true })
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'P2002') {
        return ok({ created: false })
      }
      return err(dbError('Failed to create system steel agent', error))
    }
  },

  async findById(
    id: string,
    workspaceId: string,
  ): Promise<Result<SteelAgentWithRelations>> {
    try {
      const agent = await prisma.steelAgent.findFirst({
        where: { id, workspaceId },
        include: AGENT_INCLUDE,
      })
      if (!agent) return err(steelAgentNotFound())
      return ok(agent)
    } catch (error) {
      return err(dbError('Failed to find steel agent', error))
    }
  },

  async create(
    data: SteelAgentWriteInput & {
      workspaceId: string
      createdById: string
      tools: SteelAgentToolInput[]
      /** A7: agents this one may delegate to. */
      delegateIds?: string[]
    },
  ): Promise<Result<SteelAgentWithRelations>> {
    const { tools, delegateIds = [], ...fields } = data
    try {
      const agent = await prisma.steelAgent.create({
        data: {
          ...withJsonFields(fields),
          tools: { create: tools },
          delegates: {
            create: delegateIds.map((targetAgentId) => ({ targetAgentId })),
          },
        },
        include: AGENT_INCLUDE,
      })
      return ok(agent)
    } catch (error) {
      return err(dbError('Failed to create steel agent', error))
    }
  },

  /** Updates fields and, when `tools` is given, replaces the whole list. */
  async update(
    id: string,
    data: Partial<SteelAgentWriteInput>,
    tools?: SteelAgentToolInput[],
    delegateIds?: string[],
  ): Promise<Result<SteelAgentWithRelations>> {
    try {
      const agent = await prisma.$transaction(async (tx) => {
        if (delegateIds) {
          await tx.steelAgentDelegate.deleteMany({ where: { agentId: id } })
          if (delegateIds.length > 0) {
            await tx.steelAgentDelegate.createMany({
              data: delegateIds.map((targetAgentId) => ({
                agentId: id,
                targetAgentId,
              })),
            })
          }
        }
        if (tools) {
          await tx.steelAgentTool.deleteMany({ where: { agentId: id } })
          if (tools.length > 0) {
            await tx.steelAgentTool.createMany({
              data: tools.map((tool) => ({ ...tool, agentId: id })),
            })
          }
        }
        return tx.steelAgent.update({
          where: { id },
          data: withJsonFields(data),
          include: AGENT_INCLUDE,
        })
      })
      return ok(agent)
    } catch (error) {
      return err(dbError('Failed to update steel agent', error))
    }
  },

  /**
   * The owner accepts the agent as they saw it: refused (false) when it
   * changed since `seenAt` or has another owner now.
   */
  async acceptOwnership(
    id: string,
    ownerId: string,
    seenAt: Date,
  ): Promise<Result<boolean>> {
    try {
      const { count } = await prisma.steelAgent.updateMany({
        where: { id, ownerId, updatedAt: seenAt },
        data: { ownerAcceptedAt: new Date() },
      })
      return ok(count === 1)
    } catch (error) {
      return err(dbError('Failed to accept steel agent ownership', error))
    }
  },

  /** Returns whether there was an acceptance to withdraw. */
  async withdrawOwnerConsent(id: string): Promise<Result<boolean>> {
    try {
      const { count } = await prisma.steelAgent.updateMany({
        where: { id, ownerAcceptedAt: { not: null } },
        data: { ownerAcceptedAt: null },
      })
      return ok(count === 1)
    } catch (error) {
      return err(dbError('Failed to withdraw steel agent consent', error))
    }
  },

  async delete(id: string): Promise<Result<true>> {
    try {
      // Memories and skills of the agent are soft-deleted first: the FK then
      // only clears `agentId`, and a row that is already deleted never
      // reaches the default Steel IA (conversations are kept on purpose).
      const deletedAt = new Date()
      await prisma.$transaction([
        // Its chats stay as read-only history (ADR 0079).
        prisma.aiConversation.updateMany({
          where: { agentId: id, archivedAt: null },
          data: { archivedAt: deletedAt },
        }),
        prisma.aiMemory.updateMany({
          where: { agentId: id, deletedAt: null },
          data: { deletedAt },
        }),
        prisma.aiSkill.updateMany({
          where: { agentId: id, deletedAt: null },
          data: { deletedAt },
        }),
        prisma.steelAgent.delete({ where: { id } }),
      ])
      return ok(true)
    } catch (error) {
      return err(dbError('Failed to delete steel agent', error))
    }
  },

  /** Enabled, accepted SCHEDULE agents of every workspace (worker tick). */
  async listScheduled(): Promise<Result<SteelAgent[]>> {
    try {
      const agents = await prisma.steelAgent.findMany({
        where: {
          triggerType: 'SCHEDULE',
          enabled: true,
          cron: { not: null },
          ownerAcceptedAt: { not: null },
        },
      })
      return ok(agents)
    } catch (error) {
      return err(dbError('Failed to list scheduled steel agents', error))
    }
  },

  /** Enabled, accepted agents among `ids` (mentions, assignment). */
  async listEnabledByIds(
    workspaceId: string,
    ids: string[],
  ): Promise<Result<SteelAgent[]>> {
    if (ids.length === 0) return ok([])
    try {
      const agents = await prisma.steelAgent.findMany({
        where: {
          workspaceId,
          enabled: true,
          ownerAcceptedAt: { not: null },
          id: { in: ids },
        },
      })
      return ok(agents)
    } catch (error) {
      return err(dbError('Failed to list steel agents by id', error))
    }
  },

  /** Enabled, accepted EVENT agents of a workspace listening to `eventKey`. */
  async listByEvent(
    workspaceId: string,
    eventKey: string,
  ): Promise<Result<SteelAgent[]>> {
    try {
      const agents = await prisma.steelAgent.findMany({
        where: {
          workspaceId,
          triggerType: 'EVENT',
          enabled: true,
          ownerAcceptedAt: { not: null },
          eventKey,
        },
      })
      return ok(agents)
    } catch (error) {
      return err(dbError('Failed to list event steel agents', error))
    }
  },

  /**
   * Claims a cron occurrence: only one tick wins (`lastRunAt` older than the
   * occurrence, or empty). Returns whether this caller won.
   */
  async claimOccurrence(
    id: string,
    occurrence: Date,
    nextRunAt: Date | null,
  ): Promise<Result<boolean>> {
    try {
      const { count } = await prisma.steelAgent.updateMany({
        where: {
          id,
          OR: [{ lastRunAt: null }, { lastRunAt: { lt: occurrence } }],
        },
        data: { lastRunAt: occurrence, nextRunAt },
      })
      return ok(count === 1)
    } catch (error) {
      return err(dbError('Failed to claim steel agent occurrence', error))
    }
  },
}

/** Executions of an agent. */
export const SteelAgentRunRepository = {
  async create(data: {
    workspaceId: string
    agentId: string
    triggerType: SteelAgentTriggerType
    triggerPayload?: Prisma.InputJsonValue
    startedById?: string | null
    status?: SteelAgentRunStatus
    summary?: string | null
    finishedAt?: Date | null
    /** "Testar agente": writes simulated, no approvals. */
    isTest?: boolean
    /** Run this test re-executes (A4). */
    rerunOfId?: string | null
    /** A7: run that delegated this one, and how deep the chain is. */
    parentRunId?: string | null
    depth?: number
    /** Third-party content the caller had already read (ADR 0091). */
    externalSources?: string[]
  }): Promise<Result<SteelAgentRun>> {
    try {
      const run = await prisma.steelAgentRun.create({ data })
      return ok(run)
    } catch (error) {
      return err(dbError('Failed to create steel agent run', error))
    }
  },

  async findDetail(
    id: string,
    workspaceId: string,
  ): Promise<Result<SteelAgentRunDetail>> {
    try {
      const run = await prisma.steelAgentRun.findFirst({
        where: { id, workspaceId },
        include: {
          agent: { select: { id: true, name: true, ownerId: true } },
          steps: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
          pendingActions: { orderBy: { createdAt: 'asc' } },
        },
      })
      if (!run) return err(steelAgentRunNotFound())
      return ok(run)
    } catch (error) {
      return err(dbError('Failed to find steel agent run', error))
    }
  },

  /** Run + agent + tools, unscoped (worker side). */
  async findForExecution(id: string): Promise<Result<SteelAgentRunWithAgent>> {
    try {
      const run = await prisma.steelAgentRun.findUnique({
        where: { id },
        include: { agent: { include: { tools: true } } },
      })
      if (!run) return err(steelAgentRunNotFound())
      return ok(run)
    } catch (error) {
      return err(dbError('Failed to load steel agent run', error))
    }
  },

  async listByAgent(
    agentId: string,
    filter: { limit: number; status?: SteelAgentRunStatus },
  ): Promise<Result<SteelAgentRun[]>> {
    try {
      const runs = await prisma.steelAgentRun.findMany({
        where: {
          agentId,
          ...(filter.status ? { status: filter.status } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: filter.limit,
      })
      return ok(runs)
    } catch (error) {
      return err(dbError('Failed to list steel agent runs', error))
    }
  },

  /**
   * Conditional status change: only succeeds while the run is in one of
   * `from` (one runner wins; a duplicated job becomes a no-op).
   */
  async claim(
    id: string,
    from: SteelAgentRunStatus[],
    data: Prisma.SteelAgentRunUpdateManyMutationInput,
  ): Promise<Result<boolean>> {
    try {
      const { count } = await prisma.steelAgentRun.updateMany({
        where: { id, status: { in: from } },
        data,
      })
      return ok(count === 1)
    } catch (error) {
      return err(dbError('Failed to claim steel agent run', error))
    }
  },

  async update(
    id: string,
    data: Prisma.SteelAgentRunUpdateInput,
  ): Promise<Result<SteelAgentRun>> {
    try {
      const run = await prisma.steelAgentRun.update({ where: { id }, data })
      return ok(run)
    } catch (error) {
      return err(dbError('Failed to update steel agent run', error))
    }
  },

  /** Takes a RUNNING run whose worker died (ADR 0096); one caller wins. */
  async takeOver(
    id: string,
    now: Date,
    lease: { leaseToken: string; leaseUntil: Date },
  ): Promise<Result<boolean>> {
    try {
      const { count } = await prisma.steelAgentRun.updateMany({
        where: {
          id,
          status: 'RUNNING',
          OR: [
            { leaseUntil: { lt: now } },
            {
              leaseUntil: null,
              updatedAt: { lt: new Date(now.getTime() - RUN_WITHOUT_LEASE_MS) },
            },
          ],
        },
        data: lease,
      })
      return ok(count === 1)
    } catch (error) {
      return err(dbError('Failed to take over steel agent run', error))
    }
  },

  /** Saves the progress and/or renews the lease; false = no longer ours. */
  async keepLease(
    id: string,
    leaseToken: string,
    data: {
      leaseUntil: Date
      state?: Prisma.InputJsonValue
      externalSources?: string[]
    },
  ): Promise<Result<boolean>> {
    try {
      const { count } = await prisma.steelAgentRun.updateMany({
        where: { id, status: 'RUNNING', leaseToken },
        data,
      })
      return ok(count === 1)
    } catch (error) {
      return err(dbError('Failed to save steel agent run progress', error))
    }
  },

  /**
   * Runs nobody is moving (worker tick): the worker died, every action was
   * decided but the run was not resumed, or the job never reached the queue.
   * Old QUEUED and WAITING runs stay as they are, so nothing from long ago
   * starts by surprise.
   */
  async listStuck(now: Date): Promise<Result<string[]>> {
    const ago = (ms: number) => new Date(now.getTime() - ms)
    try {
      const runs = await prisma.steelAgentRun.findMany({
        where: {
          OR: [
            // A delegated run is resumed by the one that called it; on its
            // own only when that did not happen.
            {
              status: 'RUNNING',
              parentRunId: null,
              leaseUntil: { lt: ago(MINUTE_MS) },
            },
            { status: 'RUNNING', leaseUntil: { lt: ago(10 * MINUTE_MS) } },
            {
              status: 'RUNNING',
              leaseUntil: null,
              updatedAt: { lt: ago(RUN_WITHOUT_LEASE_MS) },
            },
            {
              status: 'QUEUED',
              parentRunId: null,
              createdAt: { lt: ago(5 * MINUTE_MS), gt: ago(60 * MINUTE_MS) },
            },
            {
              status: 'WAITING_APPROVAL',
              updatedAt: {
                lt: ago(2 * MINUTE_MS),
                gt: ago(7 * 24 * 60 * MINUTE_MS),
              },
              pendingActions: { some: {}, none: { status: 'PENDING' } },
            },
          ],
        },
        select: { id: true },
        orderBy: { updatedAt: 'asc' },
        take: 100,
      })
      return ok(runs.map((run) => run.id))
    } catch (error) {
      return err(dbError('Failed to list stuck steel agent runs', error))
    }
  },

  /** Runs that count against the monthly cap (SKIPPED and test ones do not). */
  async countSince(agentId: string, since: Date): Promise<Result<number>> {
    try {
      const count = await prisma.steelAgentRun.count({
        where: {
          agentId,
          createdAt: { gte: since },
          status: { not: 'SKIPPED' },
          isTest: false,
        },
      })
      return ok(count)
    } catch (error) {
      return err(dbError('Failed to count steel agent runs', error))
    }
  },

  /** Every action proposed by a run, oldest first. */
  async listActions(runId: string): Promise<Result<AiPendingAction[]>> {
    try {
      const actions = await prisma.aiPendingAction.findMany({
        where: { agentRunId: runId },
        orderBy: { createdAt: 'asc' },
      })
      return ok(actions)
    } catch (error) {
      return err(dbError('Failed to list steel agent run actions', error))
    }
  },

  /** Agent actions still PENDING past their expiry (worker tick). */
  async listOverdueActions(now: Date): Promise<Result<AiPendingAction[]>> {
    try {
      const actions = await prisma.aiPendingAction.findMany({
        where: {
          agentRunId: { not: null },
          status: 'PENDING',
          expiresAt: { lt: now },
        },
        take: 500,
      })
      return ok(actions)
    } catch (error) {
      return err(dbError('Failed to list overdue agent actions', error))
    }
  },
}

/** Timeline of a run. */
export const SteelAgentRunStepRepository = {
  async create(data: {
    runId: string
    kind: SteelAgentRunStepKind
    status: SteelAgentRunStepStatus
    toolName?: string | null
    toolCallId?: string | null
    pendingActionId?: string | null
    input?: Prisma.InputJsonValue
    output?: Prisma.InputJsonValue
    error?: string | null
  }): Promise<Result<SteelAgentRunStep>> {
    try {
      const step = await prisma.steelAgentRunStep.create({ data })
      return ok(step)
    } catch (error) {
      return err(dbError('Failed to create steel agent run step', error))
    }
  },

  /** Records the decision on the APPROVAL step of a pending action. */
  async updateByPendingAction(
    pendingActionId: string,
    data: {
      status: SteelAgentRunStepStatus
      output?: Prisma.InputJsonValue
      error?: string | null
    },
  ): Promise<Result<number>> {
    try {
      const { count } = await prisma.steelAgentRunStep.updateMany({
        where: { pendingActionId, kind: 'APPROVAL' },
        data,
      })
      return ok(count)
    } catch (error) {
      return err(dbError('Failed to update steel agent approval step', error))
    }
  },
}

/** Tickets and leads handed to a Steel Agent (one agent per record). */
export const SteelAgentAssignmentRepository = {
  async find(
    entityType: SteelAgentAssignmentEntity,
    entityId: string,
    workspaceId: string,
  ): Promise<Result<SteelAgentAssignment | null>> {
    try {
      const row = await prisma.steelAgentAssignment.findFirst({
        where: { entityType, entityId, workspaceId },
      })
      return ok(row)
    } catch (error) {
      return err(dbError('Failed to find steel agent assignment', error))
    }
  },

  /** Hands the record to `agentId`; re-assigning replaces the previous one. */
  async upsert(data: {
    workspaceId: string
    agentId: string
    entityType: SteelAgentAssignmentEntity
    entityId: string
    assignedById: string | null
  }): Promise<Result<SteelAgentAssignment>> {
    try {
      const row = await prisma.steelAgentAssignment.upsert({
        where: {
          entityType_entityId: {
            entityType: data.entityType,
            entityId: data.entityId,
          },
        },
        create: data,
        update: {
          agentId: data.agentId,
          assignedById: data.assignedById,
          createdAt: new Date(),
        },
      })
      return ok(row)
    } catch (error) {
      return err(dbError('Failed to assign steel agent', error))
    }
  },

  async remove(
    entityType: SteelAgentAssignmentEntity,
    entityId: string,
    workspaceId: string,
  ): Promise<Result<number>> {
    try {
      const { count } = await prisma.steelAgentAssignment.deleteMany({
        where: { entityType, entityId, workspaceId },
      })
      return ok(count)
    } catch (error) {
      return err(dbError('Failed to unassign steel agent', error))
    }
  },
}

export interface DelegateTargetRow {
  id: string
  name: string
  description: string | null
  enabled: boolean
  readOnly: boolean
}

/** Delegation graph between agents (A7). */
export const SteelAgentDelegateRepository = {
  /** Agents `agentId` may delegate to (same workspace by construction). */
  async listTargets(agentId: string): Promise<Result<DelegateTargetRow[]>> {
    try {
      const rows = await prisma.steelAgentDelegate.findMany({
        // The system agent is never a delegation target.
        where: { agentId, target: { systemKey: null } },
        select: {
          target: {
            select: {
              id: true,
              name: true,
              description: true,
              enabled: true,
              readOnly: true,
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      })
      return ok(rows.map((row) => row.target))
    } catch (error) {
      return err(dbError('Failed to list steel agent delegates', error))
    }
  },

  /**
   * Ids of delegable agents of `workspaceId` among `ids` (validation on
   * save). The Steel AI system agent is never delegable.
   */
  async existingInWorkspace(
    workspaceId: string,
    ids: string[],
  ): Promise<Result<string[]>> {
    if (ids.length === 0) return ok([])
    try {
      const rows = await prisma.steelAgent.findMany({
        where: { workspaceId, id: { in: ids }, systemKey: null },
        select: { id: true },
      })
      return ok(rows.map((row) => row.id))
    } catch (error) {
      return err(dbError('Failed to check steel agent delegates', error))
    }
  },

  /**
   * Edges of the delegation graph of a workspace: `agentId → targetAgentId`
   * (cycle check on save).
   */
  async edges(
    workspaceId: string,
  ): Promise<Result<{ agentId: string; targetAgentId: string }[]>> {
    try {
      return ok(
        await prisma.steelAgentDelegate.findMany({
          where: { agent: { workspaceId } },
          select: { agentId: true, targetAgentId: true },
        }),
      )
    } catch (error) {
      return err(dbError('Failed to list steel agent delegations', error))
    }
  },

  /**
   * `parentRunId` links, root first, for the cycle guard of a run. A run
   * started by an "@" mention has no parent run: the chat agent that started
   * it (in its payload) is the root of the chain (ADR 0081).
   */
  async runChain(runId: string): Promise<Result<string[]>> {
    try {
      const chain: string[] = []
      let cursor: string | null = runId
      for (let hop = 0; cursor && hop < 10; hop++) {
        const run: {
          agentId: string
          parentRunId: string | null
          triggerPayload: Prisma.JsonValue
        } | null = await prisma.steelAgentRun.findUnique({
          where: { id: cursor },
          select: {
            agentId: true,
            parentRunId: true,
            triggerPayload: true,
          },
        })
        if (!run) break
        chain.unshift(run.agentId)
        if (!run.parentRunId) {
          const root = mentionRootAgentId(run.triggerPayload)
          if (root) chain.unshift(root)
        }
        cursor = run.parentRunId
      }
      return ok(chain)
    } catch (error) {
      return err(dbError('Failed to read the delegation chain', error))
    }
  },

  /**
   * Input + output tokens of every run below `runId` (children, grandchildren…),
   * not counting the run itself: what a delegating run must add to its own use
   * to know what its chain spent (shared budget, ADR 0081).
   */
  async descendantTokens(runId: string): Promise<Result<number>> {
    try {
      let total = 0
      let level = [runId]
      for (let hop = 0; level.length > 0 && hop < 4; hop++) {
        const rows = await prisma.steelAgentRun.findMany({
          where: { parentRunId: { in: level } },
          select: { id: true, inputTokens: true, outputTokens: true },
        })
        for (const row of rows) total += row.inputTokens + row.outputTokens
        level = rows.map((row) => row.id)
      }
      return ok(total)
    } catch (error) {
      return err(dbError('Failed to sum the delegated tokens', error))
    }
  },
}
