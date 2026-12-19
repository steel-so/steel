import { describe, expect, it } from 'vitest'
import { STEEL_AI_TOOLS } from '@/src/lib/ai/tools'
import {
  ApproveSteelAgentActionSchema,
  AssignSteelAgentSchema,
  CreateSteelAgentSchema,
  ListSteelAgentRunsQuerySchema,
  RestoreSteelAgentVersionSchema,
  STEEL_AGENT_MAX_MENTIONS,
  STEEL_AGENT_MAX_TOOLS,
  SteelAgentMentionsSchema,
  UpdateSteelAgentSchema,
} from '../steel-agent.schema'

const base = {
  name: 'Triagem',
  instructions: 'Faça a triagem',
  triggerType: 'MANUAL',
  ownerId: 'u1',
}

describe('agent tools limit', () => {
  const names = [...new Set(STEEL_AI_TOOLS.map((tool) => tool.name))]
  const asTools = (list: string[]) =>
    list.map((toolName) => ({ toolName, mode: 'APPROVAL' }))

  it('should accept every tool of the Steel AI catalog', () => {
    expect(names.length).toBeLessThanOrEqual(STEEL_AGENT_MAX_TOOLS)
    expect(
      CreateSteelAgentSchema.safeParse({ ...base, tools: asTools(names) })
        .success,
    ).toBe(true)
    expect(
      UpdateSteelAgentSchema.safeParse({ tools: asTools(names) }).success,
    ).toBe(true)
  })

  it('should reject more tools than the ceiling', () => {
    const many = Array.from(
      { length: STEEL_AGENT_MAX_TOOLS + 1 },
      (_, i) => `tool_${i}`,
    )
    expect(
      CreateSteelAgentSchema.safeParse({ ...base, tools: asTools(many) })
        .success,
    ).toBe(false)
  })

  it('should explain the limit in plain Portuguese when it is exceeded', () => {
    const many = Array.from(
      { length: STEEL_AGENT_MAX_TOOLS + 1 },
      (_, i) => `tool_${i}`,
    )
    const result = UpdateSteelAgentSchema.safeParse({ tools: asTools(many) })
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.message).toBe(
      `Ferramentas demais: o limite é ${STEEL_AGENT_MAX_TOOLS} por agente`,
    )
  })
})

describe('CreateSteelAgentSchema', () => {
  it('should default to autonomous mode and reject a scheduled chat agent', () => {
    expect(CreateSteelAgentSchema.parse(base).mode).toBe('AUTONOMOUS')
    expect(
      CreateSteelAgentSchema.safeParse({ ...base, mode: 'CHAT' }).success,
    ).toBe(true)
    expect(
      CreateSteelAgentSchema.safeParse({
        ...base,
        mode: 'CHAT',
        triggerType: 'SCHEDULE',
        cron: '0 8 * * 1-5',
      }).success,
    ).toBe(false)
  })

  it('should apply defaults (approval mode, enabled, 8 rounds)', () => {
    const parsed = CreateSteelAgentSchema.parse({
      ...base,
      tools: [{ toolName: 'crm_create_task' }],
    })
    expect(parsed).toEqual(
      expect.objectContaining({
        enabled: true,
        maxToolRounds: 8,
        timezone: 'America/Sao_Paulo',
        tools: [{ toolName: 'crm_create_task', mode: 'APPROVAL' }],
      }),
    )
    expect(CreateSteelAgentSchema.parse(base).tools).toEqual([])
  })

  it('should require a valid cron for SCHEDULE and an event for EVENT', () => {
    const noCron = CreateSteelAgentSchema.safeParse({
      ...base,
      triggerType: 'SCHEDULE',
    })
    expect(noCron.success).toBe(false)
    expect(noCron.error?.issues[0].path).toEqual(['cron'])

    expect(
      CreateSteelAgentSchema.safeParse({
        ...base,
        triggerType: 'SCHEDULE',
        cron: '*/15 * * * *',
      }).success,
    ).toBe(true)

    const noEvent = CreateSteelAgentSchema.safeParse({
      ...base,
      triggerType: 'EVENT',
    })
    expect(noEvent.error?.issues[0].path).toEqual(['eventKey'])
    expect(
      CreateSteelAgentSchema.safeParse({
        ...base,
        triggerType: 'EVENT',
        eventKey: 'crm.lead.created',
      }).success,
    ).toBe(true)
    expect(
      CreateSteelAgentSchema.safeParse({
        ...base,
        triggerType: 'EVENT',
        eventKey: 'nope',
      }).success,
    ).toBe(false)
  })

  it('should reject duplicated and malformed tools, and bad limits', () => {
    expect(
      CreateSteelAgentSchema.safeParse({
        ...base,
        tools: [{ toolName: 'a_b' }, { toolName: 'a_b' }],
      }).success,
    ).toBe(false)
    expect(
      CreateSteelAgentSchema.safeParse({
        ...base,
        tools: [{ toolName: 'Bad-Name' }],
      }).success,
    ).toBe(false)
    expect(
      CreateSteelAgentSchema.safeParse({ ...base, maxToolRounds: 21 }).success,
    ).toBe(false)
    expect(
      CreateSteelAgentSchema.safeParse({ ...base, name: ' ' }).success,
    ).toBe(false)
  })
})

describe('other steel agent schemas', () => {
  it('should require at least one field on update', () => {
    expect(UpdateSteelAgentSchema.safeParse({}).success).toBe(false)
    expect(UpdateSteelAgentSchema.safeParse({ enabled: false }).success).toBe(
      true,
    )
  })

  it('should parse approve body and runs query', () => {
    expect(ApproveSteelAgentActionSchema.parse({})).toEqual({})
    expect(ListSteelAgentRunsQuerySchema.parse({})).toEqual({ limit: 20 })
    expect(
      ListSteelAgentRunsQuerySchema.parse({ limit: '5', status: 'FAILED' }),
    ).toEqual({ limit: 5, status: 'FAILED' })
    expect(
      ListSteelAgentRunsQuerySchema.safeParse({ limit: '0' }).success,
    ).toBe(false)
  })
})

describe('AssignSteelAgentSchema', () => {
  it('should accept an agent id or null (remove)', () => {
    expect(AssignSteelAgentSchema.parse({ agentId: ' ag1 ' })).toEqual({
      agentId: 'ag1',
    })
    expect(AssignSteelAgentSchema.parse({ agentId: null })).toEqual({
      agentId: null,
    })
  })

  it('should reject a missing or empty agent id', () => {
    expect(AssignSteelAgentSchema.safeParse({}).success).toBe(false)
    expect(AssignSteelAgentSchema.safeParse({ agentId: '  ' }).success).toBe(
      false,
    )
  })
})

describe('SteelAgentMentionsSchema', () => {
  it('should be optional and cap the number of cited agents', () => {
    expect(SteelAgentMentionsSchema.parse(undefined)).toBeUndefined()
    expect(SteelAgentMentionsSchema.parse(['a', 'b'])).toEqual(['a', 'b'])
    const tooMany = Array.from(
      { length: STEEL_AGENT_MAX_MENTIONS + 1 },
      (_, i) => `a${i}`,
    )
    expect(SteelAgentMentionsSchema.safeParse(tooMany).success).toBe(false)
    expect(SteelAgentMentionsSchema.safeParse(['']).success).toBe(false)
  })
})

describe('version fields (A2)', () => {
  it('should default the gate to none with an 80% minimum on create', () => {
    const parsed = CreateSteelAgentSchema.parse(base)
    expect(parsed.evalSetId).toBeUndefined()
    expect(parsed.evalMinPassRate).toBe(0.8)
  })

  it('should accept the gate, the note and a rollout on update', () => {
    expect(
      UpdateSteelAgentSchema.parse({
        evalSetId: 'set_1',
        evalMinPassRate: 0.5,
        changeNote: '  Mais direto ',
        rolloutPercent: 30,
      }),
    ).toEqual({
      evalSetId: 'set_1',
      evalMinPassRate: 0.5,
      changeNote: 'Mais direto',
      rolloutPercent: 30,
    })
    expect(UpdateSteelAgentSchema.parse({ evalSetId: null })).toEqual({
      evalSetId: null,
    })
  })

  it('should reject out-of-range rollouts, rates and bad set ids', () => {
    for (const rolloutPercent of [0, 100, 1.5]) {
      expect(UpdateSteelAgentSchema.safeParse({ rolloutPercent }).success).toBe(
        false,
      )
    }
    for (const evalMinPassRate of [0, 0.05, 1.1]) {
      expect(
        UpdateSteelAgentSchema.safeParse({ evalMinPassRate }).success,
      ).toBe(false)
    }
    expect(
      UpdateSteelAgentSchema.safeParse({ evalSetId: 'a b!' }).success,
    ).toBe(false)
  })

  it('should accept the simulation gate on update only, within range', () => {
    expect(
      UpdateSteelAgentSchema.parse({
        simGateEnabled: true,
        simGateMinPassRate: 0.9,
      }),
    ).toEqual({ simGateEnabled: true, simGateMinPassRate: 0.9 })
    expect(
      UpdateSteelAgentSchema.safeParse({ simGateMinPassRate: 0.05 }).success,
    ).toBe(false)
    expect(
      UpdateSteelAgentSchema.safeParse({ simGateEnabled: 'x' }).success,
    ).toBe(false)
    expect(CreateSteelAgentSchema.parse(base)).not.toHaveProperty(
      'simGateEnabled',
    )
  })

  it('should parse the restore body, which may be empty', () => {
    expect(RestoreSteelAgentVersionSchema.parse({})).toEqual({})
    expect(
      RestoreSteelAgentVersionSchema.parse({
        changeNote: null,
        rolloutPercent: 10,
      }),
    ).toEqual({ changeNote: null, rolloutPercent: 10 })
    expect(
      RestoreSteelAgentVersionSchema.safeParse({ rolloutPercent: 100 }).success,
    ).toBe(false)
  })
})

describe('agent default chat mode and reasoning effort', () => {
  it('should accept Ask/Build/Autopilot and reject TEST', () => {
    for (const chatMode of ['EXPLORE', 'AGENT', 'AUTOPILOT']) {
      expect(UpdateSteelAgentSchema.safeParse({ chatMode }).success).toBe(true)
    }
    expect(
      UpdateSteelAgentSchema.safeParse({ chatMode: 'TEST' }).success,
    ).toBe(false)
    expect(UpdateSteelAgentSchema.safeParse({ chatMode: null }).success).toBe(
      true,
    )
  })

  it('should accept only the closed effort list', () => {
    expect(
      UpdateSteelAgentSchema.safeParse({ reasoningEffort: 'medium' }).success,
    ).toBe(true)
    expect(
      UpdateSteelAgentSchema.safeParse({ reasoningEffort: 'turbo' }).success,
    ).toBe(false)
    expect(
      CreateSteelAgentSchema.safeParse({ ...base, reasoningEffort: 'low' })
        .success,
    ).toBe(true)
  })
})
