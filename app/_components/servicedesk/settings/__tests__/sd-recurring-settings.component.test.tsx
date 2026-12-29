import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { mockFetch, renderWithQuery } from '@/src/__tests__/component-utils'
import type { SdConfigBootstrapDTO } from '@/types/sd-config'
import type { SdRecurringTicketDTO } from '@/types/sd-recurring-ticket'

vi.mock('next/navigation', () => ({
  useParams: () => ({ 'workspace-slug': 'acme' }),
}))

import { SdRecurringTab } from '../recurring-tab'
import { SdSettingsProvider } from '../sd-settings-kit'

const WS = 'ws-1'
const SD_URL = `/api/workspaces/${WS}/servicedesk`
const RULES = `${SD_URL}/recurring-tickets`

const config = {
  departments: [{ id: 'dep-1', name: 'Infra', children: [] }],
  templates: [
    { id: 'tpl-1', name: 'Backup mensal', ticketType: 'SERVICE_REQUEST' },
    { id: 'tpl-2', name: 'Mudança padrão', ticketType: 'CHANGE' },
  ],
} as unknown as SdConfigBootstrapDTO

function rule(
  overrides: Partial<SdRecurringTicketDTO> = {},
): SdRecurringTicketDTO {
  return {
    id: 'rec-1',
    workspaceId: WS,
    name: 'Vistoria mensal do nobreak',
    description: 'Checar baterias',
    active: true,
    ticketType: 'SERVICE_REQUEST',
    templateId: null,
    template: null,
    defaults: {},
    customerId: null,
    customer: null,
    configItemId: 'ci-1',
    configItem: { id: 'ci-1', name: 'Nobreak da sala', code: 'NB-01' },
    departmentId: 'dep-1',
    assigneeId: null,
    frequency: 'MONTHLY',
    interval: 1,
    byWeekday: [],
    byMonthday: 10,
    atTime: '08:00',
    timezone: 'America/Sao_Paulo',
    startsAt: '2026-10-01T03:00:00.000Z',
    endsAt: null,
    leadTimeMinutes: 0,
    skipIfOpen: true,
    lastRunAt: null,
    nextRunAt: '2026-10-10T11:00:00.000Z',
    upcoming: ['2026-10-10T11:00:00.000Z', '2026-11-10T11:00:00.000Z'],
    runCount: 2,
    createdAt: '2026-10-01T10:00:00.000Z',
    updatedAt: '2026-10-01T10:00:00.000Z',
    ...overrides,
  }
}

/** Os campos de data do editor não têm label associada: pega pelo tipo. */
function dateInputs(): HTMLInputElement[] {
  return Array.from(
    document.querySelectorAll<HTMLInputElement>('input[type="datetime-local"]'),
  )
}

function renderTab(canEdit = true) {
  return renderWithQuery(
    <SdSettingsProvider value={{ workspaceId: WS, canEdit, config }}>
      <SdRecurringTab />
    </SdSettingsProvider>,
  )
}

describe('<SdRecurringTab />', () => {
  it('shows the schedule, the next run and hides the writes in read only', async () => {
    mockFetch([{ match: RULES, data: [rule()] }])
    renderTab(false)
    expect(await screen.findByText('Vistoria mensal do nobreak')).toBeTruthy()
    expect(screen.getByText('A cada mês, no dia 10, às 08:00')).toBeTruthy()
    // Sempre no fuso da regra (08:00 em São Paulo), não no de quem lê.
    expect(screen.getByText('10/10/2026, 08:00')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Nova rotina/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Editar Vistoria/ })).toBeNull()
  })

  it('refuses to save a schedule the lib rejects', async () => {
    mockFetch([{ match: RULES, data: [] }])
    renderTab()
    fireEvent.click(await screen.findByRole('button', { name: /Nova rotina/ }))
    fireEvent.change(
      screen.getByPlaceholderText('Vistoria mensal do nobreak'),
      { target: { value: 'Rotina impossível' } },
    )
    fireEvent.change(dateInputs()[0], {
      target: { value: '2026-10-01T00:00' },
    })
    fireEvent.change(dateInputs()[1], {
      target: { value: '2026-09-01T00:00' },
    })

    expect(
      await screen.findByText('O fim da vigência deve ser depois do início'),
    ).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Salvar' })).toHaveProperty(
      'disabled',
      true,
    )
  })
})
