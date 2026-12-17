import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import type { SteelAgentDTO } from '@/types/steel-agent'
import {
  resolveCustomAgentTab,
  SteelCustomAgentSettings,
} from '../steel-custom-agent-settings'

vi.mock('@/lib/notify', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))
vi.mock('@/app/_components/steel-ai-memory/steel-ai-memory-page', () => ({
  SteelAiMemoryPage: ({ agentId }: { agentId?: string }) => (
    <p>memoria-do-agente {agentId}</p>
  ),
}))
vi.mock('@/app/_components/steel-ai-skills/steel-ai-skills-page', () => ({
  SteelAiSkillsPage: ({ agentId }: { agentId?: string }) => (
    <p>habilidades-do-agente {agentId}</p>
  ),
}))

const agent = {
  id: 'ag1',
  name: 'Atendente',
  description: null,
  instructions: 'Atenda bem.',
  mode: 'CHAT',
  modelKey: null,
  chatMode: null,
  reasoningEffort: null,
  avatarConfig: { color: 'blue' },
  updatedAt: '2026-01-01T00:00:00.000Z',
} as unknown as SteelAgentDTO

function renderSettings(initialTab?: string) {
  const spy = mockFetch([
    { match: /\/ai\/capabilities/, data: {
        modelKey: null,
        models: [],
        agentModeEnabled: true,
        autopilotEnabled: true,
      } },
    {
      method: 'PATCH',
      match: /\/workspaces\/ws1\/agents\/ag1$/,
      data: { ...agent, version: null },
    },
  ])
  renderWithQuery(
    <SteelCustomAgentSettings
      workspaceId='ws1'
      slug='acme'
      agent={agent}
      canEdit
      initialTab={initialTab}
      routines={<p>rotinas-existentes</p>}
    />,
  )
  return spy
}

describe('SteelCustomAgentSettings', () => {
  it('shows the eight tabs', () => {
    renderSettings()
    for (const name of [
      'Visual',
      'Identidade',
      'Cérebro',
      'Instruções',
      'Faz',
      'Memória',
      'Habilidades',
      'Rotinas',
    ]) {
      expect(screen.getByRole('tab', { name })).toBeTruthy()
    }
  })

  it('falls back to the first tab for an unknown one', () => {
    expect(resolveCustomAgentTab('nada')).toBe('visual')
    expect(resolveCustomAgentTab('memory')).toBe('memory')
  })

  it('embeds memory and skills filtered by this agent', () => {
    renderSettings('memory')
    expect(screen.getByText('memoria-do-agente ag1')).toBeTruthy()
  })

  it('saves the default chat mode from the "Faz" tab', async () => {
    const spy = renderSettings('does')
    await waitFor(() =>
      expect(
        (screen.getByLabelText(/Build/) as HTMLInputElement).disabled,
      ).toBe(false),
    )
    fireEvent.click(screen.getByLabelText(/Build/))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(fetchBody(spy, /agents\/ag1$/, 'PATCH')).toMatchObject({
        chatMode: 'AGENT',
      }),
    )
  })

  it('shows "Padrão da conversa" when the agent has no chat mode and can clear it', async () => {
    renderSettings('does')
    const unset = screen.getByLabelText(/Padrão da conversa/) as HTMLInputElement
    expect(unset.checked).toBe(true)
    await waitFor(() =>
      expect(
        (screen.getByLabelText(/Build/) as HTMLInputElement).disabled,
      ).toBe(false),
    )
    fireEvent.click(screen.getByLabelText(/Build/))
    fireEvent.click(screen.getByLabelText(/Padrão da conversa/))
    expect(
      (screen.getByRole('button', { name: 'Salvar' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true)
  })

  it('saves the new name', async () => {
    const spy = renderSettings('identity')
    fireEvent.change(screen.getByLabelText('Nome'), {
      target: { value: 'Atendente 2' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(fetchBody(spy, /agents\/ag1$/, 'PATCH')).toMatchObject({
        name: 'Atendente 2',
      }),
    )
  })
})
