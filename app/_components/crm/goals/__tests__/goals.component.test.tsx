import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { WorkspacePermissionsProvider } from '@/app/_components/workspace/workspace-permissions'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import { SYSTEM_PROFILE_PERMISSIONS } from '@/src/lib/permissions'
import type { CrmGoalProgressDTO } from '@/types/crm-goal'
import { CrmGoalsBoard } from '../crm-goals-board'
import { GoalCard } from '../goal-card'
import { dateInputToIso, isoToDateInput } from '../goal-format'

const notify = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
}))
vi.mock('@/lib/notify', () => ({ notify }))

const WS = 'ws_1'

function goal(overrides: Partial<CrmGoalProgressDTO> = {}): CrmGoalProgressDTO {
  return {
    id: 'g1',
    workspaceId: WS,
    name: null,
    metric: 'PROPOSALS_SENT',
    scope: 'USER',
    ownerUserId: 'u1',
    ownerName: 'Ana Souza',
    teamId: null,
    teamName: null,
    periodicity: 'WEEKLY',
    target: 10,
    customStartsAt: null,
    customEndsAt: null,
    active: true,
    legacyQuotaId: null,
    createdById: 'u1',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    canManage: true,
    periodStart: '2026-12-07T03:00:00.000Z',
    periodEnd: '2026-12-14T03:00:00.000Z',
    achieved: 8,
    pct: 80,
    remaining: 2,
    elapsedPct: 50,
    msRemaining: 3 * 24 * 60 * 60 * 1000,
    daysRemaining: 3,
    hoursRemaining: 0,
    timeRemainingLabel: '3 dias',
    pace: 'AHEAD',
    contributors: [],
    ...overrides,
  }
}

function renderBoard(privileged: boolean, mine: CrmGoalProgressDTO[] = []) {
  const spy = mockFetch([
    { match: '/crm/goals?view=mine', data: mine },
    {
      match: '/crm/goals/teams',
      data: [{ id: 't1', name: 'Vendas', memberIds: [] }],
    },
    { match: '/crm/members', data: [{ id: 'u1', name: 'Ana Souza' }] },
    { method: 'POST', match: '/crm/goals', status: 201, data: goal() },
  ])
  renderWithQuery(
    <WorkspacePermissionsProvider
      value={{
        isPrivileged: privileged,
        permissions: privileged ? null : SYSTEM_PROFILE_PERMISSIONS.MEMBER,
      }}
    >
      <CrmGoalsBoard workspaceId={WS} />
    </WorkspacePermissionsProvider>,
  )
  return spy
}

describe('<GoalCard />', () => {
  it('shows achieved, target, pct, what is left and the time left', () => {
    render(goal())
    const card = screen.getByRole('article', {
      name: 'Meta Propostas enviadas',
    })
    expect(within(card).getByText('Semanal')).toBeTruthy()
    expect(within(card).getByText('Ana Souza')).toBeTruthy()
    expect(within(card).getByText('80%')).toBeTruthy()
    expect(within(card).getByText('3 dias')).toBeTruthy()
    expect(within(card).getByText('Adiantado')).toBeTruthy()
    const bar = within(card).getByRole('progressbar')
    expect(bar.getAttribute('aria-valuenow')).toBe('80')
  })

  it('formats money metrics in reais and lists team contributors', () => {
    render(
      goal({
        metric: 'SALES_VALUE',
        scope: 'TEAM',
        teamName: 'Vendas',
        target: 50000,
        achieved: 12500,
        pct: 25,
        remaining: 37500,
        contributors: [
          { userId: 'u1', name: 'Ana Souza', achieved: 10000 },
          { userId: 'u2', name: 'Bia Lima', achieved: 2500 },
        ],
      }),
    )
    const card = screen.getByRole('article', { name: 'Meta Valor vendido' })
    expect(card.textContent).toContain('R$')
    expect(within(card).getByText('Equipe Vendas')).toBeTruthy()
    expect(within(card).getByText('Bia Lima')).toBeTruthy()
  })

  it('caps the bar at 100% but shows the real percentage', () => {
    render(goal({ achieved: 15, pct: 150, pace: 'DONE', remaining: 0 }))
    const card = screen.getByRole('article')
    expect(within(card).getByText('150%')).toBeTruthy()
    expect(
      within(card).getByRole('progressbar').getAttribute('aria-valuenow'),
    ).toBe('100')
  })

  it('hides edit and delete when the viewer cannot manage the goal', () => {
    render(goal({ canManage: false }))
    expect(screen.queryByRole('button', { name: /Editar meta/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Excluir meta/ })).toBeNull()
  })

  function render(value: CrmGoalProgressDTO) {
    return renderWithQuery(
      <GoalCard goal={value} onEdit={vi.fn()} onDelete={vi.fn()} />,
    )
  }
})

describe('<CrmGoalsBoard />', () => {
  it('lists my goals with their progress', async () => {
    renderBoard(false, [goal()])
    expect(
      await screen.findByRole('article', { name: 'Meta Propostas enviadas' }),
    ).toBeTruthy()
  })

  it('shows the empty guidance when there are no goals', async () => {
    renderBoard(false)
    expect(await screen.findByText(/Você ainda não tem metas/)).toBeTruthy()
  })

  it('creates a personal goal for a member with the chosen target', async () => {
    const spy = renderBoard(false)
    await screen.findByText(/Você ainda não tem metas/)

    fireEvent.click(screen.getByRole('button', { name: 'Nova meta' }))
    fireEvent.change(await screen.findByLabelText('Valor da meta'), {
      target: { value: '12' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Criar meta' }))

    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Meta criada'),
    )
    expect(fetchBody(spy, '/crm/goals', 'POST')).toEqual({
      metric: 'PROPOSALS_SENT',
      scope: 'USER',
      periodicity: 'WEEKLY',
      target: 12,
    })
  })

  it('keeps the create button disabled until the target is positive', async () => {
    renderBoard(false)
    await screen.findByText(/Você ainda não tem metas/)
    fireEvent.click(screen.getByRole('button', { name: 'Nova meta' }))
    const submit = await screen.findByRole('button', { name: 'Criar meta' })
    expect((submit as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(screen.getByLabelText('Valor da meta'), {
      target: { value: '0' },
    })
    expect((submit as HTMLButtonElement).disabled).toBe(true)
  })

  it('offers the scope and owner pickers only to managers', async () => {
    renderBoard(true)
    await screen.findByText(/Você ainda não tem metas/)
    fireEvent.click(screen.getByRole('button', { name: 'Nova meta' }))
    expect(await screen.findByLabelText('Para')).toBeTruthy()
    expect(screen.getByLabelText('Responsável')).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Todas' })).toBeTruthy()
  })

  it('does not offer the scope picker to members', async () => {
    renderBoard(false)
    await screen.findByText(/Você ainda não tem metas/)
    fireEvent.click(screen.getByRole('button', { name: 'Nova meta' }))
    await screen.findByLabelText('Valor da meta')
    expect(screen.queryByLabelText('Para')).toBeNull()
    expect(screen.queryByRole('tab', { name: 'Todas' })).toBeNull()
  })
})

describe('date helpers', () => {
  it('converts São Paulo dates to instants and back', () => {
    expect(dateInputToIso('2026-12-01', false)).toBe('2026-12-01T03:00:00.000Z')
    expect(dateInputToIso('2026-12-31', true)).toBe('2027-01-01T03:00:00.000Z')
    expect(isoToDateInput('2026-12-01T03:00:00.000Z')).toBe('2026-12-01')
    expect(isoToDateInput(null)).toBe('')
  })
})
