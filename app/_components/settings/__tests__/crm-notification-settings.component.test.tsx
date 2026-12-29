import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import { CrmNotificationLimitsSection } from '../crm-notification-limits-section'

const notify = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('@/lib/notify', () => ({ notify }))

function pref(overrides: Record<string, unknown>) {
  return {
    kind: 'LEAD_ASSIGNED',
    label: 'Novo lead atribuído',
    description: 'Um lead passou a ser seu.',
    severity: 'info',
    urgent: false,
    inApp: true,
    email: false,
    mandatory: false,
    disabledByManager: false,
    ...overrides,
  }
}

const PREFS = [
  pref({}),
  pref({
    kind: 'SALE_WON',
    label: 'Venda realizada',
    email: true,
    mandatory: true,
  }),
  pref({
    kind: 'GOAL_REACHED',
    label: 'Meta atingida',
    disabledByManager: true,
  }),
]

const LIMITS = {
  workspaceId: 'ws_1',
  crmNotificationsEnabled: true,
  disabledNotificationKinds: ['GOAL_REACHED'],
  mandatoryNotificationKinds: ['SALE_WON'],
  crmNotificationDailyCapPerUser: 50,
  crmNotificationQuietStart: '22:00',
  crmNotificationQuietEnd: '07:00',
  notifyManagersOnStageAuto: false,
  proposalPendingDays: 3,
  isDefault: false,
  updatedAt: '2026-12-08T12:00:00.000Z',
}

describe('CrmNotificationLimitsSection', () => {
  function setup(isPrivileged = true) {
    const spy = mockFetch([
      {
        method: 'PATCH',
        match: '/crm/notification-settings',
        data: { ...LIMITS, crmNotificationDailyCapPerUser: 20 },
      },
      { match: '/crm/notification-settings', data: LIMITS },
      { match: '/crm/notification-preferences', data: PREFS },
    ])
    renderWithQuery(
      <CrmNotificationLimitsSection
        workspaceId='ws_1'
        isPrivileged={isPrivileged}
      />,
    )
    return spy
  }

  it('should show nothing to a member who is not a manager', async () => {
    setup(false)

    await waitFor(() =>
      expect(screen.queryByTestId('crm-notification-limits')).toBeNull(),
    )
  })

  it('should save the edited limits', async () => {
    const spy = setup()

    const cap = await screen.findByLabelText('Limite diário por usuário')
    await waitFor(() => expect((cap as HTMLInputElement).value).toBe('50'))
    fireEvent.change(cap, { target: { value: '20' } })
    fireEvent.click(
      screen.getByLabelText('Tornar obrigatório Novo lead atribuído'),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Salvar limites' }))

    await waitFor(() =>
      expect(fetchBody(spy, '/crm/notification-settings', 'PATCH')).toEqual({
        crmNotificationsEnabled: true,
        disabledNotificationKinds: ['GOAL_REACHED'],
        mandatoryNotificationKinds: ['SALE_WON', 'LEAD_ASSIGNED'],
        crmNotificationDailyCapPerUser: 20,
        crmNotificationQuietStart: '22:00',
        crmNotificationQuietEnd: '07:00',
        notifyManagersOnStageAuto: false,
        proposalPendingDays: 3,
      }),
    )
    await waitFor(() => expect(notify.success).toHaveBeenCalled())
  })

  it('should refuse a half-filled quiet window without calling the API', async () => {
    const spy = setup()

    const start = await screen.findByLabelText('Início do silêncio')
    await waitFor(() => expect((start as HTMLInputElement).value).toBe('22:00'))
    fireEvent.change(start, { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar limites' }))

    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    expect(
      fetchBody(spy, '/crm/notification-settings', 'PATCH'),
    ).toBeUndefined()
  })
})
