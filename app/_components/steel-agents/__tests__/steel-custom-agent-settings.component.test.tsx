import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import type { SteelAgentDTO } from '@/types/steel-agent'
import {
  resolveAgentPanelStart,
  SteelCustomAgentSettings,
} from '../steel-custom-agent-settings'

vi.mock('@/lib/notify', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))
vi.mock('../steel-agent-memories', () => ({
  SteelAgentMemories: ({ agentId }: { agentId: string }) => (
    <p>memorias-do-agente {agentId}</p>
  ),
}))
vi.mock('../steel-agent-skills-dialog', () => ({
  SteelAgentSkillsDialog: ({ open }: { open: boolean }) =>
    open ? <div role='dialog'>modal-habilidades</div> : null,
}))
vi.mock('@/app/_components/steel-ai-skills/steel-ai-skills-page', () => ({
  SteelAiSkillsPage: ({ agentId }: { agentId?: string }) => (
    <p>comandos-do-agente {agentId}</p>
  ),
}))

const agent = {
  id: 'ag1',
  name: 'Atendente',
  description: null,
  instructions: 'Atenda bem.\nSeja breve.',
  mode: 'CHAT',
  modelKey: null,
  chatMode: null,
  reasoningEffort: null,
  avatarConfig: { color: 'blue' },
  isSystem: false,
  tools: [{ toolName: 'ws_overview', mode: 'APPROVAL' }],
  updatedAt: '2026-01-01T00:00:00.000Z',
} as unknown as SteelAgentDTO

function renderSettings(
  initialTab?: string,
  over: Partial<SteelAgentDTO> = {},
  canEdit = true,
) {
  const spy = mockFetch([
    {
      match: /\/ai\/capabilities/,
      data: {
        modelKey: null,
        models: [],
        agentModeEnabled: true,
        autopilotEnabled: true,
      },
    },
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
      agent={{ ...agent, ...over }}
      canEdit={canEdit}
      initialTab={initialTab}
      routines={<p>rotinas-existentes</p>}
    />,
  )
  return spy
}

describe('SteelCustomAgentSettings', () => {
  it('has no tabs: sections stack in one column', () => {
    renderSettings()
    expect(screen.queryByRole('tab')).toBeNull()
    for (const name of ['Visual', 'Cérebro', 'Sabe']) {
      expect(screen.getByRole('heading', { name })).toBeTruthy()
    }
    for (const name of [
      'Instruções',
      'Memórias',
      'Habilidades',
      'Comandos',
      'Rotinas',
    ]) {
      expect(screen.getByRole('button', { name: new RegExp(name) })).toBeTruthy()
    }
    expect(screen.getByLabelText('Nome')).toBeTruthy()
    expect(screen.getByLabelText('Descrição')).toBeTruthy()
  })

  it('maps links (including legacy tab names) to where the panel opens', () => {
    expect(resolveAgentPanelStart('nada')).toEqual({
      screen: 'home',
      skillsOpen: false,
    })
    expect(resolveAgentPanelStart('memory').screen).toBe('memories')
    expect(resolveAgentPanelStart('routines').screen).toBe('routines')
    expect(resolveAgentPanelStart('instructions').screen).toBe('instructions')
    expect(resolveAgentPanelStart('skills').skillsOpen).toBe(true)
  })

  it('opens the memories screen and goes back with the arrow', () => {
    renderSettings()
    fireEvent.click(screen.getByRole('button', { name: 'Memórias' }))
    expect(screen.getByText('memorias-do-agente ag1')).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Cérebro' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }))
    expect(screen.getByRole('heading', { name: 'Cérebro' })).toBeTruthy()
  })

  it('opens the routines screen from the home', () => {
    renderSettings()
    fireEvent.click(screen.getByRole('button', { name: 'Rotinas' }))
    expect(screen.getByText('rotinas-existentes')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }))
    expect(screen.queryByText('rotinas-existentes')).toBeNull()
  })

  it('opens the habilidades as a modal over the panel', () => {
    renderSettings()
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Habilidades/ }))
    expect(screen.getByRole('dialog')).toBeTruthy()
    // The panel stays behind the modal.
    expect(screen.getByRole('heading', { name: 'Cérebro' })).toBeTruthy()
  })

  it('opens the instructions screen and saves them', async () => {
    const spy = renderSettings()
    fireEvent.click(screen.getByRole('button', { name: /Instruções/ }))
    fireEvent.change(screen.getByLabelText('Instruções'), {
      target: { value: 'Novas instruções' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(fetchBody(spy, /agents\/ag1$/, 'PATCH')).toMatchObject({
        instructions: 'Novas instruções',
      }),
    )
  })

  it('saves the chat mode from the Modo dropdown', async () => {
    const spy = renderSettings()
    const select = screen.getByLabelText('Modo') as HTMLSelectElement
    await waitFor(() =>
      expect(
        (screen.getByRole('option', { name: 'Build' }) as HTMLOptionElement)
          .disabled,
      ).toBe(false),
    )
    fireEvent.change(select, { target: { value: 'AGENT' } })
    await waitFor(() =>
      expect(fetchBody(spy, /agents\/ag1$/, 'PATCH')).toEqual({
        chatMode: 'AGENT',
      }),
    )
  })

  it('offers "Padrão da conversa" and can clear the mode', async () => {
    const spy = renderSettings(undefined, { chatMode: 'AGENT' })
    fireEvent.change(screen.getByLabelText('Modo'), { target: { value: '' } })
    await waitFor(() =>
      expect(fetchBody(spy, /agents\/ag1$/, 'PATCH')).toEqual({
        chatMode: null,
      }),
    )
  })

  it('saves the name inline when the field loses focus', async () => {
    const spy = renderSettings()
    const name = screen.getByLabelText('Nome')
    fireEvent.change(name, { target: { value: 'Atendente 2' } })
    fireEvent.blur(name)
    await waitFor(() =>
      expect(fetchBody(spy, /agents\/ag1$/, 'PATCH')).toEqual({
        name: 'Atendente 2',
      }),
    )
  })

  it('does not save an empty name', () => {
    const spy = renderSettings()
    const name = screen.getByLabelText('Nome') as HTMLInputElement
    fireEvent.change(name, { target: { value: '  ' } })
    fireEvent.blur(name)
    expect(name.value).toBe('Atendente')
    expect(fetchBody(spy, /agents\/ag1$/, 'PATCH')).toBeUndefined()
  })

  it('locks every field without permission to edit', () => {
    renderSettings(undefined, {}, false)
    expect((screen.getByLabelText('Nome') as HTMLInputElement).disabled).toBe(
      true,
    )
    expect((screen.getByLabelText('Modo') as HTMLSelectElement).disabled).toBe(
      true,
    )
  })

  it('keeps only visual, model and memories for the system agent', () => {
    renderSettings(undefined, { isSystem: true })
    expect(screen.getByRole('heading', { name: 'Visual' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Cérebro' })).toBeTruthy()
    expect(screen.queryByLabelText('Nome')).toBeNull()
    expect(screen.getByRole('button', { name: /Memórias/ })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Instruções/ })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Rotinas' })).toBeNull()
  })
})
