import { act, fireEvent, screen, waitFor } from '@testing-library/react'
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

// Set when the catalog response is returned, so "hidden" tests can wait for it.
let catalogServed = false

afterEach(() => {
  catalogServed = false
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
    {
      match: /\/agents\/catalog$/,
      handler: () => {
        catalogServed = true
        return catalog(over)
      },
    },
    { match: /\/ai\/capabilities/, data: capabilities() },
    create,
  ])
}

/** Waits until the catalog response was served and React Query applied it. */
async function catalogLoaded() {
  await waitFor(() => expect(catalogServed).toBe(true))
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50))
  })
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
    renderButton()
    await catalogLoaded()
    expect(screen.queryByRole('button', { name: 'Criar agente' })).toBeNull()
  })

  it('hides the "+" from who can only edit agents', async () => {
    routes({ canManage: true, canCreate: false })
    renderButton()
    await catalogLoaded()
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
