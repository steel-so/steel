import { describe, expect, it } from 'vitest'
import {
  buildCustomAgentInput,
  customAgentStepProblems,
  DEFAULT_CUSTOM_AGENT_ANSWERS,
} from '../steel-agents/custom-agent'

const answers = {
  ...DEFAULT_CUSTOM_AGENT_ANSWERS,
  name: '  Atendente  ',
  description: ' ',
  instructions: ' Responda com cordialidade. ',
  color: 'rose' as const,
}

describe('custom agent wizard', () => {
  it('builds a chat-only agent with the manual trigger and no tools', () => {
    expect(buildCustomAgentInput(answers, 'u1')).toEqual({
      name: 'Atendente',
      description: null,
      instructions: 'Responda com cordialidade.',
      mode: 'CHAT',
      modelKey: null,
      avatarConfig: { color: 'rose' },
      triggerType: 'MANUAL',
      cron: null,
      timezone: 'America/Sao_Paulo',
      eventKey: null,
      enabled: true,
      ownerId: 'u1',
      maxToolRounds: 8,
      monthlyRunCap: null,
      tools: [],
    })
  })

  it('sends the reasoning effort only when one was chosen', () => {
    expect(buildCustomAgentInput(answers, 'u1')).not.toHaveProperty(
      'reasoningEffort',
    )
    expect(
      buildCustomAgentInput({ ...answers, reasoningEffort: 'high' }, 'u1'),
    ).toMatchObject({ reasoningEffort: 'high' })
  })

  it('asks for name and instructions on the identity step only', () => {
    expect(
      customAgentStepProblems('IDENTITY', DEFAULT_CUSTOM_AGENT_ANSWERS),
    ).toEqual([
      'Dê um nome ao agente.',
      'Explique como o agente deve se comportar.',
    ])
    expect(customAgentStepProblems('IDENTITY', answers)).toEqual([])
    expect(
      customAgentStepProblems('MODEL', DEFAULT_CUSTOM_AGENT_ANSWERS),
    ).toEqual([])
  })
})
