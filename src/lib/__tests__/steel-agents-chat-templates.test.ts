import { getExample } from 'open-bot-avatar'
import { describe, expect, it } from 'vitest'
import { parseAgentAvatarConfig } from '@/src/lib/steel-agents/avatar'
import { isAlwaysConfirmTool } from '@/src/lib/ai/tools/always-confirm'
import { findTool } from '@/src/lib/ai/tools/registry'
import { isValidCron } from '@/src/lib/steel-agents/schedule'
import {
  answersFromChatTemplate,
  CAMPAIGN_AGENT_INSTRUCTIONS,
  CAMPAIGN_AGENT_ROUTINE_CRON,
  CAMPAIGN_AGENT_TOOLS,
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

describe('campaign agent template (ADR 0078)', () => {
  const template = CHAT_AGENT_TEMPLATES.find((t) => t.id === 'campaigns')

  it('shows up in the catalog', () => {
    expect(template?.name).toBe('Agente de Campanhas')
  })

  it('creates an agent with exactly the campaign tools, all registered', () => {
    if (!template) throw new Error('template missing')
    const input = buildCustomAgentInput(
      answersFromChatTemplate(template, DEFAULT_CUSTOM_AGENT_ANSWERS),
      'u1',
    )
    expect(input.tools.map((t) => t.toolName)).toEqual([
      'crm_apollo_preview_campaign',
      'crm_apollo_check_duplicates',
      'crm_apollo_estimate_cost',
      'crm_apollo_propose_import',
      'crm_campaign_save_draft',
      'crm_campaign_propose_launch',
    ])
    for (const { toolName } of input.tools) {
      expect(findTool(toolName)).toBeDefined()
    }
    expect(parseAgentAvatarConfig(input.avatarConfig).ok).toBe(true)
  })

  it('has no direct-send tool and every write waits for approval', () => {
    for (const { toolName, mode } of CAMPAIGN_AGENT_TOOLS) {
      const tool = findTool(toolName)
      expect(toolName).not.toMatch(/send|whatsapp_|email_/)
      if (tool?.kind !== 'READ') expect(mode).toBe('APPROVAL')
    }
    expect(isAlwaysConfirmTool({ name: 'crm_apollo_propose_import' })).toBe(true)
    expect(isAlwaysConfirmTool({ name: 'crm_campaign_propose_launch' })).toBe(
      true,
    )
  })

  it('does not schedule anything: manual trigger, no cron', () => {
    if (!template) throw new Error('template missing')
    const input = buildCustomAgentInput(
      answersFromChatTemplate(template, DEFAULT_CUSTOM_AGENT_ANSWERS),
      'u1',
    )
    expect(input.triggerType).toBe('MANUAL')
    expect(input.cron).toBeNull()
    expect(isValidCron(CAMPAIGN_AGENT_ROUTINE_CRON, 'America/Sao_Paulo')).toBe(
      true,
    )
    expect(CAMPAIGN_AGENT_INSTRUCTIONS).toContain(
      `agent_set_routine com cron "${CAMPAIGN_AGENT_ROUTINE_CRON}". A rotina nasce PAUSADA`,
    )
    expect(CAMPAIGN_AGENT_INSTRUCTIONS).toContain('Só passe enabled true se')
  })

  it('keeps the fixed rules in the instructions', () => {
    const text = CAMPAIGN_AGENT_INSTRUCTIONS
    for (const tool of CAMPAIGN_AGENT_TOOLS) expect(text).toContain(tool.toolName)
    expect(text).toContain('Nunca descreva uma proposta')
    expect(text).toContain('Nunca invente ids')
    expect(text).toContain('Nunca diga "confirme na tela" sem chamá-la')
    expect(text).toContain('Nunca preencha remetente nem base legal')
    expect(text).toContain('ask_user_choice')
    expect(text).toContain(
      'whatsapp_connection só se o canal for WHATSAPP',
    )
    expect(text).toContain('sem ter chamado a ferramenta correspondente neste turno')
    expect(text).toContain('Nunca envie nada por conta própria')
    expect(text).toContain('ESTIMATIVA')
    expect(text).toContain('sem nomes, e-mails ou telefones')
    expect(text.length).toBeLessThan(20_000)
  })

  it('leaves plain templates without tools', () => {
    for (const t of CHAT_AGENT_TEMPLATES.filter((x) => x.id !== 'campaigns')) {
      expect(
        answersFromChatTemplate(t, DEFAULT_CUSTOM_AGENT_ANSWERS).tools,
      ).toEqual([])
    }
  })
})
