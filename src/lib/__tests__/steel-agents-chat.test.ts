import { describe, expect, it } from 'vitest'
import {
  agentAcceptsChat,
  agentPromptSection,
  agentToolAllowlist,
} from '@/src/lib/steel-agents/chat'

const agent = {
  name: 'Ana do Suporte',
  description: 'Responde dúvidas de chamados',
  instructions: '  Sempre responda em tópicos.  ',
  tools: [{ toolName: 'sd_list_tickets' }, { toolName: 'crm_list_leads' }],
}

describe('steel agent chat helpers', () => {
  it('accepts chat only for CHAT and BOTH agents', () => {
    expect(agentAcceptsChat('CHAT')).toBe(true)
    expect(agentAcceptsChat('BOTH')).toBe(true)
    expect(agentAcceptsChat('AUTONOMOUS')).toBe(false)
  })

  it('builds the prompt section with name, description and instructions', () => {
    const section = agentPromptSection(agent)
    expect(section).toContain('"Ana do Suporte"')
    expect(section).toContain('Descrição do agente: Responde dúvidas de chamados')
    expect(section).toContain('Sempre responda em tópicos.')
  })

  it('keeps the list-vs-campaign rule after campaign-minded instructions', () => {
    const section = agentPromptSection({
      ...agent,
      instructions: 'Você cuida das campanhas de prospecção da equipe.',
    })
    expect(section).toContain('campanhas de prospecção')
    expect(section).toContain('crm_apollo_preview_campaign')
    expect(section.indexOf('crm_apollo_preview_campaign')).toBeGreaterThan(
      section.indexOf('campanhas de prospecção'),
    )
  })

  it('omits the description line when the agent has none', () => {
    expect(agentPromptSection({ ...agent, description: null })).not.toContain(
      'Descrição do agente',
    )
  })

  it('limits chat tools to the ones allowed to the agent', () => {
    const allowed = agentToolAllowlist(agent)
    expect(allowed.has('sd_list_tickets')).toBe(true)
    expect(allowed.has('sd_create_ticket')).toBe(false)
    expect(agentToolAllowlist({ ...agent, tools: [] }).size).toBe(0)
  })
})
