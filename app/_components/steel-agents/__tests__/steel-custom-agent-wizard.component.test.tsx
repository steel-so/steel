import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import { SteelCustomAgentWizard } from '../steel-custom-agent-wizard'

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

afterEach(() => push.mockClear())

function routes() {
  return mockFetch([
    {
      match: /\/ai\/capabilities/,
      data: { modelKey: null, models: [] },
    },
    {
      method: 'POST',
      match: /\/workspaces\/ws1\/agents$/,
      data: { id: 'ag1', name: 'Atendente' },
    },
  ])
}

function renderWizard() {
  return renderWithQuery(
    <SteelCustomAgentWizard
      open
      onOpenChange={vi.fn()}
      workspaceId='ws1'
      slug='acme'
      ownerId='u1'
    />,
  )
}

describe('<SteelCustomAgentWizard />', () => {
  it('blocks the first step until name and instructions are filled', () => {
    routes()
    renderWizard()
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(screen.getByText('Dê um nome ao agente.')).toBeTruthy()
    expect(screen.getByText('Passo 1 de 4: Identidade.', { exact: false }))
  })

  it('creates a chat-only agent and opens it', async () => {
    const spy = routes()
    renderWizard()
    fireEvent.change(screen.getByLabelText('Nome'), {
      target: { value: 'Atendente' },
    })
    fireEvent.change(screen.getByLabelText('Instruções'), {
      target: { value: 'Responda com cordialidade.' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Rosa' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Criar agente' }))

    await waitFor(() =>
      expect(push).toHaveBeenCalledWith('/acme/ai?agent=ag1&config=1'),
    )
    expect(fetchBody(spy, '/workspaces/ws1/agents')).toEqual(
      expect.objectContaining({
        name: 'Atendente',
        mode: 'CHAT',
        triggerType: 'MANUAL',
        avatarConfig: { color: 'rose' },
        ownerId: 'u1',
      }),
    )
  })

  it('creates an agent from a ready-made template', async () => {
    const spy = routes()
    renderWizard()
    fireEvent.click(screen.getByRole('button', { name: /Atendente de suporte/ }))
    expect((screen.getByLabelText('Nome') as HTMLInputElement).value).toBe(
      'Atendente de suporte',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Criar agente' }))

    await waitFor(() =>
      expect(push).toHaveBeenCalledWith('/acme/ai?agent=ag1&config=1'),
    )
    const body = fetchBody(spy, '/workspaces/ws1/agents') as {
      name: string
      mode: string
      avatarConfig: { color: string; definition: { id: string } }
    }
    expect(body.name).toBe('Atendente de suporte')
    expect(body.mode).toBe('CHAT')
    expect(body.avatarConfig.color).toBe('blue')
    expect(body.avatarConfig.definition.id).toBe('chat')
  })
})
