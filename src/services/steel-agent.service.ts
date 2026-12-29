import type {
  ModuleKind,
  Prisma,
  Role,
  SteelAgentPolicy,
  SteelAgentTriggerType,
  SteelAgentVersion,
} from '@prisma/client'
import { auditMutation } from '@/lib/axiom/audit'
import { logFields } from '@/lib/axiom/log-fields'
import { logger } from '@/lib/axiom/logger'
import { CUSTOM_AGENT_LIMITS } from '@/src/config/plans'
import { conflict, forbidden } from '@/src/errors'
import {
  aiModelNotEnabled,
  steelAgentAutoNotAllowed,
  steelAgentChatOnlyTrigger,
  steelAgentCreateForbidden,
  steelAgentDelegateInvalid,
  steelAgentDisabled,
  steelAgentInvalidAvatar,
  steelAgentInvalidOwner,
  steelAgentInvalidTool,
  steelAgentInvalidTrigger,
  steelAgentLimitReached,
  steelAgentOwnerPending,
  steelAgentReadOnly,
  steelAgentRunNotFound,
  steelAgentsPaused,
} from '@/src/errors/app-error'
import { STEEL_AI_TOOLS } from '@/src/lib/ai/tools'
import { findTool } from '@/src/lib/ai/tools/registry'
import type { AnySteelAiTool } from '@/src/lib/ai/tools/types'
import { addUtcMonths, startOfUtcMonth } from '@/src/lib/ai/usage-period'
import { can } from '@/src/lib/permissions'
import { err, ok, type Result } from '@/src/lib/result'
import { parseAgentAvatarConfig } from '@/src/lib/steel-agents/avatar'
import {
  DELEGATE_TOOL_LABEL,
  DELEGATE_TOOL_NAME,
  MAX_DELEGATES_PER_AGENT,
} from '@/src/lib/steel-agents/delegation'
import { enqueueSteelAgentRun } from '@/src/lib/steel-agents/enqueue'
import { STEEL_AGENT_EVENTS } from '@/src/lib/steel-agents/events'
import {
  canRoleRunAuto,
  roleMayCreateAgents,
} from '@/src/lib/steel-agents/policy'
import {
  normalizeSteelAgentTrigger,
  steelAgentTriggerProblem,
} from '@/src/lib/steel-agents/schedule'
import {
  isSystemAgent,
  SYSTEM_AGENT_EDITABLE_FIELDS,
} from '@/src/lib/steel-agents/system-agent'
import { effectiveToolMode } from '@/src/lib/steel-agents/tool-mode'
import { versionContentChanged } from '@/src/lib/steel-agents/versions'
import { toEffectiveAiSettings } from '@/src/mappers/ai-settings.mapper'
import {
  toSteelAgentDTO,
  toSteelAgentRunDetailDTO,
  toSteelAgentRunDTO,
  toSteelAgentVersionRefDTO,
} from '@/src/mappers/steel-agent.mapper'
import { WorkspaceAiSettingsRepository } from '@/src/repositories/ai-settings.repository'
import { AiUsageAnalyticsRepository } from '@/src/repositories/ai-usage-analytics.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import {
  SteelAgentDelegateRepository,
  SteelAgentRepository,
  SteelAgentRunRepository,
  type SteelAgentToolInput,
} from '@/src/repositories/steel-agent.repository'
import { SteelAgentPolicyRepository } from '@/src/repositories/steel-agent-governance.repository'
import { WorkspaceRepository } from '@/src/repositories/workspace.repository'
import { WorkspaceModuleAccessRepository } from '@/src/repositories/workspace-module-access.repository'
import type {
  CreateSteelAgentDTO,
  ListSteelAgentRunsQueryDTO,
  UpdateSteelAgentDTO,
} from '@/src/schemas/steel-agent.schema'
import type {
  SteelAgentCatalogDTO,
  SteelAgentCostDTO,
  SteelAgentDTO,
  SteelAgentRunDetailDTO,
  SteelAgentRunDTO,
  SteelAgentUpdateResultDTO,
} from '@/types/steel-agent'
import { checkSteelAiMode } from './ai-conversation.service'
import { isModelUsable } from './ai-settings.service'
import { assertMember, type MembershipContext } from './authz'
import { notifyAgentOwnerConsent } from './steel-agent-notifications'
import { ensureSystemAgent } from './steel-agent-system'
import { SteelAgentVersionService } from './steel-agent-version.service'
import { loadMcpAgentTools } from './steel-mcp-tools'

/**
 * Steel Agents CRUD, catalog, run history and "Executar agora". RBAC
 * resource `steel-agents`: admins manage (CREATE/EDIT/DELETE), members and
 * viewers only VIEW. Approvals live in `steel-agent-approval.service.ts`.
 */

const RESOURCE = 'steel-agents'

/** Lookups over the static registry plus the workspace's MCP tools. */
async function toolLookups(workspaceId: string) {
  const mcp = await loadMcpAgentTools(workspaceId)
  const dynamic = new Map<string, AnySteelAiTool>(
    (mcp.ok ? mcp.value : []).map((tool) => [tool.name, tool]),
  )
  const find = (name: string) => findTool(name) ?? dynamic.get(name)
  return {
    mcp: mcp.ok ? mcp.value : [],
    kindOf: (name: string) => find(name)?.kind,
    labelOf: (name: string) =>
      name === DELEGATE_TOOL_NAME
        ? DELEGATE_TOOL_LABEL
        : (find(name)?.label ?? null),
  }
}

export function canManageSteelAgents(membership: MembershipContext): boolean {
  return (
    membership.isPrivileged ||
    (membership.permissions !== null &&
      can(membership.permissions, RESOURCE, 'EDIT'))
  )
}

/**
 * Who may run an agent by hand ("Executar"): its owner or whoever manages
 * agents. "@" mentions use the same rule (ADR 0081).
 */
export function canRunSteelAgent(
  membership: MembershipContext,
  agent: { ownerId: string | null },
  actorId: string,
): boolean {
  return agent.ownerId === actorId || canManageSteelAgents(membership)
}

/** Creating agents: the policy (when restricted) or the RBAC matrix. */
export function canCreateSteelAgents(
  membership: MembershipContext,
  policy: SteelAgentPolicy | null,
): boolean {
  const byPolicy = roleMayCreateAgents(policy, membership.role)
  if (byPolicy !== null) return byPolicy
  return (
    membership.isPrivileged ||
    (membership.permissions !== null &&
      can(membership.permissions, RESOURCE, 'CREATE'))
  )
}

/**
 * Edit/delete: the RBAC matrix, or — with a creators policy — the creator
 * of the agent while their role is still allowed to create.
 */
function mayChangeAgent(
  membership: MembershipContext,
  policy: SteelAgentPolicy | null,
  action: 'EDIT' | 'DELETE',
  actorId: string,
  createdById: string | null,
): boolean {
  if (
    membership.isPrivileged ||
    (membership.permissions !== null &&
      can(membership.permissions, RESOURCE, action))
  ) {
    return true
  }
  return (
    policy?.restrictCreators === true &&
    createdById === actorId &&
    canCreateSteelAgents(membership, policy)
  )
}

/** Whether the caller may edit this agent: the same rule `update` enforces. */
function canEditAgent(
  membership: MembershipContext,
  policy: SteelAgentPolicy | null,
  agent: { systemKey: string | null; createdById: string | null },
  actorId: string,
): boolean {
  // The system agent has no creator: only managers customize it.
  return isSystemAgent(agent)
    ? canManageSteelAgents(membership)
    : mayChangeAgent(membership, policy, 'EDIT', actorId, agent.createdById)
}

async function enabledModules(
  workspaceId: string,
): Promise<Result<ModuleKind[]>> {
  const modules =
    await WorkspaceModuleAccessRepository.listByWorkspace(workspaceId)
  if (!modules.ok) return modules
  return ok(modules.value.filter((m) => m.enabled).map((m) => m.module))
}

/** Every tool must exist and belong to an enabled module (or the platform). */
async function validateTools(
  workspaceId: string,
  tools: { toolName: string; mode: 'AUTO' | 'APPROVAL' }[],
): Promise<Result<SteelAgentToolInput[]>> {
  if (tools.length === 0) return ok([])
  const modules = await enabledModules(workspaceId)
  if (!modules.ok) return modules
  const lookups = await toolLookups(workspaceId)
  const find = (name: string) =>
    findTool(name) ?? lookups.mcp.find((tool) => tool.name === name)
  const out: SteelAgentToolInput[] = []
  for (const input of tools) {
    const tool = find(input.toolName)
    if (!tool || (tool.module && !modules.value.includes(tool.module))) {
      return err(steelAgentInvalidTool(input.toolName))
    }
    out.push({
      toolName: tool.name,
      mode: effectiveToolMode(tool.kind, input.mode, tool.name),
    })
  }
  return ok(out)
}

/** Label of the first tool that changes something, or null when none does. */
async function firstWriteTool(
  workspaceId: string,
  tools: { toolName: string }[],
): Promise<string | null> {
  if (tools.length === 0) return null
  const { kindOf, labelOf } = await toolLookups(workspaceId)
  const write = tools.find(({ toolName }) => {
    const kind = kindOf(toolName)
    return kind !== undefined && kind !== 'READ'
  })
  return write ? (labelOf(write.toolName) ?? write.toolName) : null
}

/**
 * A8: with the AUTO policy on, the role of whoever saves the agent has to
 * allow each tool that becomes automatic (tools already automatic before
 * the edit are left alone; the runner re-checks the owner's role anyway).
 */
function assertAutoAllowed(
  policy: SteelAgentPolicy | null,
  role: Role,
  tools: SteelAgentToolInput[],
  previouslyAuto: Set<string>,
): Result<true> {
  for (const tool of tools) {
    if (tool.mode !== 'AUTO' || previouslyAuto.has(tool.toolName)) continue
    const kind = findTool(tool.toolName)?.kind
    if (kind === 'READ') continue
    if (!canRoleRunAuto(policy, role, tool.toolName)) {
      return err(steelAgentAutoNotAllowed(tool.toolName))
    }
  }
  return ok(true)
}

/**
 * A7: delegates must be other agents of the workspace and must not close a
 * cycle in the delegation graph (the runner also guards each chain).
 */
async function validateDelegates(
  workspaceId: string,
  agentId: string | null,
  ids: string[],
): Promise<Result<string[]>> {
  const unique = [...new Set(ids)]
  if (unique.length > MAX_DELEGATES_PER_AGENT) {
    return err(
      steelAgentDelegateInvalid(
        `Um agente pode delegar a no máximo ${MAX_DELEGATES_PER_AGENT} agentes.`,
      ),
    )
  }
  if (agentId && unique.includes(agentId)) {
    return err(
      steelAgentDelegateInvalid('Um agente não pode delegar a si mesmo.'),
    )
  }
  const existing = await SteelAgentDelegateRepository.existingInWorkspace(
    workspaceId,
    unique,
  )
  if (!existing.ok) return existing
  if (existing.value.length !== unique.length) {
    return err(
      steelAgentDelegateInvalid(
        'Algum agente escolhido para delegação não existe neste workspace ou não aceita delegação (o Steel AI não aceita).',
      ),
    )
  }
  if (!agentId || unique.length === 0) return ok(unique)

  const edges = await SteelAgentDelegateRepository.edges(workspaceId)
  if (!edges.ok) return edges
  const next = new Map<string, string[]>()
  for (const edge of edges.value) {
    if (edge.agentId === agentId) continue
    next.set(edge.agentId, [
      ...(next.get(edge.agentId) ?? []),
      edge.targetAgentId,
    ])
  }
  // Can any new target already reach `agentId`?
  const seen = new Set<string>()
  const stack = [...unique]
  while (stack.length > 0) {
    const node = stack.pop() as string
    if (node === agentId) {
      return err(
        steelAgentDelegateInvalid(
          'Essa delegação criaria um ciclo entre agentes (A delega a B e B volta a A).',
        ),
      )
    }
    if (seen.has(node)) continue
    seen.add(node)
    stack.push(...(next.get(node) ?? []))
  }
  return ok(unique)
}

/**
 * The avatar is checked with the avatar lib (`validateAvatar`) and stored
 * normalized (palette names become hex). Null/undefined pass through.
 */
function normalizeAvatar(
  raw: Record<string, unknown> | null | undefined,
): Result<Prisma.InputJsonValue | null | undefined> {
  if (raw === null || raw === undefined) return ok(raw)
  const parsed = parseAgentAvatarConfig(raw)
  if (!parsed.ok) return err(steelAgentInvalidAvatar(parsed.message))
  return ok(parsed.value as unknown as Prisma.InputJsonValue)
}

/** The chat model of an agent has to be one the workspace can actually use. */
async function validateModelKey(
  workspaceId: string,
  modelKey: string | null | undefined,
): Promise<Result<true>> {
  if (!modelKey) return ok(true)
  const settings =
    await WorkspaceAiSettingsRepository.findByWorkspace(workspaceId)
  if (!settings.ok) return settings
  if (!isModelUsable(toEffectiveAiSettings(settings.value), modelKey)) {
    return err(aiModelNotEnabled())
  }
  return ok(true)
}

/**
 * The default chat mode has to be one the workspace allows (same switches the
 * chat checks on every message, so the server never trusts the client).
 */
async function validateChatMode(
  workspaceId: string,
  chatMode: 'EXPLORE' | 'AGENT' | 'AUTOPILOT' | null | undefined,
): Promise<Result<true>> {
  if (!chatMode) return ok(true)
  const settings =
    await WorkspaceAiSettingsRepository.findByWorkspace(workspaceId)
  if (!settings.ok) return settings
  return checkSteelAiMode(settings.value, chatMode)
}

/**
 * Per-plan cap of agents. A tier with no entry in `CUSTOM_AGENT_LIMITS` is
 * not limited (the number is a product decision, not set yet).
 */
async function assertAgentQuota(workspaceId: string): Promise<Result<true>> {
  const workspace = await WorkspaceRepository.findById(workspaceId)
  if (!workspace.ok) return workspace
  const limit = CUSTOM_AGENT_LIMITS[workspace.value.activePlan]
  if (limit === undefined || limit === null) return ok(true)
  const used = await SteelAgentRepository.countByWorkspace(workspaceId)
  if (!used.ok) return used
  if (used.value >= limit) {
    logger.warn(
      'steel_agents.limit_reached',
      logFields(
        { component: 'SteelAgentService', workspaceId },
        { plan: workspace.value.activePlan, limit },
      ),
    )
    return err(steelAgentLimitReached(limit))
  }
  return ok(true)
}

async function validateOwner(
  ownerId: string,
  workspaceId: string,
): Promise<Result<true>> {
  const membership = await MembershipRepository.findByUserAndWorkspace(
    ownerId,
    workspaceId,
  )
  if (!membership.ok) return membership
  if (!membership.value) return err(steelAgentInvalidOwner())
  return ok(true)
}

/** Creates a QUEUED MANUAL run (real or test) and enqueues it. */
async function startRun(
  actorId: string,
  workspaceId: string,
  agentId: string,
  test: boolean,
  /** A4: re-execute the trigger of this run as a test. */
  rerunOf?: string,
): Promise<Result<SteelAgentRunDTO>> {
  const membership = await assertMember(actorId, workspaceId, {
    resource: RESOURCE,
    action: 'VIEW',
  })
  if (!membership.ok) return membership
  const agent = await SteelAgentRepository.findById(agentId, workspaceId)
  if (!agent.ok) return agent
  if (!canRunSteelAgent(membership.value, agent.value, actorId)) {
    return err(forbidden())
  }
  if (isSystemAgent(agent.value)) {
    return err(
      conflict('O agente Steel AI é do sistema e não pode ser executado.'),
    )
  }
  if (!agent.value.ownerAcceptedAt) return err(steelAgentOwnerPending())
  if (!test && !agent.value.enabled) return err(steelAgentDisabled())
  if (!test) {
    const policy = await SteelAgentPolicyRepository.find(workspaceId)
    if (!policy.ok) return policy
    if (policy.value?.killedAt) return err(steelAgentsPaused())
  }

  let source: { triggerType: SteelAgentTriggerType; payload: unknown } | null =
    null
  if (rerunOf) {
    const original = await SteelAgentRunRepository.findDetail(
      rerunOf,
      workspaceId,
    )
    if (!original.ok) return original
    if (original.value.agentId !== agentId) return err(steelAgentRunNotFound())
    source = {
      triggerType: original.value.triggerType,
      payload: original.value.triggerPayload,
    }
  }

  const run = await SteelAgentRunRepository.create({
    workspaceId,
    agentId,
    triggerType: source?.triggerType ?? 'MANUAL',
    ...(source?.payload != null && {
      triggerPayload: source.payload as Prisma.InputJsonValue,
    }),
    startedById: actorId,
    ...(test && { isTest: true }),
    ...(rerunOf && { rerunOfId: rerunOf }),
  })
  if (!run.ok) return run
  const queued = await enqueueSteelAgentRun(run.value.id)
  if (!queued.ok) {
    await SteelAgentRunRepository.update(run.value.id, {
      status: 'FAILED',
      error: queued.error.message,
      finishedAt: new Date(),
    })
    return queued
  }

  auditMutation({
    entity: 'steel_agent_run',
    action: 'start',
    actorId,
    targetId: run.value.id,
    meta: {
      workspaceId,
      agentId,
      ...(test && { mode: 'TEST' }),
      ...(rerunOf && { rerunOfId: rerunOf }),
    },
  })
  logger.info(
    'steel_agents.run_requested',
    logFields(
      { component: 'SteelAgentService', workspaceId },
      { agentId, runId: run.value.id, test, rerunOf: rerunOf ?? null },
    ),
  )
  return ok(toSteelAgentRunDTO(run.value))
}

export const SteelAgentService = {
  /** Spend of each agent in the current UTC month (chat and routines). */
  async monthlyCosts(
    actorId: string,
    workspaceId: string,
  ): Promise<Result<SteelAgentCostDTO[]>> {
    const membership = await assertMember(actorId, workspaceId, {
      resource: RESOURCE,
      action: 'VIEW',
    })
    if (!membership.ok) return membership
    const from = startOfUtcMonth(new Date())
    const costs = await AiUsageAnalyticsRepository.costByAgent(workspaceId, {
      from,
      to: addUtcMonths(from, 1),
    })
    if (!costs.ok) return costs
    return ok(costs.value)
  },

  async list(
    actorId: string,
    workspaceId: string,
    includeSystem = false,
  ): Promise<Result<SteelAgentDTO[]>> {
    const membership = await assertMember(actorId, workspaceId, {
      resource: RESOURCE,
      action: 'VIEW',
    })
    if (!membership.ok) return membership
    const policy = await SteelAgentPolicyRepository.find(workspaceId)
    if (!policy.ok) return policy
    // Management lists, pickers and delegation never show the "Steel AI"
    // system agent; only the "Conversar com" list asks for it (and it is
    // created on the first visit).
    if (includeSystem) {
      const system = await ensureSystemAgent(workspaceId)
      if (!system.ok) return system
    }
    const agents = await SteelAgentRepository.listByWorkspace(
      workspaceId,
      includeSystem,
    )
    if (!agents.ok) return agents
    const { kindOf } = await toolLookups(workspaceId)
    return ok(
      agents.value.map((agent) =>
        toSteelAgentDTO(
          agent,
          kindOf,
          canEditAgent(membership.value, policy.value, agent, actorId),
        ),
      ),
    )
  },

  async get(
    actorId: string,
    workspaceId: string,
    agentId: string,
  ): Promise<Result<SteelAgentDTO>> {
    const membership = await assertMember(actorId, workspaceId, {
      resource: RESOURCE,
      action: 'VIEW',
    })
    if (!membership.ok) return membership
    const policy = await SteelAgentPolicyRepository.find(workspaceId)
    if (!policy.ok) return policy
    const agent = await SteelAgentRepository.findById(agentId, workspaceId)
    if (!agent.ok) return agent
    const { kindOf } = await toolLookups(workspaceId)
    return ok(
      toSteelAgentDTO(
        agent.value,
        kindOf,
        canEditAgent(membership.value, policy.value, agent.value, actorId),
      ),
    )
  },

  /** Tools and events the editor may offer (enabled modules only). */
  async catalog(
    actorId: string,
    workspaceId: string,
  ): Promise<Result<SteelAgentCatalogDTO>> {
    const membership = await assertMember(actorId, workspaceId, {
      resource: RESOURCE,
      action: 'VIEW',
    })
    if (!membership.ok) return membership
    const [modules, settings, policy, lookups] = await Promise.all([
      enabledModules(workspaceId),
      WorkspaceAiSettingsRepository.findByWorkspace(workspaceId),
      SteelAgentPolicyRepository.find(workspaceId),
      toolLookups(workspaceId),
    ])
    if (!modules.ok) return modules
    if (!settings.ok) return settings
    if (!policy.ok) return policy

    const inScope = (module: ModuleKind | null) =>
      module === null || modules.value.includes(module)
    return ok({
      tools: STEEL_AI_TOOLS.filter((tool) => inScope(tool.module))
        .map((tool) => ({
          name: tool.name,
          label: tool.label,
          description: tool.description,
          module: tool.module,
          kind: tool.kind,
        }))
        .concat(
          lookups.mcp.map((tool) => ({
            name: tool.name,
            label: tool.label,
            description: tool.description,
            module: null,
            kind: tool.kind,
            external: true,
          })),
        ),
      events: STEEL_AGENT_EVENTS.filter((event) => inScope(event.module)).map(
        (event) => ({ ...event }),
      ),
      agentModeEnabled: settings.value?.agentModeEnabled ?? true,
      canManage: canManageSteelAgents(membership.value),
      canCreate: canCreateSteelAgents(membership.value, policy.value),
      autoRestricted: policy.value?.restrictAuto ?? false,
      autoAllowedTools: (policy.value?.restrictAuto
        ? [...STEEL_AI_TOOLS, ...lookups.mcp]
            .filter((tool) =>
              canRoleRunAuto(policy.value, membership.value.role, tool.name),
            )
            .map((tool) => tool.name)
        : null) as string[] | null,
    })
  },

  async create(
    actorId: string,
    workspaceId: string,
    dto: CreateSteelAgentDTO,
  ): Promise<Result<SteelAgentDTO>> {
    const membership = await assertMember(actorId, workspaceId)
    if (!membership.ok) return membership
    const policy = await SteelAgentPolicyRepository.find(workspaceId)
    if (!policy.ok) return policy
    if (!canCreateSteelAgents(membership.value, policy.value)) {
      return err(
        policy.value?.restrictCreators
          ? steelAgentCreateForbidden()
          : forbidden(),
      )
    }

    const quota = await assertAgentQuota(workspaceId)
    if (!quota.ok) return quota
    const model = await validateModelKey(workspaceId, dto.modelKey)
    if (!model.ok) return model
    const chatMode = await validateChatMode(workspaceId, dto.chatMode)
    if (!chatMode.ok) return chatMode
    const avatar = normalizeAvatar(dto.avatarConfig)
    if (!avatar.ok) return avatar

    const owner = await validateOwner(dto.ownerId, workspaceId)
    if (!owner.ok) return owner
    const tools = await validateTools(workspaceId, dto.tools)
    if (!tools.ok) return tools
    const auto = assertAutoAllowed(
      policy.value,
      membership.value.role,
      tools.value,
      new Set(),
    )
    if (!auto.ok) return auto
    const writeTool = await firstWriteTool(workspaceId, tools.value)
    const readOnly = dto.readOnly ?? writeTool === null
    if (readOnly && writeTool) return err(steelAgentReadOnly(writeTool))
    const delegates = await validateDelegates(
      workspaceId,
      null,
      dto.delegateAgentIds,
    )
    if (!delegates.ok) return delegates

    if (dto.evalSetId) {
      const set = await SteelAgentVersionService.checkEvalSet(
        workspaceId,
        dto.evalSetId,
        { requireCases: false },
      )
      if (!set.ok) return set
    }

    const trigger = normalizeSteelAgentTrigger(dto)
    const created = await SteelAgentRepository.create({
      workspaceId,
      createdById: actorId,
      name: dto.name,
      description: dto.description ?? null,
      instructions: dto.instructions,
      mode: dto.mode,
      modelKey: dto.modelKey ?? null,
      chatMode: dto.chatMode ?? null,
      reasoningEffort: dto.reasoningEffort ?? null,
      avatarConfig: avatar.value ?? null,
      triggerType: dto.triggerType,
      ...trigger,
      enabled: dto.enabled,
      ownerId: dto.ownerId,
      ownerAcceptedAt: dto.ownerId === actorId ? new Date() : null,
      readOnly,
      maxToolRounds: dto.maxToolRounds,
      monthlyRunCap: dto.monthlyRunCap ?? null,
      evalSetId: dto.evalSetId ?? null,
      evalMinPassRate: dto.evalMinPassRate,
      tools: tools.value,
      delegateIds: delegates.value,
    })
    if (!created.ok) return created

    // v1 = the agent as created; a failure here is retried on the first edit.
    const baseline = await SteelAgentVersionService.ensureBaseline(
      created.value,
      actorId,
    )
    if (!baseline.ok) {
      logger.warn(
        'steel_agents.baseline_version_failed',
        logFields(
          { component: 'SteelAgentService', workspaceId },
          { agentId: created.value.id, code: baseline.error.code },
        ),
      )
    }

    auditMutation({
      entity: 'steel_agent',
      action: 'create',
      actorId,
      targetId: created.value.id,
      meta: {
        workspaceId,
        ownerId: dto.ownerId,
        readOnly,
        triggerType: dto.triggerType,
        mode: dto.mode,
        tools: tools.value.map((t) => `${t.toolName}:${t.mode}`),
        ...(delegates.value.length > 0 && { delegates: delegates.value }),
      },
    })
    if (dto.ownerId !== actorId) {
      await notifyAgentOwnerConsent({
        workspaceId,
        agentId: created.value.id,
        agentName: created.value.name,
        ownerId: dto.ownerId,
        changed: false,
      })
    }
    const { kindOf } = await toolLookups(workspaceId)
    return ok(
      toSteelAgentDTO(
        created.value,
        kindOf,
        canEditAgent(membership.value, policy.value, created.value, actorId),
      ),
    )
  },

  async update(
    actorId: string,
    workspaceId: string,
    agentId: string,
    dto: UpdateSteelAgentDTO,
  ): Promise<Result<SteelAgentUpdateResultDTO>> {
    const membership = await assertMember(actorId, workspaceId)
    if (!membership.ok) return membership
    const policy = await SteelAgentPolicyRepository.find(workspaceId)
    if (!policy.ok) return policy

    const current = await SteelAgentRepository.findById(agentId, workspaceId)
    if (!current.ok) return current
    // The system agent has no creator: only managers customize it.
    const mayEdit = isSystemAgent(current.value)
      ? canManageSteelAgents(membership.value)
      : mayChangeAgent(
          membership.value,
          policy.value,
          'EDIT',
          actorId,
          current.value.createdById,
        )
    if (!mayEdit) return err(forbidden())
    if (isSystemAgent(current.value)) {
      const allowed = new Set<string>(SYSTEM_AGENT_EDITABLE_FIELDS)
      if (Object.keys(dto).some((key) => !allowed.has(key))) {
        return err(
          conflict('O agente Steel AI é do sistema: só avatar e modelo mudam.'),
        )
      }
    }

    if (dto.modelKey) {
      const model = await validateModelKey(workspaceId, dto.modelKey)
      if (!model.ok) return model
    }
    const chatMode = await validateChatMode(workspaceId, dto.chatMode)
    if (!chatMode.ok) return chatMode
    const avatar = normalizeAvatar(dto.avatarConfig)
    if (!avatar.ok) return avatar
    if (dto.ownerId && dto.ownerId !== current.value.ownerId) {
      const owner = await validateOwner(dto.ownerId, workspaceId)
      if (!owner.ok) return owner
    }
    let tools: SteelAgentToolInput[] | undefined
    if (dto.tools) {
      const validated = await validateTools(workspaceId, dto.tools)
      if (!validated.ok) return validated
      tools = validated.value
      const auto = assertAutoAllowed(
        policy.value,
        membership.value.role,
        tools,
        new Set(
          current.value.tools
            .filter((t) => t.mode === 'AUTO')
            .map((t) => t.toolName),
        ),
      )
      if (!auto.ok) return auto
    }
    const readOnly = dto.readOnly ?? current.value.readOnly
    if (readOnly && (tools || dto.readOnly)) {
      const writeTool = await firstWriteTool(
        workspaceId,
        tools ?? current.value.tools,
      )
      if (writeTool) return err(steelAgentReadOnly(writeTool))
    }
    let delegateIds: string[] | undefined
    if (dto.delegateAgentIds) {
      const validated = await validateDelegates(
        workspaceId,
        agentId,
        dto.delegateAgentIds,
      )
      if (!validated.ok) return validated
      delegateIds = validated.value
    }

    const merged = {
      triggerType: dto.triggerType ?? current.value.triggerType,
      cron: dto.cron !== undefined ? dto.cron : current.value.cron,
      timezone: dto.timezone ?? current.value.timezone,
      eventKey:
        dto.eventKey !== undefined ? dto.eventKey : current.value.eventKey,
    }
    const problem = steelAgentTriggerProblem(merged)
    if (problem) return err(steelAgentInvalidTrigger(problem))
    if (
      (dto.mode ?? current.value.mode) === 'CHAT' &&
      merged.triggerType !== 'MANUAL'
    ) {
      return err(steelAgentChatOnlyTrigger())
    }

    const evalSetId =
      dto.evalSetId !== undefined ? dto.evalSetId : current.value.evalSetId
    if (dto.evalSetId) {
      const set = await SteelAgentVersionService.checkEvalSet(
        workspaceId,
        dto.evalSetId,
        { requireCases: false },
      )
      if (!set.ok) return set
    }

    const simGateEnabled =
      dto.simGateEnabled !== undefined
        ? dto.simGateEnabled
        : current.value.simGateEnabled
    if (dto.simGateEnabled) {
      const gate = await SteelAgentVersionService.checkSimulationGate(agentId)
      if (!gate.ok) return gate
    }

    // Instructions, tools and the round cap are versioned: they reach the
    // agent through `SteelAgentVersionService` (gate eval, optional A/B).
    const {
      tools: _tools,
      delegateAgentIds: _delegates,
      changeNote,
      rolloutPercent,
      instructions,
      maxToolRounds,
      avatarConfig,
      ...fields
    } = dto
    const currentContent = {
      instructions: current.value.instructions,
      maxToolRounds: current.value.maxToolRounds,
      tools: current.value.tools.map((t) => ({
        toolName: t.toolName,
        mode: t.mode,
      })),
    }
    const nextContent = {
      instructions: instructions ?? currentContent.instructions,
      maxToolRounds: maxToolRounds ?? currentContent.maxToolRounds,
      tools: tools ?? currentContent.tools,
    }
    let version: SteelAgentVersion | null = null
    if (versionContentChanged(currentContent, nextContent)) {
      const submitted = await SteelAgentVersionService.submit({
        actorId,
        agent: current.value,
        content: nextContent,
        changeNote: changeNote ?? null,
        rolloutPercent: rolloutPercent ?? null,
        evalSetId,
        simGateEnabled,
      })
      if (!submitted.ok) return submitted
      version = submitted.value
    }

    // New versioned content asks for consent when it goes live; the rest of
    // what decides the reach of the agent asks here (ADR 0094).
    const ownerChanged =
      dto.ownerId !== undefined && dto.ownerId !== current.value.ownerId
    const reachChanged =
      (Object.keys(merged) as (keyof typeof merged)[]).some(
        (key) => merged[key] !== current.value[key],
      ) ||
      (current.value.readOnly && !readOnly) ||
      delegateIds?.some(
        (id) => !current.value.delegates.some((d) => d.targetAgentId === id),
      ) === true
    const trusted =
      membership.value.isPrivileged || current.value.ownerId === actorId
    const consentLost = ownerChanged
      ? dto.ownerId !== actorId
      : reachChanged && !trusted

    const updated = await SteelAgentRepository.update(
      agentId,
      {
        ...fields,
        ...(consentLost && { ownerAcceptedAt: null }),
        ...(ownerChanged && !consentLost && { ownerAcceptedAt: new Date() }),
        ...(avatar.value !== undefined && { avatarConfig: avatar.value }),
        ...(version === null && {
          ...(instructions !== undefined && { instructions }),
          ...(maxToolRounds !== undefined && { maxToolRounds }),
        }),
        ...normalizeSteelAgentTrigger(merged),
      },
      undefined,
      delegateIds,
    )
    if (!updated.ok) return updated
    if (consentLost && (ownerChanged || current.value.ownerAcceptedAt)) {
      await notifyAgentOwnerConsent({
        workspaceId,
        agentId,
        agentName: updated.value.name,
        ownerId: updated.value.ownerId,
        changed: !ownerChanged,
      })
    }

    auditMutation({
      entity: 'steel_agent',
      action: 'update',
      actorId,
      targetId: agentId,
      meta: {
        workspaceId,
        fields: Object.keys(dto),
        ...(tools && { tools: tools.map((t) => `${t.toolName}:${t.mode}`) }),
        ...(version && {
          versionId: version.id,
          versionNumber: version.number,
        }),
        ...(delegateIds && { delegates: delegateIds }),
      },
    })
    const { kindOf } = await toolLookups(workspaceId)
    return ok({
      ...toSteelAgentDTO(updated.value, kindOf, true),
      version: version ? toSteelAgentVersionRefDTO(version) : null,
    })
  },

  /**
   * The owner accepts lending their permissions to the agent as it was at
   * `seenAt`: if it changed since, they have to look at it again.
   */
  async acceptOwnership(
    actorId: string,
    workspaceId: string,
    agentId: string,
    seenAt: Date,
  ): Promise<Result<SteelAgentDTO>> {
    const membership = await assertMember(actorId, workspaceId)
    if (!membership.ok) return membership
    const policy = await SteelAgentPolicyRepository.find(workspaceId)
    if (!policy.ok) return policy
    const current = await SteelAgentRepository.findById(agentId, workspaceId)
    if (!current.ok) return current
    if (current.value.ownerId !== actorId) return err(forbidden())

    if (!current.value.ownerAcceptedAt) {
      const accepted = await SteelAgentRepository.acceptOwnership(
        agentId,
        actorId,
        seenAt,
      )
      if (!accepted.ok) return accepted
      if (!accepted.value) {
        return err(
          conflict(
            'O agente mudou enquanto você lia. Confira de novo antes de aceitar.',
          ),
        )
      }
      auditMutation({
        entity: 'steel_agent',
        action: 'accept',
        actorId,
        targetId: agentId,
        meta: { workspaceId },
      })
    }
    const agent = await SteelAgentRepository.findById(agentId, workspaceId)
    if (!agent.ok) return agent
    const { kindOf } = await toolLookups(workspaceId)
    return ok(
      toSteelAgentDTO(
        agent.value,
        kindOf,
        canEditAgent(membership.value, policy.value, agent.value, actorId),
      ),
    )
  },

  async delete(
    actorId: string,
    workspaceId: string,
    agentId: string,
  ): Promise<Result<SteelAgentDTO>> {
    const membership = await assertMember(actorId, workspaceId)
    if (!membership.ok) return membership
    const policy = await SteelAgentPolicyRepository.find(workspaceId)
    if (!policy.ok) return policy
    const current = await SteelAgentRepository.findById(agentId, workspaceId)
    if (!current.ok) return current
    if (
      !mayChangeAgent(
        membership.value,
        policy.value,
        'DELETE',
        actorId,
        current.value.createdById,
      )
    ) {
      return err(forbidden())
    }
    if (isSystemAgent(current.value)) {
      return err(
        conflict('O agente Steel AI é do sistema e não pode ser excluído.'),
      )
    }
    const deleted = await SteelAgentRepository.delete(agentId)
    if (!deleted.ok) return deleted
    auditMutation({
      entity: 'steel_agent',
      action: 'delete',
      actorId,
      targetId: agentId,
      meta: { workspaceId, name: current.value.name },
    })
    const { kindOf } = await toolLookups(workspaceId)
    return ok(
      toSteelAgentDTO(
        current.value,
        kindOf,
        canEditAgent(membership.value, policy.value, current.value, actorId),
      ),
    )
  },

  /** "Executar agora": the owner or a manager; paused agents refuse. */
  async runNow(
    actorId: string,
    workspaceId: string,
    agentId: string,
  ): Promise<Result<SteelAgentRunDTO>> {
    return startRun(actorId, workspaceId, agentId, false)
  },

  /**
   * "Testar agente": same gate as "Executar agora", but the run is a test —
   * reads run for real, every write is simulated (no approvals, nothing
   * sent), and it never touches the schedule (`lastRunAt`/`nextRunAt`) nor
   * the monthly cap. A paused agent may be tested (that is the point of
   * trying it before switching it on).
   */
  async testRun(
    actorId: string,
    workspaceId: string,
    agentId: string,
  ): Promise<Result<SteelAgentRunDTO>> {
    return startRun(actorId, workspaceId, agentId, true)
  },

  /**
   * "Reexecutar como teste" (A4): replays the trigger and input of a past
   * run as a test run — reads real, writes simulated — so the admin can see
   * whether an edited prompt or tool list would now decide differently.
   */
  async rerunAsTest(
    actorId: string,
    workspaceId: string,
    agentId: string,
    runId: string,
  ): Promise<Result<SteelAgentRunDTO>> {
    return startRun(actorId, workspaceId, agentId, true, runId)
  },

  async listRuns(
    actorId: string,
    workspaceId: string,
    agentId: string,
    query: ListSteelAgentRunsQueryDTO,
  ): Promise<Result<SteelAgentRunDTO[]>> {
    const membership = await assertMember(actorId, workspaceId, {
      resource: RESOURCE,
      action: 'VIEW',
    })
    if (!membership.ok) return membership
    const agent = await SteelAgentRepository.findById(agentId, workspaceId)
    if (!agent.ok) return agent
    const runs = await SteelAgentRunRepository.listByAgent(agentId, query)
    if (!runs.ok) return runs
    return ok(runs.value.map(toSteelAgentRunDTO))
  },

  async getRun(
    actorId: string,
    workspaceId: string,
    agentId: string,
    runId: string,
  ): Promise<Result<SteelAgentRunDetailDTO>> {
    const membership = await assertMember(actorId, workspaceId, {
      resource: RESOURCE,
      action: 'VIEW',
    })
    if (!membership.ok) return membership
    const run = await SteelAgentRunRepository.findDetail(runId, workspaceId)
    if (!run.ok) return run
    if (run.value.agentId !== agentId) return err(steelAgentRunNotFound())
    const { labelOf } = await toolLookups(workspaceId)
    return ok(
      toSteelAgentRunDetailDTO(run.value, {
        canApprove:
          run.value.agent.ownerId === actorId ||
          canManageSteelAgents(membership.value),
        labelOf,
      }),
    )
  },
}
