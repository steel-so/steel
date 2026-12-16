import { getExample } from 'open-bot-avatar'
import { describe, expect, it } from 'vitest'
import { parseAgentAvatarConfig } from '@/src/lib/steel-agents/avatar'
import {
  answersFromChatTemplate,
  CHAT_AGENT_TEMPLATES,
} from '@/src/lib/steel-agents/chat-templates'
import {
  buildCustomAgentInput,
  customAgentStepProblems,
  DEFAULT_CUSTOM_AGENT_ANSWERS,
} from '@/src/lib/steel-agents/custom-agent'

describe('chat agent templates', () => {
  it('has unique ids and a shape of the avatar lib', () => {
    const ids = CHAT_AGENT_TEMPLATES.map((t) => t.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const template of CHAT_AGENT_TEMPLATES) {
      expect(getExample(template.shapeId)).toBeDefined()
    }
  })

  it('fills the wizard so its first step passes', () => {
    for (const template of CHAT_AGENT_TEMPLATES) {
      const answers = answersFromChatTemplate(
        template,
        DEFAULT_CUSTOM_AGENT_ANSWERS,
      )
      expect(customAgentStepProblems('IDENTITY', answers)).toEqual([])
    }
  })

  it('builds a chat-only agent with an avatar the server accepts', () => {
    for (const template of CHAT_AGENT_TEMPLATES) {
      const input = buildCustomAgentInput(
        answersFromChatTemplate(template, DEFAULT_CUSTOM_AGENT_ANSWERS),
        'u1',
      )
      expect(input.mode).toBe('CHAT')
      expect(input.triggerType).toBe('MANUAL')
      expect(parseAgentAvatarConfig(input.avatarConfig).ok).toBe(true)
    }
  })
})
