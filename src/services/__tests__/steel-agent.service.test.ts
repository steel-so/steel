import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeMembership } from '@/src/__tests__/factories/membership.factory'
import { createFakeSteelAgentVersion } from '@/src/__tests__/factories/nov-a2-agent-versions.factory'
import {
  createFakeSteelAgentPolicy,
  createFakeSteelMcpServer,
} from '@/src/__tests__/factories/nov-ai-governance.factory'
import {
  createFakeSteelAgentRun,
  createFakeSteelAgentRunDetail,
  createFakeSteelAgentRunStep,
  createFakeSteelAgentTool,
  createFakeSteelAgentWithRelations,
} from '@/src/__tests__/factories/steel-agent.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError, forbidden, notFound } from '@/src/errors'
import { appError } from '@/src/errors/app-error'
import type { AnySteelAiTool } from '@/src/lib/ai/tools/types'
import { SYSTEM_PROFILE_PERMISSIONS } from '@/src/lib/permissions'
import { err, ok } from '@/src/lib/result'
import {
  CreateSteelAgentSchema,
  type UpdateSteelAgentDTO,
} from '@/src/schemas/steel-agent.schema'

const registry = vi.hoisted(() => ({ tools: [] as unknown[] }))

vi.mock('@/src/lib/ai/tools/index', () => ({
  get STEEL_AI_TOOLS() {
    return registry.tools
  },
}))
vi.mock('@/src/lib/ai/tools', () => ({
  get STEEL_AI_TOOLS() {
    return registry.tools
  },
}))
vi.mock('@/src/lib/ai/tools/registry', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/src/lib/ai/tools/registry')>()
  type Tools = Parameters<typeof actual.findTool>[1]
  return {
    ...actual,
    findTool: vi.fn((name: string) =>
      actual.findTool(name, registry.tools as Tools),
    ),
  }
})
vi.mock('@/src/services/authz', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/src/services/authz')>()),
  assertMember: vi.fn(),
}))
vi.mock('@/src/config/plans', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/src/config/plans')>()),
  CUSTOM_AGENT_LIMITS: {} as Record<string, number | null>,
}))
vi.mock('@/src/repositories/workspace.repository')
vi.mock('@/src/repositories/steel-agent.repository')
vi.mock('@/src/repositories/membership.repository')
vi.mock('@/src/repositories/ai-settings.repository')
vi.mock('@/src/services/steel-agent-version.service')
vi.mock('@/src/lib/steel-agents/enqueue')
vi.mock('@/src/services/steel-agent-notifications', () => ({
  notifyAgentOwnerConsent: vi.fn(async () => 1),
}))

vi.mock('@/src/repositories/steel-agent-governance.repository')
vi.mock('@/src/repositories/steel-mcp-server.repository')

import { CUSTOM_AGENT_LIMITS } from '@/src/config/plans'
import { enqueueSteelAgentRun } from '@/src/lib/steel-agents/enqueue'
import { WorkspaceAiSettingsRepository } from '@/src/repositories/ai-settings.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import {
  SteelAgentDelegateRepository,
  SteelAgentRepository,
  SteelAgentRunRepository,
} from '@/src/repositories/steel-agent.repository'
import { SteelAgentPolicyRepository } from '@/src/repositories/steel-agent-governance.repository'
import { SteelMcpServerRepository } from '@/src/repositories/steel-mcp-server.repository'
import { WorkspaceRepository } from '@/src/repositories/workspace.repository'
import { WorkspaceModuleAccessRepository } from '@/src/repositories/workspace-module-access.repository'
import { assertMember } from '@/src/services/authz'
import { notifyAgentOwnerConsent } from '@/src/services/steel-agent-notifications'
import { SteelAgentVersionService } from '@/src/services/steel-agent-version.service'
import { SteelAgentService } from '../steel-agent.service'

const member = vi.mocked(assertMember)
const agents = vi.mocked(SteelAgentRepository)
const delegates = vi.mocked(SteelAgentDelegateRepository)
const policies = vi.mocked(SteelAgentPolicyRepository)
const runs = vi.mocked(SteelAgentRunRepository)
const memberships = vi.mocked(MembershipRepository)
const settings = vi.mocked(WorkspaceAiSettingsRepository)
const modules = vi.mocked(WorkspaceModuleAccessRepository)
const enqueue = vi.mocked(enqueueSteelAgentRun)
const workspaces = vi.mocked(WorkspaceRepository)
const versions = vi.mocked(SteelAgentVersionService)
const notifyConsent = vi.mocked(notifyAgentOwnerConsent)

const tool = (
  name: string,
  kind: AnySteelAiTool['kind'],
  module: AnySteelAiTool['module'],
): AnySteelAiTool => ({
  name,
  label: `Label ${name}`,
  module,
  kind,
  description: `Desc ${name}`,
  parameters: { type: 'object', properties: {} },
  parse: (args) => ok(args),
  ...(kind !== 'READ' && { preview: vi.fn() }),
  execute: vi.fn(),
})

const ADMIN = { role: 'ADMIN' as const, isPrivileged: true, permissions: null }
const MEMBER = {
  role: 'MEMBER' as const,
  isPrivileged: false,
  permissions: SYSTEM_PROFILE_PERMISSIONS.MEMBER,
}
const VIEWER = {
  role: 'VIEWER' as const,
  isPrivileged: false,
  permissions: SYSTEM_PROFILE_PERMISSIONS.VIEWER,
}

const SYSTEM_AGENT = createFakeSteelAgentWithRelations({
  id: 'sys1',
  workspaceId: 'ws1',
  systemKey: 'steel-ai',
  mode: 'CHAT',
})

const AGENT = createFakeSteelAgentWithRelations({
  id: 'agent1',
  workspaceId: 'ws1',
  ownerId: 'owner1',
  tools: [
    createFakeSteelAgentTool({ toolName: 'crm_delete_task', mode: 'AUTO' }),
    createFakeSteelAgentTool({ toolName: 'gone_tool', mode: 'AUTO' }),
  ],
})

const baseCreate = () =>
  CreateSteelAgentSchema.parse({
    name: 'Triagem',
    instructions: 'Faça a triagem',
    triggerType: 'SCHEDULE',
    cron: '0 8 * * 1-5',
    ownerId: 'owner1',
    tools: [
      { toolName: 'sd_list_tickets', mode: 'AUTO' },
      { toolName: 'crm_delete_task', mode: 'AUTO' },
      { toolName: 'ws_overview' },
    ],
  })

beforeEach(() => {
  vi.mocked(SteelAgentPolicyRepository).find.mockResolvedValue(ok(null))
  vi.mocked(SteelMcpServerRepository).listByWorkspace.mockResolvedValue(ok([]))
  delegates.existingInWorkspace.mockResolvedValue(ok([]))
  delegates.edges.mockResolvedValue(ok([]))
  registry.tools = [
    tool('sd_list_tickets', 'READ', 'SERVICE_DESK'),
    tool('crm_delete_task', 'DELETE', 'CRM'),
    tool('zap_send', 'ACTION', 'COMMUNICATION'),
    tool('ws_overview', 'READ', null),
  ]
  member.mockResolvedValue(ok(ADMIN))
  modules.listByWorkspace.mockResolvedValue(
    ok([
      { module: 'SERVICE_DESK', enabled: true },
      { module: 'CRM', enabled: true },
      { module: 'COMMUNICATION', enabled: false },
    ] as never),
  )
  memberships.findByUserAndWorkspace.mockResolvedValue(
    ok(createFakeMembership() as never),
  )
  agents.listByWorkspace.mockResolvedValue(ok([AGENT]))
  agents.findSystem.mockResolvedValue(ok(SYSTEM_AGENT))
  agents.findById.mockResolvedValue(ok(AGENT))
  workspaces.findById.mockResolvedValue(ok({ activePlan: 'FREE' } as never))
  agents.countByWorkspace.mockResolvedValue(ok(0))
  delete CUSTOM_AGENT_LIMITS.FREE
  agents.create.mockImplementation(async (data) =>
    ok(
      createFakeSteelAgentWithRelations({
        ...data,
        avatarConfig: data.avatarConfig as never,
        tools: data.tools.map((t) => createFakeSteelAgentTool(t)),
      }),
    ),
  )
  agents.update.mockImplementation(async (_id, data) =>
    ok({ ...AGENT, ...data } as never),
  )
  agents.delete.mockResolvedValue(ok(true))
  settings.findByWorkspace.mockResolvedValue(ok(null))
  runs.create.mockImplementation(async (data) =>
    ok(
      createFakeSteelAgentRun({
        id: 'run1',
        ...data,
        triggerPayload: (data.triggerPayload ?? null) as never,
      }),
    ),
  )
  runs.update.mockResolvedValue(ok(createFakeSteelAgentRun()))
  enqueue.mockResolvedValue(ok(true))
  versions.ensureBaseline.mockResolvedValue(ok(true))
  versions.checkEvalSet.mockResolvedValue(ok({ caseCount: 3 }))
  versions.submit.mockImplementation(async (input) =>
    ok(
      createFakeSteelAgentVersion({
        agentId: input.agent.id,
        number: 2,
        status: input.evalSetId ? 'PENDING_EVAL' : 'PUBLISHED',
      }),
    ),
  )
})

describe('SteelAgentService — read', () => {
  it('should list agents with effective tool modes (DELETE locked to approval)', async () => {
    const list = expectOk(await SteelAgentService.list('u1', 'ws1'))
    expect(member).toHaveBeenCalledWith('u1', 'ws1', {
      resource: 'steel-agents',
      action: 'VIEW',
    })
    expect(list[0].tools).toEqual([
      { toolName: 'crm_delete_task', mode: 'APPROVAL' },
      { toolName: 'gone_tool', mode: 'AUTO' },
    ])
  })

  it('should create the system agent on list when it does not exist yet', async () => {
    agents.findSystem
      .mockResolvedValueOnce(ok(null))
      .mockResolvedValueOnce(ok(SYSTEM_AGENT))
    agents.createSystem.mockResolvedValue(ok({ created: true }))
    expectOk(await SteelAgentService.list('u1', 'ws1', true))
    expect(agents.listByWorkspace).toHaveBeenCalledWith('ws1', true)
    expect(agents.createSystem).toHaveBeenCalledWith(
      expect.objectContaining({ workspaceId: 'ws1', systemKey: 'steel-ai' }),
    )
  })

  it('should keep the system agent out of the management list', async () => {
    expectOk(await SteelAgentService.list('u1', 'ws1'))
    expect(agents.listByWorkspace).toHaveBeenCalledWith('ws1', false)
    expect(agents.findSystem).not.toHaveBeenCalled()
    expect(agents.createSystem).not.toHaveBeenCalled()
  })

  it('should get one agent and propagate errors', async () => {
    expect(
      expectOk(await SteelAgentService.get('u1', 'ws1', 'agent1')).id,
    ).toBe('agent1')
    agents.findById.mockResolvedValue(err(databaseError('x')))
    expectErr(await SteelAgentService.get('u1', 'ws1', 'a'), 'DATABASE_ERROR')
    agents.listByWorkspace.mockResolvedValue(err(databaseError('x')))
    expectErr(await SteelAgentService.list('u1', 'ws1'), 'DATABASE_ERROR')
  })

  it('should flag canEdit with the same rule as update', async () => {
    const mine = { ...AGENT, createdById: 'm1' }
    agents.findById.mockResolvedValue(ok(mine))
    agents.listByWorkspace.mockResolvedValue(ok([mine]))

    // Creator, but the policy does not restrict creators: cannot edit.
    member.mockResolvedValue(ok(MEMBER))
    expect(
      expectOk(await SteelAgentService.get('m1', 'ws1', 'agent1')).canEdit,
    ).toBe(false)
    expect(expectOk(await SteelAgentService.list('m1', 'ws1'))[0].canEdit).toBe(
      false,
    )

    // Creators policy open to the role: the creator can edit.
    policies.find.mockResolvedValue(
      ok(
        createFakeSteelAgentPolicy({
          restrictCreators: true,
          creatorRoles: ['MEMBER'],
        }),
      ),
    )
    expect(
      expectOk(await SteelAgentService.get('m1', 'ws1', 'agent1')).canEdit,
    ).toBe(true)

    // Whoever has EDIT on the module can always edit.
    policies.find.mockResolvedValue(ok(null))
    member.mockResolvedValue(ok(ADMIN))
    expect(
      expectOk(await SteelAgentService.get('u1', 'ws1', 'agent1')).canEdit,
    ).toBe(true)
  })

  it('should deny non-members on every read', async () => {
    member.mockResolvedValue(err(forbidden()))
    expectErr(await SteelAgentService.list('x', 'ws1'), 'FORBIDDEN')
    expectErr(await SteelAgentService.get('x', 'ws1', 'a'), 'FORBIDDEN')
    expectErr(await SteelAgentService.catalog('x', 'ws1'), 'FORBIDDEN')
    expectErr(
      await SteelAgentService.listRuns('x', 'ws1', 'a', { limit: 20 }),
      'FORBIDDEN',
    )
    expectErr(await SteelAgentService.getRun('x', 'ws1', 'a', 'r'), 'FORBIDDEN')
  })

  it('should build the catalog for enabled modules only', async () => {
    const catalog = expectOk(await SteelAgentService.catalog('u1', 'ws1'))
    expect(catalog.tools.map((t) => t.name)).toEqual([
      'sd_list_tickets',
      'crm_delete_task',
      'ws_overview',
    ])
    expect(catalog.events.map((e) => e.key)).toEqual([
      'sd.ticket.created',
      'crm.lead.created',
      'sd.insight.detected',
      'crm.insight.detected',
      'crm.opportunity.stage_changed',
      'crm.proposal.viewed',
      'sd.sla.at_risk',
      'sd.ticket.reopened',
      'crm.document.accepted',
      'crm.document.declined',
    ])
    expect(catalog.agentModeEnabled).toBe(true)
    expect(catalog.canManage).toBe(true)

    member.mockResolvedValue(ok(MEMBER))
    settings.findByWorkspace.mockResolvedValue(
      ok({ agentModeEnabled: false } as never),
    )
    const asMember = expectOk(await SteelAgentService.catalog('u1', 'ws1'))
    expect(asMember.canManage).toBe(false)
    expect(asMember.agentModeEnabled).toBe(false)

    member.mockResolvedValue(ok({ ...MEMBER, permissions: null }))
    expect(
      expectOk(await SteelAgentService.catalog('u1', 'ws1')).canManage,
    ).toBe(false)
  })

  it('should propagate catalog lookups errors', async () => {
    modules.listByWorkspace.mockResolvedValue(err(databaseError('x')))
    expectErr(await SteelAgentService.catalog('u1', 'ws1'), 'DATABASE_ERROR')
    modules.listByWorkspace.mockResolvedValue(ok([]))
    settings.findByWorkspace.mockResolvedValue(err(databaseError('x')))
    expectErr(await SteelAgentService.catalog('u1', 'ws1'), 'DATABASE_ERROR')
  })
})

describe('SteelAgentService.create', () => {
  it('should create with normalized trigger and forced approval for DELETE', async () => {
    const dto = expectOk(
      await SteelAgentService.create('admin1', 'ws1', baseCreate()),
    )
    expect(member).toHaveBeenCalledWith('admin1', 'ws1')
    const data = agents.create.mock.calls[0][0]
    expect(data).toEqual(
      expect.objectContaining({
        workspaceId: 'ws1',
        createdById: 'admin1',
        cron: '0 8 * * 1-5',
        eventKey: null,
        nextRunAt: expect.any(Date),
        tools: [
          { toolName: 'sd_list_tickets', mode: 'AUTO' },
          { toolName: 'crm_delete_task', mode: 'APPROVAL' },
          { toolName: 'ws_overview', mode: 'APPROVAL' },
        ],
      }),
    )
    expect(dto.name).toBe('Triagem')
    expect(versions.ensureBaseline).toHaveBeenCalledTimes(1)
  })

  it('should persist the default chat mode and effort', async () => {
    settings.findByWorkspace.mockResolvedValue(
      ok({ agentModeEnabled: true, autopilotEnabled: false } as never),
    )
    expectOk(
      await SteelAgentService.create('admin1', 'ws1', {
        ...baseCreate(),
        chatMode: 'AGENT',
        reasoningEffort: 'low',
      }),
    )
    expect(agents.create.mock.calls[0][0]).toEqual(
      expect.objectContaining({ chatMode: 'AGENT', reasoningEffort: 'low' }),
    )
  })

  it('should reject a chat mode the workspace switched off', async () => {
    settings.findByWorkspace.mockResolvedValue(
      ok({ agentModeEnabled: true, autopilotEnabled: false } as never),
    )
    expectErr(
      await SteelAgentService.create('admin1', 'ws1', {
        ...baseCreate(),
        chatMode: 'AUTOPILOT',
      }),
      'AI_AUTOPILOT_DISABLED',
    )
    expect(agents.create).not.toHaveBeenCalled()
  })

  it('should validate the gate set and still create when the baseline fails', async () => {
    expectOk(
      await SteelAgentService.create('admin1', 'ws1', {
        ...baseCreate(),
        evalSetId: 'set1',
        evalMinPassRate: 0.9,
      }),
    )
    expect(versions.checkEvalSet).toHaveBeenCalledWith('ws1', 'set1', {
      requireCases: false,
    })
    expect(agents.create.mock.calls[0][0]).toEqual(
      expect.objectContaining({ evalSetId: 'set1', evalMinPassRate: 0.9 }),
    )

    versions.ensureBaseline.mockResolvedValue(err(databaseError('x')))
    expectOk(await SteelAgentService.create('admin1', 'ws1', baseCreate()))

    versions.checkEvalSet.mockResolvedValue(
      err(appError('STEEL_AGENT_EVAL_SET_INVALID', 'x')),
    )
    expectErr(
      await SteelAgentService.create('admin1', 'ws1', {
        ...baseCreate(),
        evalSetId: 'set1',
      }),
      'STEEL_AGENT_EVAL_SET_INVALID',
    )
  })

  it('should not limit the number of agents while the plan has no limit set', async () => {
    agents.countByWorkspace.mockResolvedValue(ok(500))
    expectOk(await SteelAgentService.create('admin1', 'ws1', baseCreate()))
    expect(agents.countByWorkspace).not.toHaveBeenCalled()
  })

  it('should block creation once the plan limit is reached', async () => {
    CUSTOM_AGENT_LIMITS.FREE = 2
    agents.countByWorkspace.mockResolvedValue(ok(2))
    const result = expectErr(
      await SteelAgentService.create('admin1', 'ws1', baseCreate()),
      'STEEL_AGENT_LIMIT_REACHED',
    )
    expect(result.message).toContain('2 agentes')
    expect(agents.create).not.toHaveBeenCalled()

    agents.countByWorkspace.mockResolvedValue(ok(1))
    expectOk(await SteelAgentService.create('admin1', 'ws1', baseCreate()))
  })

  it('should store the mode, model and avatar of a chat agent', async () => {
    settings.findByWorkspace.mockResolvedValue(ok(null))
    const dto = CreateSteelAgentSchema.parse({
      name: 'Atendente',
      instructions: 'Responda dúvidas.',
      triggerType: 'MANUAL',
      ownerId: 'owner1',
      mode: 'CHAT',
      avatarConfig: { color: 'blue' },
    })
    expectOk(await SteelAgentService.create('admin1', 'ws1', dto))
    expect(agents.create.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        mode: 'CHAT',
        modelKey: null,
        chatMode: null,
        reasoningEffort: null,
        avatarConfig: { color: '#3b82f6' },
        triggerType: 'MANUAL',
      }),
    )
  })

  it('should reject an avatar the avatar lib does not accept', async () => {
    settings.findByWorkspace.mockResolvedValue(ok(null))
    const dto = CreateSteelAgentSchema.parse({
      name: 'Atendente',
      instructions: 'Responda dúvidas.',
      triggerType: 'MANUAL',
      ownerId: 'owner1',
      mode: 'CHAT',
      avatarConfig: { definition: { version: 1, id: 'x' } },
    })
    expectErr(
      await SteelAgentService.create('admin1', 'ws1', dto),
      'STEEL_AGENT_INVALID_AVATAR',
    )
    expect(agents.create).not.toHaveBeenCalled()
  })

  it('should not let a VIEWER create under the default policy', async () => {
    member.mockResolvedValue(ok(VIEWER))
    expectErr(
      await SteelAgentService.create('v1', 'ws1', baseCreate()),
      'FORBIDDEN',
    )
    expect(agents.create).not.toHaveBeenCalled()
  })

  it('should forbid members and viewers', async () => {
    member.mockResolvedValue(err(forbidden()))
    expectErr(
      await SteelAgentService.create('m1', 'ws1', baseCreate()),
      'FORBIDDEN',
    )
  })

  it('should reject an owner outside the workspace', async () => {
    memberships.findByUserAndWorkspace.mockResolvedValue(ok(null))
    expectErr(
      await SteelAgentService.create('admin1', 'ws1', baseCreate()),
      'STEEL_AGENT_INVALID_OWNER',
    )
    memberships.findByUserAndWorkspace.mockResolvedValue(
      err(databaseError('x')),
    )
    expectErr(
      await SteelAgentService.create('admin1', 'ws1', baseCreate()),
      'DATABASE_ERROR',
    )
  })

  it('should reject unknown tools and tools of disabled modules', async () => {
    const unknown = {
      ...baseCreate(),
      tools: [{ toolName: 'nope', mode: 'AUTO' as const }],
    }
    expectErr(
      await SteelAgentService.create('admin1', 'ws1', unknown),
      'STEEL_AGENT_INVALID_TOOL',
    )
    const disabled = {
      ...baseCreate(),
      tools: [{ toolName: 'zap_send', mode: 'AUTO' as const }],
    }
    expectErr(
      await SteelAgentService.create('admin1', 'ws1', disabled),
      'STEEL_AGENT_INVALID_TOOL',
    )
    modules.listByWorkspace.mockResolvedValue(err(databaseError('x')))
    expectErr(
      await SteelAgentService.create('admin1', 'ws1', baseCreate()),
      'DATABASE_ERROR',
    )
  })

  it('should create an agent without tools and propagate a create error', async () => {
    const dto = { ...baseCreate(), tools: [], description: undefined }
    expectOk(await SteelAgentService.create('admin1', 'ws1', dto))
    expect(modules.listByWorkspace).not.toHaveBeenCalled()
    agents.create.mockResolvedValue(err(databaseError('x')))
    expectErr(
      await SteelAgentService.create('admin1', 'ws1', dto),
      'DATABASE_ERROR',
    )
  })
})

describe('SteelAgentService.update', () => {
  const update = (dto: UpdateSteelAgentDTO) =>
    SteelAgentService.update('admin1', 'ws1', 'agent1', dto)

  it('should only let avatar and model change on the system agent', async () => {
    agents.findById.mockResolvedValue(ok(SYSTEM_AGENT))
    expectErr(
      await SteelAgentService.update('admin1', 'ws1', 'sys1', { name: 'x' }),
      'CONFLICT',
    )
    expectErr(
      await SteelAgentService.update('admin1', 'ws1', 'sys1', {
        instructions: 'x',
      }),
      'CONFLICT',
    )
    expect(agents.update).not.toHaveBeenCalled()
    expectOk(
      await SteelAgentService.update('admin1', 'ws1', 'sys1', {
        avatarConfig: null,
      }),
    )
  })

  it('should require agent management to edit the system agent', async () => {
    agents.findById.mockResolvedValue(ok(SYSTEM_AGENT))
    member.mockResolvedValue(ok(VIEWER))
    expectErr(
      await SteelAgentService.update('u1', 'ws1', 'sys1', {
        avatarConfig: null,
      }),
      'FORBIDDEN',
    )
    member.mockResolvedValue(ok({ ...MEMBER, permissions: null }))
    expectErr(
      await SteelAgentService.update('u1', 'ws1', 'sys1', {
        avatarConfig: null,
      }),
      'FORBIDDEN',
    )
    expect(agents.update).not.toHaveBeenCalled()
  })

  it('should reject a default chat mode the workspace switched off', async () => {
    settings.findByWorkspace.mockResolvedValue(
      ok({ agentModeEnabled: false, autopilotEnabled: false } as never),
    )
    expectErr(await update({ chatMode: 'AGENT' }), 'AI_AGENT_MODE_DISABLED')
    expect(agents.update).not.toHaveBeenCalled()
  })

  it('should refuse a chat-only agent with a schedule trigger', async () => {
    expectErr(
      await update({
        mode: 'CHAT',
        triggerType: 'SCHEDULE',
        cron: '0 8 * * 1-5',
      }),
      'STEEL_AGENT_INVALID_TRIGGER',
    )
    expect(agents.update).not.toHaveBeenCalled()
  })

  it('should merge the trigger and send the new tools through a version', async () => {
    const result = expectOk(
      await update({
        triggerType: 'EVENT',
        eventKey: 'sd.ticket.created',
        tools: [{ toolName: 'sd_list_tickets', mode: 'AUTO' }],
        changeNote: 'Só leitura',
        rolloutPercent: 25,
      }),
    )
    expect(versions.submit).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'admin1',
        changeNote: 'Só leitura',
        rolloutPercent: 25,
        content: expect.objectContaining({
          tools: [{ toolName: 'sd_list_tickets', mode: 'AUTO' }],
        }),
      }),
    )
    expect(agents.update).toHaveBeenCalledWith(
      'agent1',
      expect.objectContaining({
        triggerType: 'EVENT',
        eventKey: 'sd.ticket.created',
        cron: null,
        nextRunAt: null,
      }),
      undefined,
      undefined,
    )
    expect(result.version).toEqual(
      expect.objectContaining({ number: 2, status: 'PUBLISHED' }),
    )
  })

  it('should keep the agent fields out of a gated edit and write them when no version is made', async () => {
    agents.findById.mockResolvedValue(ok({ ...AGENT, evalSetId: 'set1' }))
    const gated = expectOk(await update({ instructions: 'Novo texto' }))
    expect(versions.submit).toHaveBeenCalledWith(
      expect.objectContaining({
        evalSetId: 'set1',
        content: expect.objectContaining({ instructions: 'Novo texto' }),
      }),
    )
    expect(gated.version?.status).toBe('PENDING_EVAL')
    expect(agents.update.mock.calls[0][1]).not.toHaveProperty('instructions')

    vi.clearAllMocks()
    agents.findById.mockResolvedValue(ok(AGENT))
    agents.update.mockImplementation(async (_id, data) =>
      ok({ ...AGENT, ...data } as never),
    )
    const same = expectOk(
      await update({
        instructions: AGENT.instructions,
        maxToolRounds: AGENT.maxToolRounds,
      }),
    )
    expect(versions.submit).not.toHaveBeenCalled()
    expect(same.version).toBeNull()
    expect(agents.update.mock.calls[0][1]).toEqual(
      expect.objectContaining({ instructions: AGENT.instructions }),
    )
  })

  it('should validate a new gate set and propagate version errors', async () => {
    expectOk(await update({ evalSetId: 'set9' }))
    expect(versions.checkEvalSet).toHaveBeenCalledWith('ws1', 'set9', {
      requireCases: false,
    })
    expect(versions.submit).not.toHaveBeenCalled()

    versions.checkEvalSet.mockResolvedValue(
      err(appError('STEEL_AGENT_EVAL_SET_INVALID', 'x')),
    )
    expectErr(
      await update({ evalSetId: 'set9' }),
      'STEEL_AGENT_EVAL_SET_INVALID',
    )

    versions.submit.mockResolvedValue(
      err(appError('STEEL_AGENT_VERSION_PENDING', 'x')),
    )
    expectErr(
      await update({ instructions: 'Outro texto' }),
      'STEEL_AGENT_VERSION_PENDING',
    )
  })

  it('should require saved scenarios to turn the simulation gate on', async () => {
    versions.checkSimulationGate.mockResolvedValue(ok(true))
    expectOk(await update({ simGateEnabled: true, simGateMinPassRate: 0.9 }))
    expect(versions.checkSimulationGate).toHaveBeenCalledWith('agent1')
    expect(agents.update.mock.calls[0][1]).toEqual(
      expect.objectContaining({
        simGateEnabled: true,
        simGateMinPassRate: 0.9,
      }),
    )

    versions.checkSimulationGate.mockResolvedValue(
      err(appError('STEEL_AGENT_SIM_GATE_INVALID', 'sem cenários')),
    )
    expectErr(
      await update({ simGateEnabled: true }),
      'STEEL_AGENT_SIM_GATE_INVALID',
    )
  })

  it('should not check scenarios when the gate is turned off, and pass the effective setting to the version', async () => {
    versions.checkSimulationGate.mockClear()
    agents.findById.mockResolvedValue(ok({ ...AGENT, simGateEnabled: true }))
    expectOk(await update({ simGateEnabled: false, instructions: 'Outro' }))
    expect(versions.checkSimulationGate).not.toHaveBeenCalled()
    expect(versions.submit).toHaveBeenCalledWith(
      expect.objectContaining({ simGateEnabled: false }),
    )
  })

  it('should keep tools untouched when not sent and validate a new owner', async () => {
    expectOk(await update({ enabled: false, ownerId: 'owner2' }))
    expect(agents.update.mock.calls[0][2]).toBeUndefined()
    expect(memberships.findByUserAndWorkspace).toHaveBeenCalledWith(
      'owner2',
      'ws1',
    )

    memberships.findByUserAndWorkspace.mockResolvedValue(ok(null))
    expectErr(await update({ ownerId: 'owner3' }), 'STEEL_AGENT_INVALID_OWNER')
    expectOk(await update({ ownerId: 'owner1' }))
  })

  it('should reject an invalid merged trigger', async () => {
    expectErr(
      await update({ triggerType: 'SCHEDULE' }),
      'STEEL_AGENT_INVALID_TRIGGER',
    )
    agents.findById.mockResolvedValue(
      ok({ ...AGENT, triggerType: 'SCHEDULE', cron: '0 8 * * *' }),
    )
    expectOk(await update({ timezone: 'America/Manaus' }))
    expectErr(
      await update({ cron: 'not a cron' }),
      'STEEL_AGENT_INVALID_TRIGGER',
    )
  })

  it('should propagate authz, lookup, tool and save errors', async () => {
    member.mockResolvedValue(err(forbidden()))
    expectErr(await update({ name: 'x' }), 'FORBIDDEN')
    member.mockResolvedValue(ok(ADMIN))

    agents.findById.mockResolvedValue(err(databaseError('x')))
    expectErr(await update({ name: 'x' }), 'DATABASE_ERROR')
    agents.findById.mockResolvedValue(ok(AGENT))

    expectErr(
      await update({ tools: [{ toolName: 'nope', mode: 'AUTO' }] }),
      'STEEL_AGENT_INVALID_TOOL',
    )
    agents.update.mockResolvedValue(err(databaseError('x')))
    expectErr(await update({ name: 'x' }), 'DATABASE_ERROR')
  })
})

describe('SteelAgentService — owner consent (ADR 0094)', () => {
  const ACCEPTED = new Date('2026-12-01T00:00:00.000Z')
  const written = () => agents.update.mock.calls[0][1]

  beforeEach(() => {
    agents.update.mockClear()
    agents.create.mockClear()
    agents.acceptOwnership.mockReset()
    notifyConsent.mockClear()
    agents.findById.mockResolvedValue(
      ok({ ...AGENT, ownerAcceptedAt: ACCEPTED }),
    )
    // An agent manager who is neither the owner nor an OWNER/ADMIN.
    member.mockResolvedValue(
      ok({ ...MEMBER, permissions: SYSTEM_PROFILE_PERMISSIONS.ADMIN }),
    )
  })

  it('should start pending when the owner is someone else', async () => {
    member.mockResolvedValue(ok(ADMIN))
    expectOk(await SteelAgentService.create('admin1', 'ws1', baseCreate()))
    expect(agents.create.mock.calls[0][0].ownerAcceptedAt).toBeNull()
    expect(notifyConsent).toHaveBeenCalledWith(
      expect.objectContaining({ ownerId: 'owner1', changed: false }),
    )
  })

  it('should start accepted when the creator is the owner', async () => {
    member.mockResolvedValue(ok(ADMIN))
    expectOk(await SteelAgentService.create('owner1', 'ws1', baseCreate()))
    expect(agents.create.mock.calls[0][0].ownerAcceptedAt).toBeInstanceOf(Date)
    expect(notifyConsent).not.toHaveBeenCalled()
  })

  it('should ask the new owner, even when an admin picks them', async () => {
    member.mockResolvedValue(ok(ADMIN))
    expectOk(
      await SteelAgentService.update('admin1', 'ws1', 'agent1', {
        ownerId: 'owner2',
      }),
    )
    expect(written().ownerAcceptedAt).toBeNull()
    expect(notifyConsent).toHaveBeenCalledTimes(1)
  })

  it('should keep the acceptance when only the name changes', async () => {
    expectOk(
      await SteelAgentService.update('editor1', 'ws1', 'agent1', {
        name: 'Outro',
      }),
    )
    expect(written()).not.toHaveProperty('ownerAcceptedAt')
  })

  it('should ask again when an untrusted editor changes the trigger', async () => {
    const trigger = {
      triggerType: 'EVENT' as const,
      eventKey: 'sd.ticket.created' as const,
    }
    expectOk(
      await SteelAgentService.update('editor1', 'ws1', 'agent1', trigger),
    )
    expect(written().ownerAcceptedAt).toBeNull()

    agents.update.mockClear()
    member.mockResolvedValue(ok(ADMIN))
    expectOk(await SteelAgentService.update('admin1', 'ws1', 'agent1', trigger))
    expect(written()).not.toHaveProperty('ownerAcceptedAt')
  })

  it('should not run nor test before the acceptance', async () => {
    member.mockResolvedValue(ok(ADMIN))
    agents.findById.mockResolvedValue(ok({ ...AGENT, ownerAcceptedAt: null }))
    expectErr(
      await SteelAgentService.runNow('admin1', 'ws1', 'agent1'),
      'STEEL_AGENT_OWNER_PENDING',
    )
    expectErr(
      await SteelAgentService.testRun('admin1', 'ws1', 'agent1'),
      'STEEL_AGENT_OWNER_PENDING',
    )
  })

  it('should let only the owner accept, and only what they read', async () => {
    agents.findById.mockResolvedValue(ok({ ...AGENT, ownerAcceptedAt: null }))
    const seen = new Date('2026-12-02T00:00:00.000Z')
    expectErr(
      await SteelAgentService.acceptOwnership('admin1', 'ws1', 'agent1', seen),
      'FORBIDDEN',
    )
    expect(agents.acceptOwnership).not.toHaveBeenCalled()

    agents.acceptOwnership.mockResolvedValue(ok(false))
    expectErr(
      await SteelAgentService.acceptOwnership('owner1', 'ws1', 'agent1', seen),
      'CONFLICT',
    )
    agents.acceptOwnership.mockResolvedValue(ok(true))
    expectOk(
      await SteelAgentService.acceptOwnership('owner1', 'ws1', 'agent1', seen),
    )
    expect(agents.acceptOwnership).toHaveBeenLastCalledWith(
      'agent1',
      'owner1',
      seen,
    )
  })
})

describe('SteelAgentService — read-only agents (ADR 0094)', () => {
  const READS = [{ toolName: 'sd_list_tickets', mode: 'AUTO' as const }]
  const WRITES = [{ toolName: 'crm_delete_task', mode: 'APPROVAL' as const }]

  beforeEach(() => {
    agents.create.mockClear()
    agents.update.mockClear()
  })

  it('should be read-only by default unless a write tool is chosen', async () => {
    expectOk(
      await SteelAgentService.create('admin1', 'ws1', {
        ...baseCreate(),
        tools: READS,
      }),
    )
    expectOk(await SteelAgentService.create('admin1', 'ws1', baseCreate()))
    expect(agents.create.mock.calls.map(([data]) => data.readOnly)).toEqual([
      true,
      false,
    ])
  })

  it('should refuse a write tool on a read-only agent', async () => {
    expectErr(
      await SteelAgentService.create('admin1', 'ws1', {
        ...baseCreate(),
        readOnly: true,
      }),
      'STEEL_AGENT_READ_ONLY',
    )
    agents.findById.mockResolvedValue(ok({ ...AGENT, readOnly: true }))
    expectErr(
      await SteelAgentService.update('admin1', 'ws1', 'agent1', {
        tools: WRITES,
      }),
      'STEEL_AGENT_READ_ONLY',
    )
    expect(agents.update).not.toHaveBeenCalled()
  })
})

describe('SteelAgentService.delete', () => {
  it('should delete with DELETE permission', async () => {
    const dto = expectOk(
      await SteelAgentService.delete('admin1', 'ws1', 'agent1'),
    )
    expect(dto.id).toBe('agent1')
    expect(member).toHaveBeenCalledWith('admin1', 'ws1')
  })

  it('should never delete the Steel AI system agent', async () => {
    agents.findById.mockResolvedValue(ok(SYSTEM_AGENT))
    expectErr(await SteelAgentService.delete('a', 'ws1', 'sys1'), 'CONFLICT')
    expect(agents.delete).not.toHaveBeenCalled()
  })

  it('should propagate errors', async () => {
    member.mockResolvedValue(err(forbidden()))
    expectErr(await SteelAgentService.delete('m', 'ws1', 'agent1'), 'FORBIDDEN')
    member.mockResolvedValue(ok(ADMIN))
    agents.findById.mockResolvedValue(err(databaseError('x')))
    expectErr(
      await SteelAgentService.delete('a', 'ws1', 'agent1'),
      'DATABASE_ERROR',
    )
    agents.findById.mockResolvedValue(ok(AGENT))
    agents.delete.mockResolvedValue(err(databaseError('x')))
    expectErr(
      await SteelAgentService.delete('a', 'ws1', 'agent1'),
      'DATABASE_ERROR',
    )
  })
})

describe('SteelAgentService.runNow', () => {
  it('should never run or test the Steel AI system agent', async () => {
    agents.findById.mockResolvedValue(ok(SYSTEM_AGENT))
    expectErr(await SteelAgentService.runNow('a', 'ws1', 'sys1'), 'CONFLICT')
    expectErr(await SteelAgentService.testRun('a', 'ws1', 'sys1'), 'CONFLICT')
    expect(runs.create).not.toHaveBeenCalled()
  })

  it('should queue a MANUAL run for a manager', async () => {
    const run = expectOk(
      await SteelAgentService.runNow('admin1', 'ws1', 'agent1'),
    )
    expect(run.triggerType).toBe('MANUAL')
    expect(runs.create).toHaveBeenCalledWith({
      workspaceId: 'ws1',
      agentId: 'agent1',
      triggerType: 'MANUAL',
      startedById: 'admin1',
    })
    expect(enqueue).toHaveBeenCalledWith('run1')
  })

  it('should let the owner run it but not other members', async () => {
    member.mockResolvedValue(ok(MEMBER))
    expectOk(await SteelAgentService.runNow('owner1', 'ws1', 'agent1'))
    member.mockResolvedValue(ok(VIEWER))
    expectErr(
      await SteelAgentService.runNow('v1', 'ws1', 'agent1'),
      'FORBIDDEN',
    )
  })

  it('should refuse a paused agent', async () => {
    agents.findById.mockResolvedValue(ok({ ...AGENT, enabled: false }))
    expectErr(
      await SteelAgentService.runNow('admin1', 'ws1', 'agent1'),
      'STEEL_AGENT_DISABLED',
    )
  })

  it('should mark the run failed when it cannot be enqueued', async () => {
    enqueue.mockResolvedValue(err(databaseError('redis')))
    expectErr(await SteelAgentService.runNow('admin1', 'ws1', 'agent1'))
    expect(runs.update).toHaveBeenCalledWith(
      'run1',
      expect.objectContaining({ status: 'FAILED' }),
    )
  })

  it('should propagate errors', async () => {
    member.mockResolvedValue(err(forbidden()))
    expectErr(await SteelAgentService.runNow('x', 'ws1', 'agent1'), 'FORBIDDEN')
    member.mockResolvedValue(ok(ADMIN))
    agents.findById.mockResolvedValue(err(databaseError('x')))
    expectErr(
      await SteelAgentService.runNow('a', 'ws1', 'agent1'),
      'DATABASE_ERROR',
    )
    agents.findById.mockResolvedValue(ok(AGENT))
    runs.create.mockResolvedValue(err(databaseError('x')))
    expectErr(
      await SteelAgentService.runNow('a', 'ws1', 'agent1'),
      'DATABASE_ERROR',
    )
  })
})

describe('SteelAgentService.testRun', () => {
  it('should queue a test run, even for a paused agent', async () => {
    agents.findById.mockResolvedValue(ok({ ...AGENT, enabled: false }))
    expectOk(await SteelAgentService.testRun('admin1', 'ws1', 'agent1'))
    expect(runs.create).toHaveBeenCalledWith({
      workspaceId: 'ws1',
      agentId: 'agent1',
      triggerType: 'MANUAL',
      startedById: 'admin1',
      isTest: true,
    })
    expect(enqueue).toHaveBeenCalledWith('run1')
  })

  it('should keep the run-now gate: owner or manager only', async () => {
    member.mockResolvedValue(ok(MEMBER))
    expectOk(await SteelAgentService.testRun('owner1', 'ws1', 'agent1'))
    member.mockResolvedValue(ok(VIEWER))
    expectErr(
      await SteelAgentService.testRun('v1', 'ws1', 'agent1'),
      'FORBIDDEN',
    )
  })
})

describe('SteelAgentService.rerunAsTest', () => {
  const original = (over = {}) =>
    createFakeSteelAgentRunDetail({
      id: 'old1',
      agentId: 'agent1',
      triggerType: 'EVENT',
      triggerPayload: { ticketId: 't1' },
      ...over,
    })

  it('should replay the trigger and input of the original run as a test', async () => {
    runs.findDetail.mockResolvedValue(ok(original()))
    expectOk(
      await SteelAgentService.rerunAsTest('admin1', 'ws1', 'agent1', 'old1'),
    )
    expect(runs.findDetail).toHaveBeenCalledWith('old1', 'ws1')
    expect(runs.create).toHaveBeenCalledWith({
      workspaceId: 'ws1',
      agentId: 'agent1',
      triggerType: 'EVENT',
      triggerPayload: { ticketId: 't1' },
      startedById: 'admin1',
      isTest: true,
      rerunOfId: 'old1',
    })
    expect(enqueue).toHaveBeenCalledWith('run1')
  })

  it('should omit the payload when the original had none, even for a paused agent', async () => {
    agents.findById.mockResolvedValue(ok({ ...AGENT, enabled: false }))
    runs.findDetail.mockResolvedValue(
      ok(original({ triggerType: 'SCHEDULE', triggerPayload: null })),
    )
    expectOk(
      await SteelAgentService.rerunAsTest('admin1', 'ws1', 'agent1', 'old1'),
    )
    expect(runs.create).toHaveBeenCalledWith({
      workspaceId: 'ws1',
      agentId: 'agent1',
      triggerType: 'SCHEDULE',
      startedById: 'admin1',
      isTest: true,
      rerunOfId: 'old1',
    })
  })

  it('should keep the owner-or-manager gate', async () => {
    runs.findDetail.mockResolvedValue(ok(original()))
    member.mockResolvedValue(ok(VIEWER))
    expectErr(
      await SteelAgentService.rerunAsTest('v1', 'ws1', 'agent1', 'old1'),
      'FORBIDDEN',
    )
    expect(runs.create).not.toHaveBeenCalled()
  })

  it('should refuse a run of another agent or workspace', async () => {
    runs.findDetail.mockResolvedValue(ok(original({ agentId: 'other' })))
    expectErr(
      await SteelAgentService.rerunAsTest('admin1', 'ws1', 'agent1', 'old1'),
      'STEEL_AGENT_RUN_NOT_FOUND',
    )
    runs.findDetail.mockResolvedValue(err(notFound('Run')))
    expectErr(
      await SteelAgentService.rerunAsTest('admin1', 'ws1', 'agent1', 'old1'),
      'RESOURCE_NOT_FOUND',
    )
    expect(runs.create).not.toHaveBeenCalled()
  })
})

describe('SteelAgentService runs', () => {
  it('should list runs of an agent of the workspace', async () => {
    runs.listByAgent.mockResolvedValue(
      ok([createFakeSteelAgentRun({ agentId: 'agent1' })]),
    )
    const list = expectOk(
      await SteelAgentService.listRuns('u1', 'ws1', 'agent1', {
        limit: 10,
        status: 'FAILED',
      }),
    )
    expect(list).toHaveLength(1)
    expect(runs.listByAgent).toHaveBeenCalledWith('agent1', {
      limit: 10,
      status: 'FAILED',
    })
  })

  it('should propagate list errors', async () => {
    agents.findById.mockResolvedValue(err(databaseError('x')))
    expectErr(
      await SteelAgentService.listRuns('u1', 'ws1', 'a', { limit: 10 }),
      'DATABASE_ERROR',
    )
    agents.findById.mockResolvedValue(ok(AGENT))
    runs.listByAgent.mockResolvedValue(err(databaseError('x')))
    expectErr(
      await SteelAgentService.listRuns('u1', 'ws1', 'a', { limit: 10 }),
      'DATABASE_ERROR',
    )
  })

  it('should return the run detail with canApprove for owner or manager', async () => {
    const detail = createFakeSteelAgentRunDetail({
      id: 'run1',
      agentId: 'agent1',
      steps: [
        createFakeSteelAgentRunStep({ toolName: 'sd_list_tickets' }),
        createFakeSteelAgentRunStep({ toolName: 'removed_tool' }),
        createFakeSteelAgentRunStep({ kind: 'MODEL', toolName: null }),
      ],
    })
    detail.agent.ownerId = 'owner1'
    runs.findDetail.mockResolvedValue(ok(detail))

    const asAdmin = expectOk(
      await SteelAgentService.getRun('admin1', 'ws1', 'agent1', 'run1'),
    )
    expect(asAdmin.canApprove).toBe(true)
    expect(asAdmin.steps.map((s) => s.toolLabel)).toEqual([
      'Label sd_list_tickets',
      null,
      null,
    ])

    member.mockResolvedValue(ok(MEMBER))
    expect(
      expectOk(
        await SteelAgentService.getRun('owner1', 'ws1', 'agent1', 'run1'),
      ).canApprove,
    ).toBe(true)
    expect(
      expectOk(await SteelAgentService.getRun('m2', 'ws1', 'agent1', 'run1'))
        .canApprove,
    ).toBe(false)
  })

  it('should 404 a run of another agent and propagate errors', async () => {
    runs.findDetail.mockResolvedValue(
      ok(createFakeSteelAgentRunDetail({ agentId: 'other' })),
    )
    expectErr(
      await SteelAgentService.getRun('u1', 'ws1', 'agent1', 'run1'),
      'STEEL_AGENT_RUN_NOT_FOUND',
    )
    runs.findDetail.mockResolvedValue(err(databaseError('x')))
    expectErr(
      await SteelAgentService.getRun('u1', 'ws1', 'agent1', 'run1'),
      'DATABASE_ERROR',
    )
  })
})

describe('SteelAgentService — governance policy (A6/A8) and delegation (A7)', () => {
  it('should refuse real runs while the emergency switch is on, but allow tests', async () => {
    policies.find.mockResolvedValue(
      ok(createFakeSteelAgentPolicy({ killedAt: new Date() })),
    )
    expectErr(
      await SteelAgentService.runNow('admin1', 'ws1', 'agent1'),
      'STEEL_AGENTS_PAUSED',
    )
    expectOk(await SteelAgentService.testRun('admin1', 'ws1', 'agent1'))
    policies.find.mockResolvedValue(err(databaseError('x')))
    expectErr(
      await SteelAgentService.runNow('admin1', 'ws1', 'agent1'),
      'DATABASE_ERROR',
    )
  })

  it('should let the creators policy open creation to a role and refuse the others', async () => {
    member.mockResolvedValue(ok(MEMBER))
    expectErr(
      await SteelAgentService.create('m1', 'ws1', baseCreate()),
      'FORBIDDEN',
    )
    policies.find.mockResolvedValue(
      ok(
        createFakeSteelAgentPolicy({
          restrictCreators: true,
          creatorRoles: ['MEMBER'],
        }),
      ),
    )
    expectOk(await SteelAgentService.create('m1', 'ws1', baseCreate()))

    policies.find.mockResolvedValue(
      ok(createFakeSteelAgentPolicy({ restrictCreators: true })),
    )
    expectErr(
      await SteelAgentService.create('m1', 'ws1', baseCreate()),
      'STEEL_AGENT_CREATE_FORBIDDEN',
    )
    policies.find.mockResolvedValue(err(databaseError('x')))
    expectErr(
      await SteelAgentService.create('m1', 'ws1', baseCreate()),
      'DATABASE_ERROR',
    )
  })

  it('should let a creator change only the agents they created', async () => {
    member.mockResolvedValue(ok(MEMBER))
    policies.find.mockResolvedValue(
      ok(
        createFakeSteelAgentPolicy({
          restrictCreators: true,
          creatorRoles: ['MEMBER'],
        }),
      ),
    )
    agents.findById.mockResolvedValue(ok({ ...AGENT, createdById: 'm1' }))
    expectOk(
      await SteelAgentService.update('m1', 'ws1', 'agent1', { name: 'Novo' }),
    )
    expectOk(await SteelAgentService.delete('m1', 'ws1', 'agent1'))

    agents.findById.mockResolvedValue(ok({ ...AGENT, createdById: 'other' }))
    expectErr(
      await SteelAgentService.update('m1', 'ws1', 'agent1', { name: 'Novo' }),
      'FORBIDDEN',
    )
    expectErr(
      await SteelAgentService.delete('m1', 'ws1', 'agent1'),
      'FORBIDDEN',
    )

    policies.find.mockResolvedValue(err(databaseError('x')))
    expectErr(
      await SteelAgentService.update('m1', 'ws1', 'agent1', { name: 'Novo' }),
      'DATABASE_ERROR',
    )
    expectErr(
      await SteelAgentService.delete('m1', 'ws1', 'agent1'),
      'DATABASE_ERROR',
    )
  })

  it('should block a newly automatic write the role cannot run in AUTO', async () => {
    registry.tools = [
      ...registry.tools,
      tool('crm_update_task', 'UPDATE', 'CRM'),
    ]
    modules.listByWorkspace.mockResolvedValue(
      ok([{ module: 'CRM', enabled: true }] as never),
    )
    policies.find.mockResolvedValue(
      ok(
        createFakeSteelAgentPolicy({
          restrictAuto: true,
          autoRules: {
            ADMIN: { mode: 'LIST', tools: [] },
            MEMBER: { mode: 'NONE', tools: [] },
            VIEWER: { mode: 'NONE', tools: [] },
          },
        }),
      ),
    )
    const body = {
      ...baseCreate(),
      tools: [{ toolName: 'crm_update_task', mode: 'AUTO' as const }],
    }
    expectErr(
      await SteelAgentService.create('admin1', 'ws1', body),
      'STEEL_AGENT_AUTO_NOT_ALLOWED',
    )
    // READ tools and approval-mode writes are fine.
    expectOk(
      await SteelAgentService.create('admin1', 'ws1', {
        ...body,
        tools: [
          { toolName: 'ws_overview', mode: 'AUTO' },
          { toolName: 'crm_update_task', mode: 'APPROVAL' },
        ],
      }),
    )
    // Editing: a tool that was already automatic is left alone.
    agents.findById.mockResolvedValue(
      ok({
        ...AGENT,
        tools: [
          createFakeSteelAgentTool({
            toolName: 'crm_update_task',
            mode: 'AUTO',
          }),
        ],
      }),
    )
    expectOk(
      await SteelAgentService.update('admin1', 'ws1', 'agent1', {
        tools: [{ toolName: 'crm_update_task', mode: 'AUTO' }],
      }),
    )
    agents.findById.mockResolvedValue(ok(AGENT))
    expectErr(
      await SteelAgentService.update('admin1', 'ws1', 'agent1', {
        tools: [{ toolName: 'crm_update_task', mode: 'AUTO' }],
      }),
      'STEEL_AGENT_AUTO_NOT_ALLOWED',
    )
  })

  it('should validate delegates: workspace, self, limit and cycles', async () => {
    delegates.existingInWorkspace.mockResolvedValue(ok(['a2']))
    const created = expectOk(
      await SteelAgentService.create('admin1', 'ws1', {
        ...baseCreate(),
        delegateAgentIds: ['a2', 'a2'],
      }),
    )
    expect(created.id).toBeTruthy()
    expect(agents.create.mock.calls.at(-1)?.[0]).toEqual(
      expect.objectContaining({ delegateIds: ['a2'] }),
    )

    delegates.existingInWorkspace.mockResolvedValue(ok([]))
    expectErr(
      await SteelAgentService.create('admin1', 'ws1', {
        ...baseCreate(),
        delegateAgentIds: ['ghost'],
      }),
      'STEEL_AGENT_DELEGATE_INVALID',
    )
    expectErr(
      await SteelAgentService.update('admin1', 'ws1', 'agent1', {
        delegateAgentIds: ['agent1'],
      }),
      'STEEL_AGENT_DELEGATE_INVALID',
    )
    expectErr(
      await SteelAgentService.update('admin1', 'ws1', 'agent1', {
        delegateAgentIds: Array.from({ length: 11 }, (_, i) => `x${i}`),
      }),
      'STEEL_AGENT_DELEGATE_INVALID',
    )
  })

  it('should reject a delegation that closes a cycle and accept an acyclic one', async () => {
    delegates.existingInWorkspace.mockResolvedValue(ok(['a2']))
    delegates.edges.mockResolvedValue(
      ok([
        { agentId: 'a2', targetAgentId: 'a3' },
        { agentId: 'a3', targetAgentId: 'agent1' },
        { agentId: 'agent1', targetAgentId: 'old' },
      ]),
    )
    expectErr(
      await SteelAgentService.update('admin1', 'ws1', 'agent1', {
        delegateAgentIds: ['a2'],
      }),
      'STEEL_AGENT_DELEGATE_INVALID',
    )
    delegates.edges.mockResolvedValue(
      ok([
        { agentId: 'a2', targetAgentId: 'a3' },
        { agentId: 'a3', targetAgentId: 'a2' },
      ]),
    )
    expectOk(
      await SteelAgentService.update('admin1', 'ws1', 'agent1', {
        delegateAgentIds: ['a2'],
      }),
    )
    expect(agents.update.mock.calls.at(-1)?.[3]).toEqual(['a2'])

    delegates.existingInWorkspace.mockResolvedValue(err(databaseError('x')))
    expectErr(
      await SteelAgentService.update('admin1', 'ws1', 'agent1', {
        delegateAgentIds: ['a2'],
      }),
      'DATABASE_ERROR',
    )
    delegates.existingInWorkspace.mockResolvedValue(ok(['a2']))
    delegates.edges.mockResolvedValue(err(databaseError('x')))
    expectErr(
      await SteelAgentService.update('admin1', 'ws1', 'agent1', {
        delegateAgentIds: ['a2'],
      }),
      'DATABASE_ERROR',
    )
  })

  it('should expose the caller capabilities and the MCP tools in the catalog', async () => {
    const server = createFakeSteelMcpServer({
      workspaceId: 'ws1',
      allowedTools: ['list_issues', 'create_issue'],
      readOnlyTools: ['list_issues'],
    })
    vi.mocked(SteelMcpServerRepository).listByWorkspace.mockResolvedValue(
      ok([server]),
    )
    policies.find.mockResolvedValue(
      ok(
        createFakeSteelAgentPolicy({
          restrictAuto: true,
          autoRules: {
            ADMIN: { mode: 'LIST', tools: ['mcp_github__list_issues'] },
            MEMBER: { mode: 'NONE', tools: [] },
            VIEWER: { mode: 'NONE', tools: [] },
          },
        }),
      ),
    )
    const catalog = expectOk(await SteelAgentService.catalog('admin1', 'ws1'))
    const external = catalog.tools.filter((t) => t.external)
    expect(external.map((t) => t.name)).toEqual([
      'mcp_github__list_issues',
      'mcp_github__create_issue',
    ])
    expect(external.map((t) => t.kind)).toEqual(['READ', 'ACTION'])
    expect(catalog.canCreate).toBe(true)
    expect(catalog.autoRestricted).toBe(true)
    expect(catalog.autoAllowedTools).toEqual(['mcp_github__list_issues'])

    policies.find.mockResolvedValue(ok(null))
    expect(
      expectOk(await SteelAgentService.catalog('admin1', 'ws1'))
        .autoAllowedTools,
    ).toBeNull()
    policies.find.mockResolvedValue(err(databaseError('x')))
    expectErr(
      await SteelAgentService.catalog('admin1', 'ws1'),
      'DATABASE_ERROR',
    )
  })

  it('should accept an MCP tool in an agent and use its kind in the DTO', async () => {
    const server = createFakeSteelMcpServer({
      workspaceId: 'ws1',
      allowedTools: ['create_issue'],
    })
    vi.mocked(SteelMcpServerRepository).listByWorkspace.mockResolvedValue(
      ok([server]),
    )
    expectOk(
      await SteelAgentService.create('admin1', 'ws1', {
        ...baseCreate(),
        tools: [{ toolName: 'mcp_github__create_issue', mode: 'AUTO' }],
      }),
    )
    expect(agents.create.mock.calls.at(-1)?.[0].tools).toEqual([
      { toolName: 'mcp_github__create_issue', mode: 'AUTO' },
    ])
    // A tool that is not on the allow-list is unknown.
    expectErr(
      await SteelAgentService.create('admin1', 'ws1', {
        ...baseCreate(),
        tools: [{ toolName: 'mcp_github__list_issues', mode: 'AUTO' }],
      }),
      'STEEL_AGENT_INVALID_TOOL',
    )
  })

  it('should label the delegation tool in a run trace', async () => {
    runs.findDetail.mockResolvedValue(
      ok(
        createFakeSteelAgentRunDetail({
          agentId: 'agent1',
          steps: [
            createFakeSteelAgentRunStep({
              kind: 'TOOL',
              toolName: 'delegate_to_agent',
            }),
          ],
        }),
      ),
    )
    const run = expectOk(
      await SteelAgentService.getRun('admin1', 'ws1', 'agent1', 'run1'),
    )
    expect(run.steps[0].toolLabel).toBe('Delegar a outro agente')
  })
})
