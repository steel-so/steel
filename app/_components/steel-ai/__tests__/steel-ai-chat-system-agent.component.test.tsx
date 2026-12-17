import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { fetchBody, mockFetch } from '@/src/__tests__/component-utils'
import type { SteelAgentDTO } from '@/types/steel-agent'
import { SteelAiChat } from '../steel-ai-chat'
import { steelAiStartersFor } from '../steel-ai-starters'
import { SteelAiSystemAgentSettings } from '../steel-ai-system-agent-settings'
import {
  capabilities,
  conversation,
  renderSteelAi,
  sseResponse,
} from './steel-ai-test-utils'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/acme/ai/c1',
}))

const SYSTEM = {
  id: 'sys',
  name: 'Steel AI',
  description: null,
  instructions: 'Assistente padrão.',
  mode: 'CHAT',
  enabled: true,
  isSystem: true,
  modelKey: null,
  avatarConfig: null,
  updatedAt: '2026-12-17T00:00:00.000Z',
} as unknown as SteelAgentDTO

describe('empty conversation of an agent', () => {
  it('shows the starters and sends the picked one', async () => {
    const spy = mockFetch([
      { match: '/ai/capabilities', data: capabilities() },
      {
        method: 'POST',
        match: /\/conversations\/c1\/messages$/,
        handler: () => sseResponse([]),
      },
      { match: /\/conversations\/c1\/messages$/, data: [] },
      {
        match: /\/conversations\/c1$/,
        data: conversation({ agentId: 'sys' }),
      },
      { match: /\/workspaces\/ws_1\/agents\/sys$/, data: SYSTEM },
    ])
    renderSteelAi(<SteelAiChat conversationId='c1' />)

    expect(await screen.findByText('Sugestões')).toBeTruthy()
    const [starter] = steelAiStartersFor(capabilities().modules, true)
    fireEvent.click(
      screen.getByRole('button', { name: new RegExp(starter.label) }),
    )
    await waitFor(() =>
      expect(fetchBody(spy, /\/conversations\/c1\/messages$/)?.content).toBe(
        starter.prompt,
      ),
    )
  })
})

describe('<SteelAiSystemAgentSettings />', () => {
  it('saves only the avatar and the model of the system agent', async () => {
    const spy = mockFetch([
      { match: '/ai/capabilities', data: capabilities() },
      {
        method: 'PATCH',
        match: /\/workspaces\/ws_1\/agents\/sys$/,
        data: {
          ...SYSTEM,
          modelKey: 'anthropic:claude-sonnet-5',
          version: null,
        },
      },
      { match: /\/workspaces\/ws_1\/agents/, data: [] },
    ])
    renderSteelAi(
      <SteelAiSystemAgentSettings workspaceId='ws_1' agent={SYSTEM} />,
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Configurar o Steel AI' }),
    )
    fireEvent.click(await screen.findByRole('button', { name: /^Modelo:/ }))
    fireEvent.click(await screen.findByText('Claude Sonnet 5'))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() =>
      expect(fetchBody(spy, /agents\/sys$/, 'PATCH')).toBeTruthy(),
    )
    const body = fetchBody(spy, /agents\/sys$/, 'PATCH')
    expect(Object.keys(body).sort()).toEqual(['avatarConfig', 'modelKey'])
    expect(body.modelKey).toBe('anthropic:claude-sonnet-5')
  })
})
