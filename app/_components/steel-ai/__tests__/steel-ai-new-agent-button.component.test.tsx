import type { QueryClient } from '@tanstack/react-query'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import { SteelAiProvider } from '../steel-ai-context'
import { SteelAiNewAgentButton } from '../steel-ai-new-agent-button'
import { capabilities } from './steel-ai-test-utils'

const push = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
}))
const notify = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  warning: vi.fn(),
}))
vi.mock('@/lib/notify', () => ({ notify }))

afterEach(() => {
  push.mockClear()
  notify.success.mockClear()
  notify.error.mockClear()
})

function catalog(over: { canManage?: boolean; canCreate?: boolean }) {
  return {
    tools: [],
    events: [],
    agentModeEnabled: true,
    canManage: false,
    canCreate: false,
    autoRestricted: false,
    autoAllowedTools: null,
    ...over,
  }
}

function renderButton() {
  return renderWithQuery(
    <SteelAiProvider
      value={{
        workspaceId: 'ws1',
        slug: 'acme',
        firstName: 'Ana',
        userId: 'u1',
      }}
    >
      <SteelAiNewAgentButton />
    </SteelAiProvider>,
  )
}

function routes(
  over: { canManage?: boolean; canCreate?: boolean },
  create: Parameters<typeof mockFetch>[0][number] = {
    method: 'POST',
    match: /\/workspaces\/ws1\/agents$/,
    data: { id: 'ag1', name: 'Atendente' },
  },
) {
  return mockFetch([
    { match: /\/agents\/catalog$/, data: catalog(over) },
    { match: /\/ai\/capabilities/, data: capabilities() },
    create,
  ])
}

/** Waits until the catalog query succeeded, so its data is applied. */
async function catalogLoaded(client: QueryClient) {
  await waitFor(() =>
    expect(
      client
        .getQueryCache()
        .findAll()
        .some(
          (query) =>
            query.queryKey.includes('catalog') &&
            query.state.status === 'success',
        ),
    ).toBe(true),
  )
}

async function openModal() {
  fireEvent.click(await screen.findByRole('button', { name: 'Criar agente' }))
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Novo agente' }))
  return screen.findByRole('dialog')
}

function fill() {
  fireEvent.change(screen.getByLabelText('Nome'), {
    target: { value: 'Atendente' },
  })
  fireEvent.change(
    screen.getByLabelText('Com o que este agente deve ajudar?'),
    { target: { value: 'Responder clientes com clareza.' } },
  )
}

describe('<SteelAiNewAgentButton />', () => {
  it('shows the "+" to who may create agents', async () => {
    routes({ canCreate: true })
    renderButton()
    expect(
      await screen.findByRole('button', { name: 'Criar agente' }),
    ).toBeTruthy()
  })

  it('hides the "+" from who may not create agents', async () => {
    routes({})
    const { client } = renderButton()
    await catalogLoaded(client)
    expect(screen.queryByRole('button', { name: 'Criar agente' })).toBeNull()
  })

  it('hides the "+" from who can only edit agents', async () => {
    routes({ canManage: true, canCreate: false })
    const { client } = renderButton()
    await catalogLoaded(client)
    expect(screen.queryByRole('button', { name: 'Criar agente' })).toBeNull()
  })

  it('opens the modal from the "Novo agente" menu item', async () => {
    routes({ canCreate: true })
    renderButton()
    await openModal()
    expect(screen.getByRole('button', { name: 'Criar o agente' })).toBeTruthy()
  })

  it('asks for name and instructions before creating', async () => {
    const spy = routes({ canCreate: true })
    renderButton()
    await openModal()
    fireEvent.click(screen.getByRole('button', { name: 'Criar o agente' }))
    expect(screen.getByText('Dê um nome ao agente.')).toBeTruthy()
    expect(fetchBody(spy, /\/workspaces\/ws1\/agents$/)).toBeUndefined()
  })

  it('creates a chat agent and opens its chat', async () => {
    const spy = routes({ canCreate: true })
    renderButton()
    await openModal()
    fill()
    fireEvent.click(screen.getByRole('button', { name: 'Criar o agente' }))
    await waitFor(() => expect(push).toHaveBeenCalledWith('/acme/ai?agent=ag1'))
    const body = fetchBody(spy, /\/workspaces\/ws1\/agents$/)
    expect(body).toMatchObject({
      name: 'Atendente',
      mode: 'CHAT',
      triggerType: 'MANUAL',
      ownerId: 'u1',
    })
    expect(body.avatarConfig.color).toBeTruthy()
  })

  it('shows the plan limit message instead of failing', async () => {
    const message =
      'O plano do workspace permite até 3 agentes personalizados. Remova um agente.'
    routes(
      { canCreate: true },
      {
        method: 'POST',
        match: /\/workspaces\/ws1\/agents$/,
        handler: () =>
          new Response(
            JSON.stringify({
              success: false,
              statusCode: 403,
              message,
              error: { code: 'STEEL_AGENT_LIMIT_REACHED' },
            }),
            { status: 403, headers: { 'content-type': 'application/json' } },
          ),
      },
    )
    renderButton()
    await openModal()
    fill()
    fireEvent.click(screen.getByRole('button', { name: 'Criar o agente' }))
    expect(await screen.findByText(message)).toBeTruthy()
    expect(push).not.toHaveBeenCalled()
    expect(notify.error).not.toHaveBeenCalled()
  })
})
