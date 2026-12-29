import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { WorkspacePermissionsProvider } from '@/app/_components/workspace/workspace-permissions'
import { mockFetch, renderWithQuery } from '@/src/__tests__/component-utils'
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
  it('does not offer the scope picker to members', async () => {
    renderBoard(false)
    await screen.findByText(/Você ainda não tem metas/)
    expect(screen.queryByRole('tab', { name: 'Todas' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Nova meta' }))
    await screen.findByLabelText('Valor da meta')
    expect(screen.queryByLabelText('Para')).toBeNull()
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
