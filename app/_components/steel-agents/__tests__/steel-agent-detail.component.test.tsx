import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { mockFetch } from '@/src/__tests__/component-utils'
import {
  renderSteelAi,
  withSteelAi,
} from '../../steel-ai/__tests__/steel-ai-test-utils'
import { SteelAgentDetail } from '../steel-agent-detail'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/acme/ai/agentes/ag1',
}))
vi.mock('@/lib/notify', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

function agent(id: string, name: string) {
  return {
    id,
    name,
    description: null,
    instructions: '',
    mode: 'AUTONOMOUS',
    enabled: true,
    triggerType: 'MANUAL',
    cron: null,
    eventKey: null,
    timezone: 'America/Sao_Paulo',
    nextRunAt: null,
    owner: { id: 'u1', name: 'Ana' },
    avatarConfig: null,
    modelKey: null,
    updatedAt: '2026-01-01T00:00:00.000Z',
  }
}

function setup() {
  mockFetch([
    { match: /\/agents\/ag1$/, data: agent('ag1', 'Triagem') },
    { match: /\/agents\/ag2$/, data: agent('ag2', 'Funil') },
    {
      match: /\/agents\/ag3$/,
      data: { ...agent('ag3', 'Steel AI'), isSystem: true },
    },
    { match: /\/agents\/catalog$/, data: { canManage: true, events: [] } },
    { match: /\/agents\/ag\d\/runs/, data: [] },
    {
      match: /\/agents\/governance\?/,
      data: { killSwitch: { active: false } },
    },
  ])
}

function detail(agentId: string) {
  return (
    <SteelAgentDetail
      workspaceId='ws_1'
      slug='acme'
      agentId={agentId}
      currentUserId='u1'
      fromTemplate
    />
  )
}

describe('<SteelAgentDetail />', () => {
  it('starts over when another agent opens (nudge dismissed on the first)', async () => {
    setup()
    const view = renderSteelAi(detail('ag1'))
    expect(
      await screen.findByRole('heading', { name: 'Triagem' }),
    ).toBeTruthy()
    expect(screen.getByRole('note')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Dispensar aviso' }))
    expect(screen.queryByRole('note')).toBeNull()

    // Same component instance, other agent: no state of ag1 may survive.
    view.rerender(withSteelAi(detail('ag2')))
    expect(await screen.findByRole('heading', { name: 'Funil' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Triagem' })).toBeNull()
    expect(screen.getByRole('note')).toBeTruthy()
  })

  it('puts the active/paused switch next to the name', async () => {
    setup()
    renderSteelAi(detail('ag1'))
    await screen.findByRole('heading', { name: 'Triagem' })
    expect(screen.getByRole('switch', { name: 'Pausar agente' })).toBeTruthy()
  })

  it('hides the status switch for the system agent', async () => {
    setup()
    renderSteelAi(detail('ag3'))
    await screen.findByRole('heading', { name: 'Steel AI' })
    expect(screen.queryByRole('switch')).toBeNull()
    expect(screen.getByText('Ativo')).toBeTruthy()
  })

  it('offers no test, run or delete for the system agent', async () => {
    setup()
    renderSteelAi(detail('ag3'))
    await screen.findByRole('heading', { name: 'Steel AI' })
    expect(screen.queryByRole('button', { name: 'Testar agente' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Executar agora' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Excluir agente' })).toBeNull()
  })

  it('keeps test, run and delete for a regular agent', async () => {
    setup()
    renderSteelAi(detail('ag1'))
    await screen.findByRole('heading', { name: 'Triagem' })
    expect(screen.getByRole('button', { name: 'Executar agora' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Excluir agente' })).toBeTruthy()
  })

  it.each([
    [true, true],
    [false, false],
  ])(
    'shows the next run in the header only when enabled=%s',
    async (enabled, shown) => {
      mockFetch([
        {
          match: /\/agents\/ag1$/,
          data: {
            ...agent('ag1', 'Triagem'),
            enabled,
            triggerType: 'SCHEDULE',
            cron: '0 8 * * 1-5',
            nextRunAt: '2026-01-05T11:00:00.000Z',
          },
        },
        { match: /\/agents\/catalog$/, data: { canManage: true, events: [] } },
        { match: /\/agents\/ag\d\/runs/, data: [] },
      ])
      renderSteelAi(detail('ag1'))
      expect(
        await screen.findByRole('heading', { name: 'Triagem' }),
      ).toBeTruthy()
      expect(Boolean(screen.queryByText(/próxima:/))).toBe(shown)
    },
  )
})
