import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import type { AiMemoryDTO, AiMemoryListDTO } from '@/types/ai-memory'
import { SteelAgentMemories } from '../steel-agent-memories'
import { SteelAgentMemoryList } from '../steel-agent-memory-list'

vi.mock('@/lib/notify', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

function memory(over: Partial<AiMemoryDTO> = {}): AiMemoryDTO {
  return {
    id: 'm1',
    scope: 'PERSONAL',
    content: 'Prefiro respostas em tópicos',
    source: 'MANUAL',
    sourceConversationId: null,
    lastUsedAt: null,
    createdAt: '2026-10-07T12:00:00.000Z',
    updatedAt: '2026-10-07T12:00:00.000Z',
    canEdit: true,
    alwaysUse: false,
    ...over,
  }
}

function list(over: Partial<AiMemoryListDTO> = {}): AiMemoryListDTO {
  return {
    memoryEnabled: true,
    canManageWorkspace: false,
    workspace: [
      memory({
        id: 'w1',
        scope: 'WORKSPACE',
        content: 'O suporte atende das 8h às 18h',
        canEdit: false,
      }),
    ],
    personal: [memory()],
    ...over,
  }
}

function setup(data = list()) {
  return mockFetch([
    { match: '/ai/memories', data },
    { method: 'POST', match: '/ai/memories', status: 201, data: memory() },
    { method: 'PATCH', match: '/ai/memories/m1', data: memory() },
    { method: 'DELETE', match: '/ai/memories/m1', data: { id: 'm1' } },
  ])
}

const render = () =>
  renderWithQuery(<SteelAgentMemories workspaceId='ws1' agentId='ag1' />)

describe('<SteelAgentMemories />', () => {
  it('lists the memories of the agent with search and "Memória nova"', async () => {
    const spy = setup()
    render()
    expect(await screen.findByText('Prefiro respostas em tópicos')).toBeTruthy()
    expect(screen.getByText('O suporte atende das 8h às 18h')).toBeTruthy()
    expect(screen.getByRole('searchbox', { name: 'Buscar memórias' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Memória nova' })).toBeTruthy()
    expect(String(spy.mock.calls[0][0])).toContain('agentId=ag1')
  })

  it('searches through the API', async () => {
    const spy = setup()
    render()
    await screen.findByText('Prefiro respostas em tópicos')
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar memórias' }), {
      target: { value: 'tópicos' },
    })
    await waitFor(() =>
      expect(
        spy.mock.calls.some(([url]) => String(url).includes('q=t%C3%B3picos')),
      ).toBe(true),
    )
  })

  it('creates a personal memory for the agent', async () => {
    const spy = setup()
    render()
    fireEvent.click(await screen.findByRole('button', { name: 'Memória nova' }))
    fireEvent.change(screen.getByLabelText('Nova memória'), {
      target: { value: 'Responder em português' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(fetchBody(spy, '/ai/memories', 'POST')).toEqual({
        scope: 'PERSONAL',
        content: 'Responder em português',
        agentId: 'ag1',
      }),
    )
  })

  it('lets admins pick the workspace scope', async () => {
    setup(list({ canManageWorkspace: true }))
    render()
    fireEvent.click(await screen.findByRole('button', { name: 'Memória nova' }))
    expect(screen.getByRole('combobox', { name: /Vale para/ })).toBeTruthy()
  })

  it('hides "Memória nova" while memory is off in the workspace', async () => {
    setup(list({ memoryEnabled: false }))
    render()
    expect(await screen.findByText(/A memória está desligada/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Memória nova' })).toBeNull()
  })

  it('edits a memory when the row opens', async () => {
    const spy = setup()
    render()
    fireEvent.click(await screen.findByText('Prefiro respostas em tópicos'))
    fireEvent.change(screen.getByLabelText('Editar memória'), {
      target: { value: 'Prefiro tabelas' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(fetchBody(spy, '/ai/memories/m1', 'PATCH')).toEqual({
        content: 'Prefiro tabelas',
      }),
    )
  })

  it('does not offer editing of a memory the user cannot change', async () => {
    setup()
    render()
    fireEvent.click(await screen.findByText('O suporte atende das 8h às 18h'))
    expect(screen.queryByLabelText('Editar memória')).toBeNull()
    expect(screen.getByText(/Só quem criou/)).toBeTruthy()
  })
})

describe('<SteelAgentMemoryList />', () => {
  it('renders headed groups and skips empty ones', () => {
    renderWithQuery(
      <SteelAgentMemoryList
        workspaceId='ws1'
        emptyText='vazio'
        groups={[
          { id: 'always', title: 'Sempre usadas', items: [memory()] },
          { id: 'relevant', title: 'Usadas quando relevantes', items: [] },
        ]}
      />,
    )
    expect(screen.getByRole('heading', { name: 'Sempre usadas' })).toBeTruthy()
    expect(screen.queryByText('Usadas quando relevantes')).toBeNull()
  })

  it('shows the empty text without items', () => {
    renderWithQuery(
      <SteelAgentMemoryList workspaceId='ws1' emptyText='vazio' groups={[]} />,
    )
    expect(screen.getByText('vazio')).toBeTruthy()
  })
})
