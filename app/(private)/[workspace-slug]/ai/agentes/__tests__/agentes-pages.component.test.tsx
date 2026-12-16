import type { ReactElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getAuthSession } from '@/src/lib/auth-session'
import { MembershipService } from '@/src/services/membership.service'
import AgentPage from '../[agentId]/page'
import RunPage from '../[agentId]/runs/[runId]/page'
import SimulationPage from '../[agentId]/simulations/[simulationId]/page'
import GovernancePage from '../governance/page'
import NovoPage from '../novo/page'
import AgentesPage, { metadata } from '../page'

vi.mock('next/navigation', () => ({
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect:${to}`)
  }),
  notFound: vi.fn(() => {
    throw new Error('not-found')
  }),
}))
vi.mock('@/src/lib/auth-session', () => ({ getAuthSession: vi.fn() }))
vi.mock('@/src/services/membership.service', () => ({
  MembershipService: { getByUserAndSlug: vi.fn() },
}))
vi.mock('@/app/_components/steel-agents/steel-agents-list', () => ({
  SteelAgentsList: () => null,
}))
vi.mock('@/app/_components/steel-agents/steel-agent-detail', () => ({
  SteelAgentDetail: () => null,
}))
vi.mock('@/app/_components/steel-agents/steel-agent-new', () => ({
  SteelAgentNew: () => null,
}))
vi.mock('@/app/_components/steel-agents/steel-governance', () => ({
  SteelGovernance: () => null,
}))
vi.mock('@/app/_components/steel-agents/steel-agent-run-view', () => ({
  SteelAgentRunView: () => null,
}))
vi.mock('@/app/_components/steel-agents/steel-agent-simulation-view', () => ({
  SteelAgentSimulationView: () => null,
}))

const params = {
  'workspace-slug': 'acme',
  agentId: 'ag1',
  runId: 'run1',
  simulationId: 'sim1',
}

const PAGES: {
  name: string
  render: () => Promise<ReactElement>
}[] = [
  {
    name: 'list',
    render: () => AgentesPage({ params: Promise.resolve(params) }),
  },
  {
    name: 'new',
    render: () =>
      NovoPage({
        params: Promise.resolve(params),
        searchParams: Promise.resolve({}),
      }),
  },
  {
    name: 'governance',
    render: () => GovernancePage({ params: Promise.resolve(params) }),
  },
  {
    name: 'detail',
    render: () =>
      AgentPage({
        params: Promise.resolve(params),
        searchParams: Promise.resolve({}),
      }),
  },
  {
    name: 'run',
    render: () => RunPage({ params: Promise.resolve(params) }),
  },
  {
    name: 'simulation',
    render: () => SimulationPage({ params: Promise.resolve(params) }),
  },
]

function signIn(membership: unknown = { workspaceId: 'ws_1' }) {
  vi.mocked(getAuthSession).mockResolvedValue({
    ok: true,
    value: { user: { id: 'u1' } },
  } as never)
  vi.mocked(MembershipService.getByUserAndSlug).mockResolvedValue({
    ok: true,
    value: membership,
  } as never)
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('agents pages guards', () => {
  for (const page of PAGES) {
    it(`${page.name} redirects visitors to sign in`, async () => {
      vi.mocked(getAuthSession).mockResolvedValue({ ok: false } as never)
      await expect(page.render()).rejects.toThrow('redirect:/sign-in')
    })

    it(`${page.name} is not found outside the workspace`, async () => {
      signIn(null)
      await expect(page.render()).rejects.toThrow('not-found')
      expect(MembershipService.getByUserAndSlug).toHaveBeenCalledWith(
        'u1',
        'acme',
      )
    })
  }
})

describe('agents pages', () => {
  it('lists the agents of the workspace for the signed-in user', async () => {
    signIn()
    const element = await PAGES[0].render()
    expect(element.props).toEqual({
      workspaceId: 'ws_1',
      slug: 'acme',
      currentUserId: 'u1',
    })
    expect(metadata.title).toBe('Agentes | Steel AI | Steel')
  })

  it('opens the editor, pre-filled by the first template param', async () => {
    signIn()
    const element = await NovoPage({
      params: Promise.resolve(params),
      searchParams: Promise.resolve({ template: ['t1', 't2'] }),
    })
    expect(element.props).toMatchObject({
      workspaceId: 'ws_1',
      currentUserId: 'u1',
      templateId: 't1',
    })
    const plain = (await PAGES[1].render()) as ReactElement<{
      templateId: string | null
    }>
    expect(plain.props.templateId).toBeNull()
  })

  it('opens the governance of the workspace', async () => {
    signIn()
    const element = await PAGES[2].render()
    expect(element.props).toEqual({ workspaceId: 'ws_1', slug: 'acme' })
  })

  it('opens the agent with the nudge and the tab of the link', async () => {
    signIn()
    const element = await AgentPage({
      params: Promise.resolve(params),
      searchParams: Promise.resolve({ from: 'template', tab: 'versions' }),
    })
    expect(element.props).toMatchObject({
      workspaceId: 'ws_1',
      agentId: 'ag1',
      currentUserId: 'u1',
      fromTemplate: true,
      initialTab: 'versions',
    })
    const plain = (await PAGES[3].render()) as ReactElement<
      Record<string, unknown>
    >
    expect(plain.props).toMatchObject({
      fromTemplate: false,
      initialTab: undefined,
    })
  })

  it('opens a run and a simulation of the agent', async () => {
    signIn()
    expect((await PAGES[4].render()).props).toMatchObject({
      workspaceId: 'ws_1',
      agentId: 'ag1',
      runId: 'run1',
    })
    expect((await PAGES[5].render()).props).toMatchObject({
      workspaceId: 'ws_1',
      agentId: 'ag1',
      simulationId: 'sim1',
    })
  })
})
