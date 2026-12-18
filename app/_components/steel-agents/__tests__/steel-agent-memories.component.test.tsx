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
    { method: 'PATCH', match: '/ai/memories/a0', data: memory() },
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

const LIMIT_MESSAGE =
  'Limite de 10 memórias sempre usadas por agente atingido'

function alwaysList(count: number) {
  return list({
    workspace: [],
    personal: [
      memory({ id: 'm1', content: 'Comum' }),
      ...Array.from({ length: count }, (_, index) =>
        memory({
          id: `a${index}`,
          content: `Sempre ${index}`,
          alwaysUse: true,
        }),
      ),
    ],
  })
}

describe('<SteelAgentMemories /> always-use memories', () => {
  it('groups memories and shows the n/10 counter', async () => {
    setup(alwaysList(2))
    render()
    expect(
      await screen.findByRole('heading', { name: /Sempre usadas/ }),
    ).toBeTruthy()
    expect(screen.getByText('2/10')).toBeTruthy()
    expect(screen.getByText('2 de 10 sempre usadas')).toBeTruthy()
    expect(screen.getAllByTestId('always-use-badge')).toHaveLength(2)
    expect(
      screen.getByRole('heading', { name: 'Usadas quando relevantes' }),
    ).toBeTruthy()
    expect(screen.getByText('Sempre 0')).toBeTruthy()
    expect(screen.getByText('Comum')).toBeTruthy()
  })

  it('sends alwaysUse from the quick toggle', async () => {
    const spy = setup()
    render()
    fireEvent.click(
      await screen.findByRole('switch', {
        name: 'Sempre usada: Prefiro respostas em tópicos',
      }),
    )
    await waitFor(() =>
      expect(fetchBody(spy, '/ai/memories/m1', 'PATCH')).toEqual({
        alwaysUse: true,
      }),
    )
  })

  it('turns an always-used memory off', async () => {
    const spy = setup(alwaysList(1))
    render()
    fireEvent.click(
      await screen.findByRole('switch', { name: 'Sempre usada: Sempre 0' }),
    )
    await waitFor(() =>
      expect(fetchBody(spy, '/ai/memories/a0', 'PATCH')).toEqual({
        alwaysUse: false,
      }),
    )
  })

  it('hides the toggle when the user cannot edit the memory', async () => {
    setup()
    render()
    await screen.findByText('O suporte atende das 8h às 18h')
    expect(
      screen.queryByRole('switch', {
        name: 'Sempre usada: O suporte atende das 8h às 18h',
      }),
    ).toBeNull()
    expect(screen.getAllByRole('switch')).toHaveLength(1)
  })

  it('shows the server 409 message inline', async () => {
    mockFetch([
      { match: '/ai/memories', data: list() },
      {
        method: 'PATCH',
        match: '/ai/memories/m1',
        status: 409,
        error: LIMIT_MESSAGE,
      },
    ])
    render()
    fireEvent.click(
      await screen.findByRole('switch', {
        name: 'Sempre usada: Prefiro respostas em tópicos',
      }),
    )
    expect(await screen.findByText(LIMIT_MESSAGE)).toBeTruthy()
    // Reverted: the switch still reflects the server state (off).
    expect(
      screen
        .getByRole('switch', {
          name: 'Sempre usada: Prefiro respostas em tópicos',
        })
        .getAttribute('aria-checked'),
    ).toBe('false')
  })

  it('disables turning on more at the limit', async () => {
    setup(alwaysList(10))
    render()
    const toggle = await screen.findByRole('switch', {
      name: 'Sempre usada: Comum',
    })
    expect(toggle.hasAttribute('disabled') || toggle.getAttribute('aria-disabled') === 'true').toBe(true)
    expect(screen.getByText('10/10')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Memória nova' }))
    expect(screen.getByText(/Limite de 10 memórias sempre usadas atingido/)).toBeTruthy()
  })

  it('creates a memory marked as always used', async () => {
    const spy = setup()
    render()
    fireEvent.click(await screen.findByRole('button', { name: 'Memória nova' }))
    fireEvent.change(screen.getByLabelText('Nova memória'), {
      target: { value: 'Sempre cumprimentar' },
    })
    fireEvent.click(screen.getByRole('switch', { name: 'Sempre usada' }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(fetchBody(spy, '/ai/memories', 'POST')).toEqual({
        scope: 'PERSONAL',
        content: 'Sempre cumprimentar',
        alwaysUse: true,
        agentId: 'ag1',
      }),
    )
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
