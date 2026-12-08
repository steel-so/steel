import type {
  CrmWorkflow,
  CrmWorkflowInFlightPolicy,
  CrmWorkflowRun,
  CrmWorkflowRunStatus,
  CrmWorkflowRunStep,
  CrmWorkflowRunStepStatus,
  CrmWorkflowStatus,
  CrmWorkflowTriggerType,
  CrmWorkflowVersion,
} from '@prisma/client'
import { Prisma } from '@prisma/client'
import { deriveRunSubject } from '@/src/lib/crm-workflow/subject'
import { prisma } from '@/src/lib/prisma'
import { err, ok, type Result } from '@/src/lib/result'
import type {
  CrmWorkflowDefinition,
  ListCrmWorkflowRunsQuery,
} from '@/src/schemas/crm-workflow.schema'
import { dbError } from './db-error'

export type CrmWorkflowRunListItem = CrmWorkflowRun & {
  version: { version: number } | null
}
export type CrmWorkflowRunWithSteps = CrmWorkflowRun & {
  steps: CrmWorkflowRunStep[]
  version: { version: number } | null
}

const RUN_VERSION_SELECT = { select: { version: true } } as const
const OPEN_RUN_STATUSES: CrmWorkflowRunStatus[] = [
  'PENDING',
  'RUNNING',
  'WAITING',
]

export type CrmWorkflowWithDraft = CrmWorkflow & {
  versions: CrmWorkflowVersion[]
}
export type CrmWorkflowWithActiveVersion = CrmWorkflow & {
  activeVersion: CrmWorkflowVersion | null
}

/** Acesso a dados de CrmWorkflow + criação do primeiro CrmWorkflowVersion (DRAFT). */
export const CrmWorkflowRepository = {
  async create(data: {
    workspaceId: string
    createdById: string
    name: string
    description: string | null
    initialDefinition: CrmWorkflowDefinition
  }): Promise<Result<CrmWorkflowWithDraft>> {
    try {
      const created = await prisma.crmWorkflow.create({
        data: {
          name: data.name,
          description: data.description,
          workspace: { connect: { id: data.workspaceId } },
          createdBy: { connect: { id: data.createdById } },
          versions: {
            create: {
              version: 1,
              status: 'DRAFT',
              definition:
                data.initialDefinition as unknown as Prisma.JsonObject,
            },
          },
        },
        include: { versions: true },
      })
      return ok(created)
    } catch (error) {
      return err(dbError('Failed to create CRM workflow', error))
    }
  },

  async findById(id: string): Promise<Result<CrmWorkflow | null>> {
    try {
      const workflow = await prisma.crmWorkflow.findUnique({ where: { id } })
      return ok(workflow)
    } catch (error) {
      return err(dbError('Failed to find CRM workflow by id', error))
    }
  },

  /** Archived automations stay out of the list unless asked for. */
  async listByWorkspace(
    workspaceId: string,
    options: { includeArchived?: boolean } = {},
  ): Promise<Result<CrmWorkflow[]>> {
    try {
      const workflows = await prisma.crmWorkflow.findMany({
        where: {
          workspaceId,
          deletedAt: null,
          ...(options.includeArchived ? {} : { archivedAt: null }),
        },
        orderBy: { createdAt: 'desc' },
      })
      return ok(workflows)
    } catch (error) {
      return err(dbError('Failed to list CRM workflows', error))
    }
  },

  /** Failure and in-flight counters of each workflow, for the list badges. */
  async runStats(
    workflowIds: string[],
    now: Date = new Date(),
  ): Promise<
    Result<
      Map<
        string,
        { failedRuns7d: number; runningRuns: number; waitingRuns: number }
      >
    >
  > {
    if (workflowIds.length === 0) return ok(new Map())
    try {
      const since = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000)
      const [failed, open] = await Promise.all([
        prisma.crmWorkflowRun.groupBy({
          by: ['workflowId'],
          where: {
            workflowId: { in: workflowIds },
            status: 'FAILED',
            createdAt: { gte: since },
          },
          _count: { _all: true },
        }),
        prisma.crmWorkflowRun.groupBy({
          by: ['workflowId', 'status'],
          where: {
            workflowId: { in: workflowIds },
            status: { in: ['RUNNING', 'WAITING'] },
          },
          _count: { _all: true },
        }),
      ])
      const stats = new Map(
        workflowIds.map((id) => [
          id,
          { failedRuns7d: 0, runningRuns: 0, waitingRuns: 0 },
        ]),
      )
      for (const row of failed) {
        const entry = stats.get(row.workflowId)
        if (entry) entry.failedRuns7d = row._count._all
      }
      for (const row of open) {
        const entry = stats.get(row.workflowId)
        if (!entry) continue
        if (row.status === 'RUNNING') entry.runningRuns = row._count._all
        else entry.waitingRuns = row._count._all
      }
      return ok(stats)
    } catch (error) {
      return err(dbError('Failed to count CRM workflow runs', error))
    }
  },

  async update(
    id: string,
    data: {
      updatedById: string
      name?: string
      description?: string | null
      status?: CrmWorkflowStatus
      activeVersionId?: string | null
      lastRunAt?: Date | null
      pausedAt?: Date | null
      inFlightPolicy?: CrmWorkflowInFlightPolicy
      canceledAt?: Date | null
      canceledById?: string | null
      archivedAt?: Date | null
    },
  ): Promise<Result<CrmWorkflow>> {
    try {
      const workflow = await prisma.crmWorkflow.update({ where: { id }, data })
      return ok(workflow)
    } catch (error) {
      return err(dbError('Failed to update CRM workflow', error))
    }
  },

  /** A canceled automation keeps its status; any other stops (PAUSED). */
  async softDelete(
    id: string,
    updatedById: string,
  ): Promise<Result<CrmWorkflow>> {
    try {
      const current = await prisma.crmWorkflow.findUnique({
        where: { id },
        select: { status: true },
      })
      const workflow = await prisma.crmWorkflow.update({
        where: { id },
        data: {
          deletedAt: new Date(),
          updatedById,
          ...(current?.status === 'CANCELED' ? {} : { status: 'PAUSED' }),
        },
      })
      return ok(workflow)
    } catch (error) {
      return err(dbError('Failed to delete CRM workflow', error))
    }
  },

  /**
   * Copy of an automation: a new DRAFT with the source's definition at its
   * latest state (the draft the user sees), inactive and never run.
   */
  async duplicate(data: {
    source: CrmWorkflow
    name: string
    createdById: string
    definition: CrmWorkflowDefinition
  }): Promise<Result<CrmWorkflowWithDraft>> {
    try {
      const created = await prisma.crmWorkflow.create({
        data: {
          name: data.name,
          description: data.source.description,
          duplicatedFromId: data.source.id,
          workspace: { connect: { id: data.source.workspaceId } },
          createdBy: { connect: { id: data.createdById } },
          versions: {
            create: {
              version: 1,
              status: 'DRAFT',
              definition: data.definition as unknown as Prisma.JsonObject,
              createdById: data.createdById,
              changeNote: `Cópia de "${data.source.name}"`,
            },
          },
        },
        include: { versions: true },
      })
      return ok(created)
    } catch (error) {
      return err(dbError('Failed to duplicate CRM workflow', error))
    }
  },

  /** Workflows ACTIVE de um workspace, com versão ativa carregada — usado pro dispatch de record-is-*. */
  async findActiveByWorkspace(
    workspaceId: string,
  ): Promise<Result<CrmWorkflowWithActiveVersion[]>> {
    try {
      const list = await prisma.crmWorkflow.findMany({
        where: {
          workspaceId,
          deletedAt: null,
          status: 'ACTIVE',
          activeVersionId: { not: null },
        },
        include: { activeVersion: true },
      })
      return ok(list)
    } catch (error) {
      return err(
        dbError('Failed to find active CRM workflows by workspace', error),
      )
    }
  },

  /** Cross-workspace: todos os workflows ACTIVE — usado pelo scheduler de cron. */
  async findAllActive(): Promise<Result<CrmWorkflowWithActiveVersion[]>> {
    try {
      const list = await prisma.crmWorkflow.findMany({
        where: {
          deletedAt: null,
          status: 'ACTIVE',
          activeVersionId: { not: null },
        },
        include: { activeVersion: true },
      })
      return ok(list)
    } catch (error) {
      return err(dbError('Failed to find all active CRM workflows', error))
    }
  },

  /**
   * Todos os workflows ACTIVE com trigger `webhook`, filtrados em memória
   * pelo token no JSON da versão ativa (volume pequeno por workspace).
   */
  async findActiveByWebhookToken(
    token: string,
  ): Promise<Result<CrmWorkflowWithActiveVersion | null>> {
    try {
      const list = await prisma.crmWorkflow.findMany({
        where: {
          deletedAt: null,
          status: 'ACTIVE',
          activeVersionId: { not: null },
        },
        include: { activeVersion: true },
      })
      const match = list.find((wf) => {
        const trigger = (wf.activeVersion?.definition as { trigger?: unknown })
          ?.trigger as { data?: { type?: string; token?: string } } | undefined
        return trigger?.data?.type === 'webhook' && trigger.data.token === token
      })
      return ok(match ?? null)
    } catch (error) {
      return err(dbError('Failed to find CRM workflow by webhook token', error))
    }
  },
}

export const CrmWorkflowVersionRepository = {
  async findById(id: string): Promise<Result<CrmWorkflowVersion | null>> {
    try {
      const version = await prisma.crmWorkflowVersion.findUnique({
        where: { id },
      })
      return ok(version)
    } catch (error) {
      return err(dbError('Failed to find CRM workflow version by id', error))
    }
  },

  async findInWorkflow(
    workflowId: string,
    versionId: string,
  ): Promise<Result<CrmWorkflowVersion | null>> {
    try {
      const version = await prisma.crmWorkflowVersion.findFirst({
        where: { id: versionId, workflowId },
      })
      return ok(version)
    } catch (error) {
      return err(dbError('Failed to find CRM workflow version', error))
    }
  },

  async findDraft(
    workflowId: string,
  ): Promise<Result<CrmWorkflowVersion | null>> {
    try {
      const version = await prisma.crmWorkflowVersion.findFirst({
        where: { workflowId, status: 'DRAFT' },
        orderBy: { version: 'desc' },
      })
      return ok(version)
    } catch (error) {
      return err(dbError('Failed to find CRM workflow draft version', error))
    }
  },

  async findActive(
    workflowId: string,
  ): Promise<Result<CrmWorkflowVersion | null>> {
    try {
      const version = await prisma.crmWorkflowVersion.findFirst({
        where: { workflowId, status: 'ACTIVE' },
        orderBy: { version: 'desc' },
      })
      return ok(version)
    } catch (error) {
      return err(dbError('Failed to find CRM workflow active version', error))
    }
  },

  async listByWorkflow(
    workflowId: string,
  ): Promise<Result<CrmWorkflowVersion[]>> {
    try {
      const list = await prisma.crmWorkflowVersion.findMany({
        where: { workflowId },
        orderBy: { version: 'desc' },
      })
      return ok(list)
    } catch (error) {
      return err(dbError('Failed to list CRM workflow versions', error))
    }
  },

  async updateDefinition(
    id: string,
    definition: CrmWorkflowDefinition,
  ): Promise<Result<CrmWorkflowVersion>> {
    try {
      const updated = await prisma.crmWorkflowVersion.update({
        where: { id },
        data: { definition: definition as unknown as Prisma.JsonObject },
      })
      return ok(updated)
    } catch (error) {
      return err(
        dbError('Failed to update CRM workflow version definition', error),
      )
    }
  },

  /**
   * Activate: arquiva a versão ACTIVE atual e promove o DRAFT para ACTIVE.
   * Cria um novo DRAFT vazio espelhando o `definition` recém-ativado, pra
   * que o usuário continue editando sem perder o estado.
   */
  async activateDraft(
    workflowId: string,
    draftId: string,
    publish: {
      actorId: string
      changeNote?: string | null
      /** Snapshot of the automation's name and description. */
      settings: { name: string; description: string | null }
      now?: Date
    },
  ): Promise<
    Result<{ activated: CrmWorkflowVersion; newDraft: CrmWorkflowVersion }>
  > {
    try {
      const result = await prisma.$transaction(async (tx) => {
        const draft = await tx.crmWorkflowVersion.findUnique({
          where: { id: draftId },
        })
        if (
          !draft ||
          draft.workflowId !== workflowId ||
          draft.status !== 'DRAFT'
        ) {
          throw new Error('draft-invalid')
        }
        await tx.crmWorkflowVersion.updateMany({
          where: { workflowId, status: 'ACTIVE' },
          data: { status: 'ARCHIVED' },
        })
        const definition = {
          ...(draft.definition as Record<string, unknown>),
          settings: publish.settings,
        }
        const activated = await tx.crmWorkflowVersion.update({
          where: { id: draftId },
          data: {
            status: 'ACTIVE',
            definition: definition as Prisma.InputJsonValue,
            createdById: publish.actorId,
            changeNote: publish.changeNote ?? draft.changeNote,
            publishedAt: publish.now ?? new Date(),
          },
        })
        const newDraft = await tx.crmWorkflowVersion.create({
          data: {
            workflowId,
            version: activated.version + 1,
            status: 'DRAFT',
            definition: activated.definition as Prisma.InputJsonValue,
          },
        })
        await tx.crmWorkflow.update({
          where: { id: workflowId },
          data: {
            status: 'ACTIVE',
            activeVersionId: activated.id,
            pausedAt: null,
            inFlightPolicy: 'KEEP',
            updatedById: publish.actorId,
          },
        })
        return { activated, newDraft }
      })
      return ok(result)
    } catch (error) {
      return err(dbError('Failed to activate CRM workflow draft', error))
    }
  },

  /**
   * Restore: the draft takes the definition of an older version, which the
   * user then publishes explicitly (it becomes the next version number).
   */
  async restoreIntoDraft(
    workflowId: string,
    sourceVersionId: string,
  ): Promise<Result<CrmWorkflowVersion | null>> {
    try {
      const result = await prisma.$transaction(async (tx) => {
        const source = await tx.crmWorkflowVersion.findFirst({
          where: { id: sourceVersionId, workflowId },
        })
        const draft = await tx.crmWorkflowVersion.findFirst({
          where: { workflowId, status: 'DRAFT' },
          orderBy: { version: 'desc' },
        })
        if (!source || !draft) return null
        return tx.crmWorkflowVersion.update({
          where: { id: draft.id },
          data: {
            definition: source.definition as Prisma.InputJsonValue,
            restoredFromVersion: source.version,
            changeNote: `Restaurada da versão ${source.version}`,
          },
        })
      })
      return ok(result)
    } catch (error) {
      return err(dbError('Failed to restore CRM workflow version', error))
    }
  },

  /**
   * Discard: descarta as alterações no draft, copiando de volta da versão
   * ACTIVE. `null` quando o workflow não tem draft.
   */
  async discardDraft(
    workflowId: string,
  ): Promise<Result<CrmWorkflowVersion | null>> {
    try {
      const result = await prisma.$transaction(async (tx) => {
        const active = await tx.crmWorkflowVersion.findFirst({
          where: { workflowId, status: 'ACTIVE' },
        })
        const draft = await tx.crmWorkflowVersion.findFirst({
          where: { workflowId, status: 'DRAFT' },
          orderBy: { version: 'desc' },
        })
        if (!draft) return null
        const definition = active
          ? (active.definition as Prisma.InputJsonValue)
          : ({
              trigger: { id: 'trigger', position: { x: 0, y: 0 }, data: null },
              nodes: [],
              edges: [],
            } as Prisma.InputJsonValue)
        return tx.crmWorkflowVersion.update({
          where: { id: draft.id },
          data: { definition, restoredFromVersion: null, changeNote: null },
        })
      })
      return ok(result)
    } catch (error) {
      return err(dbError('Failed to discard CRM workflow draft', error))
    }
  },
}

export const CrmWorkflowRunRepository = {
  /** Workflow (id, name, owner) a run belongs to — notification target. */
  async findRunWorkflow(
    runId: string,
  ): Promise<Result<{ id: string; name: string; createdById: string } | null>> {
    try {
      const run = await prisma.crmWorkflowRun.findUnique({
        where: { id: runId },
        select: {
          workflow: { select: { id: true, name: true, createdById: true } },
        },
      })
      return ok(run?.workflow ?? null)
    } catch (error) {
      return err(dbError('Failed to find the workflow of a CRM run', error))
    }
  },

  /**
   * The event and the record the run is about are read from the trigger
   * payload, so every launch path fills the log the same way.
   */
  async create(data: {
    workflowId: string
    versionId: string
    triggerType: CrmWorkflowTriggerType
    triggerPayload: Prisma.InputJsonValue
    startedById: string | null
  }): Promise<Result<CrmWorkflowRun>> {
    try {
      const subject = deriveRunSubject(data.triggerType, data.triggerPayload)
      const run = await prisma.crmWorkflowRun.create({
        data: {
          workflow: { connect: { id: data.workflowId } },
          version: { connect: { id: data.versionId } },
          triggerType: data.triggerType,
          triggerPayload: data.triggerPayload,
          triggerEvent: subject.triggerEvent,
          entityType: subject.entityType,
          entityId: subject.entityId,
          entityLabel: subject.entityLabel,
          startedBy: data.startedById
            ? { connect: { id: data.startedById } }
            : undefined,
        },
      })
      return ok(run)
    } catch (error) {
      return err(dbError('Failed to create CRM workflow run', error))
    }
  },

  async findById(id: string): Promise<Result<CrmWorkflowRunWithSteps | null>> {
    try {
      const run = await prisma.crmWorkflowRun.findUnique({
        where: { id },
        include: {
          steps: { orderBy: { createdAt: 'asc' } },
          version: RUN_VERSION_SELECT,
        },
      })
      return ok(run)
    } catch (error) {
      return err(dbError('Failed to find CRM workflow run by id', error))
    }
  },

  async listByWorkflow(
    workflowId: string,
    filters: Partial<ListCrmWorkflowRunsQuery> = {},
  ): Promise<Result<CrmWorkflowRunListItem[]>> {
    try {
      const list = await prisma.crmWorkflowRun.findMany({
        where: {
          workflowId,
          ...(filters.status ? { status: filters.status } : {}),
          ...(filters.entityType ? { entityType: filters.entityType } : {}),
          ...(filters.entityId ? { entityId: filters.entityId } : {}),
          ...(filters.from || filters.to
            ? {
                createdAt: {
                  ...(filters.from ? { gte: filters.from } : {}),
                  ...(filters.to ? { lte: filters.to } : {}),
                },
              }
            : {}),
        },
        include: { version: RUN_VERSION_SELECT },
        orderBy: { createdAt: 'desc' },
        take: filters.limit ?? 50,
      })
      return ok(list)
    } catch (error) {
      return err(dbError('Failed to list CRM workflow runs', error))
    }
  },

  async setStatus(
    id: string,
    status: CrmWorkflowRunStatus,
    extra: {
      error?: string | null
      finishedAt?: Date | null
      outcome?: string | null
    } = {},
  ): Promise<Result<CrmWorkflowRun>> {
    try {
      const run = await prisma.crmWorkflowRun.update({
        where: { id },
        data: {
          status,
          error: extra.error,
          outcome: extra.outcome,
          finishedAt: extra.finishedAt,
          startedAt: status === 'RUNNING' ? new Date() : undefined,
        },
      })
      return ok(run)
    } catch (error) {
      return err(dbError('Failed to update CRM workflow run status', error))
    }
  },

  async createStep(data: {
    runId: string
    nodeId: string
    nodeType: string
    status?: CrmWorkflowRunStepStatus
    input?: Prisma.InputJsonValue
    attempts?: number
  }): Promise<Result<CrmWorkflowRunStep>> {
    try {
      const step = await prisma.crmWorkflowRunStep.create({
        data: {
          runId: data.runId,
          nodeId: data.nodeId,
          nodeType: data.nodeType,
          status: data.status ?? 'PENDING',
          input: data.input,
          attempts: data.attempts,
        },
      })
      return ok(step)
    } catch (error) {
      return err(dbError('Failed to create CRM workflow run step', error))
    }
  },

  async updateStep(
    id: string,
    data: {
      status?: CrmWorkflowRunStepStatus
      output?: Prisma.InputJsonValue
      error?: string | null
      attempts?: number
      startedAt?: Date | null
      finishedAt?: Date | null
    },
  ): Promise<Result<CrmWorkflowRunStep>> {
    try {
      const step = await prisma.crmWorkflowRunStep.update({
        where: { id },
        data,
      })
      return ok(step)
    } catch (error) {
      return err(dbError('Failed to update CRM workflow run step', error))
    }
  },

  /** Marca run como pausado em um form: persiste scope e o step alvo. */
  async pause(
    id: string,
    data: { state: Prisma.InputJsonValue; waitingStepId: string },
  ): Promise<Result<CrmWorkflowRun>> {
    try {
      const run = await prisma.crmWorkflowRun.update({
        where: { id },
        data: { state: data.state, waitingStepId: data.waitingStepId },
      })
      return ok(run)
    } catch (error) {
      return err(dbError('Failed to pause CRM workflow run', error))
    }
  },

  async clearPause(id: string): Promise<Result<CrmWorkflowRun>> {
    try {
      const run = await prisma.crmWorkflowRun.update({
        where: { id },
        data: { state: Prisma.DbNull, waitingStepId: null },
      })
      return ok(run)
    } catch (error) {
      return err(dbError('Failed to clear CRM workflow run pause', error))
    }
  },

  /**
   * Cancels every run that has not finished (queued, running, waiting or
   * held) and closes its open steps. The history stays. Returns how many
   * runs were canceled.
   */
  async cancelOpenRuns(
    workflowId: string,
    reason: string,
    now: Date = new Date(),
  ): Promise<Result<number>> {
    try {
      const open = await prisma.crmWorkflowRun.findMany({
        where: { workflowId, status: { in: OPEN_RUN_STATUSES } },
        select: { id: true },
      })
      if (open.length === 0) return ok(0)
      const ids = open.map((run) => run.id)
      await prisma.$transaction([
        prisma.crmWorkflowRunStep.updateMany({
          where: { runId: { in: ids }, status: { in: ['PENDING', 'RUNNING'] } },
          data: { status: 'SKIPPED', error: reason, finishedAt: now },
        }),
        prisma.crmWorkflowRun.updateMany({
          where: { id: { in: ids }, status: { in: OPEN_RUN_STATUSES } },
          data: {
            status: 'CANCELED',
            error: reason,
            finishedAt: now,
            held: false,
            state: Prisma.DbNull,
            waitingStepId: null,
          },
        }),
      ])
      return ok(ids.length)
    } catch (error) {
      return err(dbError('Failed to cancel CRM workflow runs', error))
    }
  },

  /** Runs held by a pause (policy HOLD), oldest first. */
  async listHeld(workflowId: string): Promise<Result<CrmWorkflowRun[]>> {
    try {
      const runs = await prisma.crmWorkflowRun.findMany({
        where: { workflowId, held: true, status: 'WAITING' },
        orderBy: { createdAt: 'asc' },
      })
      return ok(runs)
    } catch (error) {
      return err(dbError('Failed to list held CRM workflow runs', error))
    }
  },

  /**
   * Retention: deletes the finished runs (and, by cascade, their steps) older
   * than `cutoff` in one workspace. Open runs are never touched.
   */
  async deleteFinishedBefore(
    workspaceId: string,
    cutoff: Date,
  ): Promise<Result<number>> {
    try {
      const result = await prisma.crmWorkflowRun.deleteMany({
        where: {
          workflow: { workspaceId },
          status: { in: ['COMPLETED', 'FAILED', 'CANCELED', 'SKIPPED'] },
          createdAt: { lt: cutoff },
        },
      })
      return ok(result.count)
    } catch (error) {
      return err(dbError('Failed to delete old CRM workflow runs', error))
    }
  },

  /** Workspaces that have runs, to walk them in the retention job. */
  async listWorkspacesWithRuns(): Promise<Result<string[]>> {
    try {
      const rows = await prisma.crmWorkflow.findMany({
        where: { runs: { some: {} } },
        select: { workspaceId: true },
        distinct: ['workspaceId'],
      })
      return ok(rows.map((row) => row.workspaceId))
    } catch (error) {
      return err(dbError('Failed to list workspaces with workflow runs', error))
    }
  },

  async bumpRerun(id: string): Promise<Result<CrmWorkflowRun>> {
    try {
      const run = await prisma.crmWorkflowRun.update({
        where: { id },
        data: {
          rerunCount: { increment: 1 },
          error: null,
          finishedAt: null,
          outcome: null,
        },
      })
      return ok(run)
    } catch (error) {
      return err(dbError('Failed to mark the CRM workflow run as rerun', error))
    }
  },
}
