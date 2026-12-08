import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import { CrmNotificationLimitsSection } from '../crm-notification-limits-section'
import { CrmNotificationPreferencesSection } from '../crm-notification-preferences-section'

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

function isLocked(toggle: HTMLElement) {
  return (
    toggle.getAttribute('aria-disabled') === 'true' ||
    toggle.hasAttribute('data-disabled')
  )
}

describe('CrmNotificationPreferencesSection', () => {
  function setup() {
    const spy = mockFetch([
      {
        method: 'PUT',
        match: '/crm/notification-preferences',
        data: PREFS,
      },
      { match: '/crm/notification-preferences', data: PREFS },
    ])
    renderWithQuery(<CrmNotificationPreferencesSection workspaceId='ws_1' />)
    return spy
  }

  it('should list the kinds with their in-app and e-mail state', async () => {
    setup()

    const row = await screen.findByTestId('crm-notification-row-LEAD_ASSIGNED')
    const switches = within(row).getAllByRole('switch')
    expect(switches.map((s) => s.getAttribute('aria-checked'))).toEqual([
      'false', // e-mail
      'true', // in-app
    ])
    expect(screen.getByText('Venda realizada')).toBeTruthy()
  })

  it('should lock the in-app switch of a mandatory kind', async () => {
    setup()

    const row = await screen.findByTestId('crm-notification-row-SALE_WON')
    expect(within(row).getByText('Obrigatório')).toBeTruthy()
    const [email, inApp] = within(row).getAllByRole('switch')
    expect(isLocked(inApp)).toBe(true)
    expect(isLocked(email)).toBe(false)
  })

  it('should flag a kind the manager turned off and lock it', async () => {
    setup()

    const row = await screen.findByTestId('crm-notification-row-GOAL_REACHED')
    expect(within(row).getByText('Desativado pelo gestor')).toBeTruthy()
    for (const toggle of within(row).getAllByRole('switch')) {
      expect(isLocked(toggle)).toBe(true)
    }
  })

  it('should save the in-app toggle of one kind', async () => {
    const spy = setup()

    const row = await screen.findByTestId('crm-notification-row-LEAD_ASSIGNED')
    fireEvent.click(within(row).getAllByRole('switch')[1])

    await waitFor(() =>
      expect(fetchBody(spy, '/crm/notification-preferences', 'PUT')).toEqual({
        preferences: [{ kind: 'LEAD_ASSIGNED', inApp: false }],
      }),
    )
    await waitFor(() => expect(notify.success).toHaveBeenCalled())
  })

  it('should save the e-mail toggle of one kind', async () => {
    const spy = setup()

    const row = await screen.findByTestId('crm-notification-row-LEAD_ASSIGNED')
    fireEvent.click(within(row).getAllByRole('switch')[0])

    await waitFor(() =>
      expect(fetchBody(spy, '/crm/notification-preferences', 'PUT')).toEqual({
        preferences: [{ kind: 'LEAD_ASSIGNED', email: true }],
      }),
    )
  })

  it('should render nothing when the CRM is not available', async () => {
    mockFetch([
      {
        match: '/crm/notification-preferences',
        status: 403,
        data: undefined,
      },
    ])
    const { container } = renderWithQuery(
      <CrmNotificationPreferencesSection workspaceId='ws_1' />,
    )

    await waitFor(() => expect(container.textContent).toBe(''))
  })
})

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

  it('should load the saved limits into the form', async () => {
    setup()

    expect(
      (
        (await screen.findByLabelText(
          'Limite diário por usuário',
        )) as HTMLInputElement
      ).value,
    ).toBe('50')
    await waitFor(() =>
      expect(
        (screen.getByLabelText('Início do silêncio') as HTMLInputElement).value,
      ).toBe('22:00'),
    )
    expect(
      (screen.getByLabelText('Fim do silêncio') as HTMLInputElement).value,
    ).toBe('07:00')
    const mandatory = screen.getByLabelText('Tornar opcional Venda realizada')
    expect(mandatory.getAttribute('aria-checked')).toBe('true')
    const off = screen.getByLabelText('Ativar Meta atingida')
    expect(off.getAttribute('aria-checked')).toBe('false')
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

  it('should clear the quiet hours as a pair', async () => {
    const spy = setup()

    const start = await screen.findByLabelText('Início do silêncio')
    await waitFor(() => expect((start as HTMLInputElement).value).toBe('22:00'))
    fireEvent.change(start, { target: { value: '' } })
    fireEvent.change(screen.getByLabelText('Fim do silêncio'), {
      target: { value: '' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar limites' }))

    await waitFor(() => {
      const body = fetchBody(spy, '/crm/notification-settings', 'PATCH')
      expect(body.crmNotificationQuietStart).toBeNull()
      expect(body.crmNotificationQuietEnd).toBeNull()
    })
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

  it('should keep a kind off and mandatory from being both', async () => {
    const spy = setup()

    const mandatory = await screen.findByLabelText(
      'Tornar obrigatório Meta atingida',
    )
    fireEvent.click(mandatory)
    await waitFor(() =>
      expect(
        screen
          .getByLabelText('Tornar opcional Meta atingida')
          .getAttribute('aria-checked'),
      ).toBe('true'),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Salvar limites' }))

    await waitFor(() => {
      const body = fetchBody(spy, '/crm/notification-settings', 'PATCH')
      expect(body.disabledNotificationKinds).toEqual([])
      expect(body.mandatoryNotificationKinds).toContain('GOAL_REACHED')
    })
  })
})
