import { describe, expect, it } from 'vitest'
import { buildSteelAiSystemPrompt } from '../ai/steel-ai-prompt'

const base = {
  userName: 'Ana',
  workspaceName: 'Acme',
  now: new Date('2026-10-06T12:00:00Z'),
  timezone: 'America/Sao_Paulo',
  modules: ['CRM' as const],
  mode: 'EXPLORE' as const,
}

describe('Ask prompt: how to reach Build', () => {
  it('points to the selector in the Steel AI system chat', () => {
    const prompt = buildSteelAiSystemPrompt(base)
    expect(prompt).toContain('Mude para Build no seletor')
    expect(prompt).toContain('Ajustes > Steel IA')
  })

  it('does not mention a selector for a custom agent', () => {
    const prompt = buildSteelAiSystemPrompt({ ...base, modeSelector: false })
    expect(prompt).not.toContain('Mude para Build no seletor')
    expect(prompt).toContain('configurações dele')
  })
})

describe('Apollo prompt: phone filter', () => {
  it('tells the model the search cannot filter by phone', () => {
    const prompt = buildSteelAiSystemPrompt(base)
    expect(prompt).toContain('A busca não filtra por telefone')
  })
})
