import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import type { SdConfigBootstrapDTO } from '@/types/sd-config'
import type { SdMonitorSourceDTO } from '@/types/sd-monitor'
import { SdMonitoringTab } from '../monitoring-tab'
import { SdSettingsProvider } from '../sd-settings-kit'

const WS = 'ws-1'
const SD_URL = `/api/workspaces/${WS}/servicedesk`
const SOURCES = `${SD_URL}/monitor-sources`

const config = {
  departments: [
    { id: 'dep-1', name: 'Suporte N1', children: [] },
    {
      id: 'dep-2',
      name: 'Infra',
      children: [{ id: 'dep-3', name: 'Redes' }],
    },
  ],
  categories: [{ id: 'cat-1', name: 'Infraestrutura' }],
  priorities: [
    { id: 'p-alta', name: 'Alta' },
    { id: 'p-baixa', name: 'Baixa' },
  ],
} as unknown as SdConfigBootstrapDTO

function source(
  overrides: Partial<SdMonitorSourceDTO> = {},
): SdMonitorSourceDTO {
  return {
    id: 'src-1',
    name: 'Zabbix matriz',
    kind: 'ZABBIX',
    active: true,
    ticketType: 'INCIDENT',
    departmentId: null,
    categoryId: null,
    customerId: null,
    severityMap: [{ from: 'Disaster', priorityId: 'p-alta' }],
    autoResolve: true,
    flappingWindowMinutes: 30,
    correlationMode: 'HOST',
    correlationWindowMinutes: 60,
    raisePriorityOnCorrelation: true,
    lastEventAt: '2026-10-01T12:00:00.000Z',
    createdAt: '2026-10-01T10:00:00.000Z',
    updatedAt: '2026-10-01T10:00:00.000Z',
    ...overrides,
  }
}

function renderTab(canEdit = true) {
  return renderWithQuery(
    <SdSettingsProvider value={{ workspaceId: WS, canEdit, config }}>
      <SdMonitoringTab />
    </SdSettingsProvider>,
  )
}

beforeEach(() => {
  Object.assign(navigator, {
    clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
  })
})

describe('<SdMonitoringTab />', () => {
  it('shows the source with its severity map and hides the writes in read only', async () => {
    mockFetch([{ match: SOURCES, data: [source({ active: false })] }])
    renderTab(false)
    expect(await screen.findByText('Zabbix matriz')).toBeTruthy()
    expect(screen.getByText('Zabbix')).toBeTruthy()
    expect(screen.getByText('Inativa')).toBeTruthy()
    expect(screen.getByText('Disaster → Alta')).toBeTruthy()
    expect(screen.getByText(/instabilidade 30 min/)).toBeTruthy()
    expect(screen.getByText(/correlaciona por 60 min/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Nova origem/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Gerar token/ })).toBeNull()
  })

  it('creates a source and shows the token once with the zabbix snippet', async () => {
    const spy = mockFetch([
      { match: SOURCES, data: [] },
      {
        method: 'POST',
        match: SOURCES,
        status: 201,
        data: {
          ...source(),
          token: 'tok-123',
          webhookPath: '/api/servicedesk/monitoring/tok-123',
        },
      },
    ])
    renderTab()
    fireEvent.click(await screen.findByRole('button', { name: /Nova origem/ }))

    fireEvent.change(screen.getByPlaceholderText('Zabbix matriz'), {
      target: { value: 'Zabbix DC' },
    })
    fireEvent.click(screen.getByRole('button', { name: /\+ Disaster/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    expect(await screen.findByText('URL de Zabbix matriz')).toBeTruthy()
    const body = fetchBody(spy, SOURCES)
    expect(body.name).toBe('Zabbix DC')
    expect(body.severityMap).toEqual([
      { from: 'Disaster', priorityId: 'p-alta' },
    ])
    expect(body.autoResolve).toBe(true)
    expect(body.flappingWindowMinutes).toBe(30)
    expect(body.correlationMode).toBe('HOST')
    expect(body.correlationWindowMinutes).toBe(60)
    expect(body.raisePriorityOnCorrelation).toBe(true)

    expect(
      screen.getByText(/\/api\/servicedesk\/monitoring\/tok-123/),
    ).toBeTruthy()
    expect(screen.getByText(/"eventId": "\{EVENT.ID\}"/)).toBeTruthy()

    fireEvent.click(
      screen.getByRole('button', { name: 'Copiar a URL do webhook' }),
    )
    await waitFor(() =>
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
        expect.stringContaining('/api/servicedesk/monitoring/tok-123'),
      ),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Já copiei' }))
    await waitFor(() =>
      expect(screen.queryByText('URL de Zabbix matriz')).toBeNull(),
    )
  })

  it('rotates the token and shows the new url', async () => {
    mockFetch([
      { match: SOURCES, data: [source()] },
      {
        method: 'POST',
        match: `${SOURCES}/src-1/token`,
        data: {
          ...source(),
          token: 'tok-novo',
          webhookPath: '/api/servicedesk/monitoring/tok-novo',
        },
      },
    ])
    renderTab()
    fireEvent.click(await screen.findByRole('button', { name: /Gerar token/ }))
    expect(
      await screen.findByText(/\/api\/servicedesk\/monitoring\/tok-novo/),
    ).toBeTruthy()
  })
})
