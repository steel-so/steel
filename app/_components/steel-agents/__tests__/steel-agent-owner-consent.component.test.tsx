import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchBody, mockFetch } from '@/src/__tests__/component-utils'
import { createFakeSteelAgentWithRelations } from '@/src/__tests__/factories/steel-agent.factory'
import { toSteelAgentDTO } from '@/src/mappers/steel-agent.mapper'
import { renderSteelAi } from '../../steel-ai/__tests__/steel-ai-test-utils'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/acme/ai/agentes/agent1',
  useParams: () => ({}),
}))

import { SteelAgentDetail } from '../steel-agent-detail'

const AGENT = toSteelAgentDTO(
  createFakeSteelAgentWithRelations({
    id: 'agent1',
    ownerId: 'owner1',
    ownerAcceptedAt: null,
  }),
  () => 'READ',
  true,
)

function setup(currentUserId: string) {
  const spy = mockFetch([
    {
      match: /\/agents\/agent1\/accept$/,
      method: 'POST',
      data: { ...AGENT, ownerAcceptedAt: '2026-12-29T12:00:00.000Z' },
    },
    { match: /\/agents\/agent1\/runs/, data: [] },
    {
      match: /\/agents\/catalog$/,
      data: {
        canManage: true,
        canCreate: true,
        tools: [],
        events: [],
        agentModeEnabled: true,
      },
    },
    { match: /\/agents\/agent1$/, data: AGENT },
  ])
  renderSteelAi(
    <SteelAgentDetail
      workspaceId='ws_1'
      slug='acme'
      agentId='agent1'
      currentUserId={currentUserId}
      embedded
    />,
  )
  return spy
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('<SteelAgentDetail /> owner consent', () => {
  it('lets the owner accept the agent they are reading', async () => {
    const ownerId = AGENT.owner?.id as string
    const spy = setup(ownerId)
    fireEvent.click(await screen.findByRole('button', { name: 'Aceitar' }))
    await waitFor(() =>
      expect(fetchBody(spy, '/agents/agent1/accept', 'POST')).toEqual({
        updatedAt: AGENT.updatedAt,
      }),
    )
  })

  it('tells everyone else who has to accept, and keeps run disabled', async () => {
    setup('someone-else')
    await screen.findByText(`Esperando ${AGENT.owner?.name} aceitar.`)
    expect(screen.queryByRole('button', { name: 'Aceitar' })).toBeNull()
    const run = await screen.findByRole('button', { name: 'Executar agora' })
    expect((run as HTMLButtonElement).disabled).toBe(true)
  })
})
