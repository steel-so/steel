import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { WorkspacePermissionsProvider } from '@/app/_components/workspace/workspace-permissions'
import {
  type FetchRoute,
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import type { WhatsAppTeamDTO } from '@/types/whatsapp-team'
import { WhatsappTeamsPage } from '../whatsapp-teams-page'

vi.setConfig({ testTimeout: 20_000 })

const notify = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('@/lib/notify', () => ({ notify }))

const API = '/api/workspaces/ws_1/whatsapp'

const MEMBERS = [
  { id: 'u_1', name: 'Lia Líder', email: 'lia@x.com', image: null },
  { id: 'u_2', name: 'Ana Agente', email: 'ana@x.com', image: null },
  { id: 'u_3', name: 'Caio Costa', email: 'caio@x.com', image: null },
]

const SALES: WhatsAppTeamDTO = {
  id: 'tm_sales',
  workspaceId: 'ws_1',
  name: 'Vendas',
  description: 'Leads de entrada',
  members: [
    {
      userId: 'u_1',
      name: 'Lia Líder',
      email: 'lia@x.com',
      image: null,
      role: 'LEADER',
    },
    {
      userId: 'u_2',
      name: 'Ana Agente',
      email: 'ana@x.com',
      image: null,
      role: 'AGENT',
    },
  ],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

function setup(teams: WhatsAppTeamDTO[], extra: FetchRoute[] = []) {
  return mockFetch([
    ...extra,
    { match: `${API}/assignable-members`, data: MEMBERS },
    { match: `${API}/presence`, data: [] },
    {
      match: `${API}/teams/me`,
      data: { mode: 'ALL', leadsTeamIds: [], memberTeamIds: [] },
    },
    { match: `${API}/teams`, data: teams },
  ])
}

async function pickRole(memberName: string, role: RegExp) {
  fireEvent.click(
    screen.getByRole('combobox', { name: `Papel de ${memberName} na equipe` }),
  )
  const option = within(await screen.findByRole('listbox')).getByRole(
    'option',
    { name: role },
  )
  fireEvent.pointerDown(option)
  fireEvent.click(option)
}

describe('<WhatsappTeamsPage /> presence', () => {
  it('shows presence to a team leader who is not an admin', async () => {
    setup(
      [SALES],
      [
        {
          match: `${API}/teams/me`,
          data: {
            mode: 'SCOPED',
            leadsTeamIds: ['tm_sales'],
            memberTeamIds: [],
          },
        },
        {
          match: `${API}/presence`,
          data: [{ userId: 'u_2', status: 'AWAY', updatedAt: null }],
        },
      ],
    )
    renderWithQuery(
      <WorkspacePermissionsProvider
        value={{ isPrivileged: false, permissions: null }}
      >
        <WhatsappTeamsPage workspaceId='ws_1' />
      </WorkspacePermissionsProvider>,
    )

    await screen.findByText('Vendas')
    await waitFor(() => expect(screen.getAllByRole('img').length).toBe(2))
  })

  it('shows no presence to a plain member', async () => {
    const fetchSpy = setup([SALES])
    renderWithQuery(
      <WorkspacePermissionsProvider
        value={{ isPrivileged: false, permissions: null }}
      >
        <WhatsappTeamsPage workspaceId='ws_1' />
      </WorkspacePermissionsProvider>,
    )

    await screen.findByText('Vendas')
    expect(screen.queryAllByRole('img')).toHaveLength(0)
    expect(
      fetchSpy.mock.calls.some(([url]) => String(url).includes('/presence')),
    ).toBe(false)
  })
})

describe('<WhatsappTeamsPage />', () => {
  it('searches members and edits a team', async () => {
    const fetchSpy = setup(
      [SALES],
      [{ method: 'PATCH', match: `${API}/teams/tm_sales`, data: SALES }],
    )
    renderWithQuery(<WhatsappTeamsPage workspaceId='ws_1' />)

    fireEvent.click(await screen.findByRole('button', { name: /Editar/ }))
    expect((screen.getByLabelText('Nome') as HTMLInputElement).value).toBe(
      'Vendas',
    )
    expect(await screen.findByText('2 na equipe')).toBeTruthy()

    fireEvent.change(screen.getByLabelText('Buscar membro'), {
      target: { value: 'caio' },
    })
    await waitFor(() => expect(screen.queryByText('ana@x.com')).toBeNull())
    await pickRole('Caio Costa', /^Agente$/)
    fireEvent.change(screen.getByLabelText('Buscar membro'), {
      target: { value: 'ninguém' },
    })
    expect(screen.getByText('Nenhum membro encontrado')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Descrição (opcional)'), {
      target: { value: '' },
    })

    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(fetchBody(fetchSpy, `${API}/teams/tm_sales`, 'PATCH')).toEqual({
        name: 'Vendas',
        description: null,
        members: [
          { userId: 'u_1', role: 'LEADER' },
          { userId: 'u_2', role: 'AGENT' },
          { userId: 'u_3', role: 'AGENT' },
        ],
      }),
    )
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Equipe atualizada'),
    )
  })

  it('is read-only for members', async () => {
    setup([SALES])
    renderWithQuery(
      <WorkspacePermissionsProvider
        value={{ isPrivileged: false, permissions: null }}
      >
        <WhatsappTeamsPage workspaceId='ws_1' />
      </WorkspacePermissionsProvider>,
    )
    expect(await screen.findByText('Vendas')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Nova equipe' })).toBeNull()
    expect(screen.queryByRole('button', { name: /Editar/ })).toBeNull()
  })
})
