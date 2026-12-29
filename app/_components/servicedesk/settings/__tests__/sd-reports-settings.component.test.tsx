import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import type { SdConfigBootstrapDTO } from '@/types/sd-config'
import type { SdScheduledReportDTO } from '@/types/sd-report'

vi.mock('next/navigation', () => ({
  useParams: () => ({ 'workspace-slug': 'acme' }),
}))

import { SdReportsTab } from '../reports-tab'
import { SdSettingsProvider } from '../sd-settings-kit'

const WS = 'ws-1'
const SD_URL = `/api/workspaces/${WS}/servicedesk`
const REPORTS = `${SD_URL}/reports`
const RUNS = `${REPORTS}/runs`

const config = {
  departments: [{ id: 'dep-1', name: 'Infra', children: [] }],
} as unknown as SdConfigBootstrapDTO

function report(
  overrides: Partial<SdScheduledReportDTO> = {},
): SdScheduledReportDTO {
  return {
    id: 'rep-1',
    workspaceId: WS,
    name: 'SLA mensal',
    kind: 'SLA',
    customerIds: ['cus-1'],
    customers: [{ id: 'cus-1', name: 'ACME' }],
    departmentIds: [],
    departments: [],
    ticketTypes: [],
    period: 'LAST_MONTH',
    formats: ['PDF', 'CSV'],
    dayOfMonth: 1,
    atTime: '07:00',
    timezone: 'America/Sao_Paulo',
    recipients: ['gestor@example.com'],
    includeAccountOwners: false,
    active: true,
    lastRunAt: null,
    nextRunAt: '2026-11-01T10:00:00.000Z',
    runCount: 1,
    createdById: 'u-1',
    createdAt: '2026-10-01T10:00:00.000Z',
    updatedAt: '2026-10-01T10:00:00.000Z',
    ...overrides,
  }
}

function renderTab(canEdit = true) {
  return renderWithQuery(
    <SdSettingsProvider value={{ workspaceId: WS, canEdit, config }}>
      <SdReportsTab />
    </SdSettingsProvider>,
  )
}

describe('<SdReportsTab />', () => {
  it('shows the schedule, the scope and the next send in the report timezone', async () => {
    mockFetch([
      { match: RUNS, data: [] },
      { match: REPORTS, data: [report()] },
    ])
    renderTab(false)

    expect(await screen.findByText('SLA mensal')).toBeTruthy()
    expect(screen.getByText('ACME')).toBeTruthy()
    expect(screen.getByText('Dia 1 às 07:00 (America/Sao_Paulo)')).toBeTruthy()
    // 10:00Z = 07:00 em São Paulo: o fuso do relatório, não o do navegador.
    expect(screen.getByText('01/11/2026 07:00')).toBeTruthy()
    // Modo leitura esconde as escritas.
    expect(screen.queryByRole('button', { name: /Novo relatório/ })).toBeNull()
    expect(
      screen.queryByRole('button', { name: /Editar SLA mensal/ }),
    ).toBeNull()
  })

  it('creates a schedule with the recipients and the preview', async () => {
    const spy = mockFetch([
      { match: RUNS, data: [] },
      { match: REPORTS, data: [] },
      { method: 'POST', match: REPORTS, status: 201, data: report() },
    ])
    renderTab()

    fireEvent.click(
      await screen.findByRole('button', { name: /Novo relatório/ }),
    )
    fireEvent.change(
      screen.getByPlaceholderText('SLA mensal — clientes premium'),
      { target: { value: 'SLA de setembro' } },
    )
    fireEvent.change(
      screen.getByPlaceholderText('gestor@empresa.com, ops@empresa.com'),
      { target: { value: 'Gestor@Example.com, ops@example.com, lixo' } },
    )

    // Pré-visualização do próximo envio, no fuso escolhido.
    expect(
      screen.getByText(/Dia 1 às 07:00 \(America\/Sao_Paulo\)/),
    ).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(fetchBody(spy, REPORTS, 'POST')).toBeTruthy())
    expect(fetchBody(spy, REPORTS, 'POST')).toMatchObject({
      name: 'SLA de setembro',
      kind: 'SLA',
      period: 'LAST_MONTH',
      formats: ['PDF', 'CSV'],
      dayOfMonth: 1,
      atTime: '07:00',
      timezone: 'America/Sao_Paulo',
      recipients: ['gestor@example.com', 'ops@example.com'],
      includeAccountOwners: false,
      active: true,
    })
  })

  it('edits a schedule without resending kind and active', async () => {
    const spy = mockFetch([
      { match: RUNS, data: [] },
      { match: REPORTS, data: [report()] },
      { method: 'PATCH', match: `${REPORTS}/rep-1`, data: report() },
    ])
    renderTab()

    fireEvent.click(
      await screen.findByRole('button', { name: 'Editar SLA mensal' }),
    )
    fireEvent.change(
      screen.getByPlaceholderText('SLA mensal — clientes premium'),
      { target: { value: 'SLA premium' } },
    )
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() =>
      expect(fetchBody(spy, `${REPORTS}/rep-1`, 'PATCH')).toBeTruthy(),
    )
    const body = fetchBody(spy, `${REPORTS}/rep-1`, 'PATCH') as Record<
      string,
      unknown
    >
    expect(body.name).toBe('SLA premium')
    expect(body.kind).toBeUndefined()
    expect(body.active).toBeUndefined()
  })
})
