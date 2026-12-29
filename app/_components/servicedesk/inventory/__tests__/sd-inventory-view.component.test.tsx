import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { mockFetch, renderWithQuery } from '@/src/__tests__/component-utils'
import type {
  SdInventoryDeviceDetailDTO,
  SdInventoryDeviceDTO,
} from '@/types/sd-inventory'
import { SdInventoryView } from '../sd-inventory-view'

vi.mock('next/link', () => ({
  default: ({
    children,
    href,
  }: {
    children: React.ReactNode
    href: string
  }) => <a href={href}>{children}</a>,
}))

const WS = 'ws-1'
const BASE = `/api/workspaces/${WS}/servicedesk/inventory`

const device: SdInventoryDeviceDTO = {
  id: 'dev-1',
  source: 'AGENT',
  hostname: 'PC-RECEPCAO',
  osName: 'Windows 11',
  osVersion: null,
  arch: null,
  manufacturer: 'Dell',
  model: 'OptiPlex',
  serialNumber: 'SN-1',
  cpuModel: null,
  cpuCores: null,
  ramTotalMb: 16384,
  ramUsedMb: 8192,
  ramUsedPercent: 50,
  ipAddresses: ['10.0.0.20'],
  macAddresses: [],
  disks: [],
  configItemId: null,
  snmpTargetId: null,
  managed: true,
  mergedIntoId: null,
  mergeLocked: false,
  firstSeenAt: '2026-10-01T10:00:00.000Z',
  lastSeenAt: '2026-10-02T10:00:00.000Z',
  stale: false,
  openAlerts: 0,
}

const found: SdInventoryDeviceDTO = {
  ...device,
  id: 'dev-d',
  source: 'DISCOVERY',
  hostname: 'impressora-3',
  managed: false,
  serialNumber: null,
  ipAddresses: ['10.0.0.55'],
}

const detail = (
  base: SdInventoryDeviceDTO,
  extra?: Partial<SdInventoryDeviceDetailDTO>,
): SdInventoryDeviceDetailDTO => ({
  ...base,
  configItemName: null,
  mergedIntoHostname: null,
  mergedSources: [],
  software: [],
  alerts: [],
  ...extra,
})

const page = (items: SdInventoryDeviceDTO[]) => ({
  items,
  total: items.length,
  page: 1,
  pageSize: 25,
})

const summary = {
  total: 1,
  agents: 1,
  snmp: 0,
  discovered: 1,
  stale: 0,
  openAlerts: 0,
}

function routes(extra: Parameters<typeof mockFetch>[0] = []) {
  return mockFetch([
    ...extra,
    { match: `${BASE}/summary`, data: summary },
    { match: /\/devices\?.*discovered=true/, data: page([found]) },
    { match: /\/devices\?/, data: page([device]) },
    { match: `${BASE}/alerts`, data: [] },
    { match: `${BASE}/software`, data: page([]) },
  ])
}

function renderView(isAdmin = true) {
  return renderWithQuery(
    <SdInventoryView workspaceId={WS} slug='acme' isAdmin={isAdmin} />,
  )
}

describe('<SdInventoryView />', () => {
  it('hides merge actions from non-admins', async () => {
    routes([
      {
        match: `${BASE}/devices/dev-1`,
        data: detail(device, {
          mergedSources: [
            { id: 'dev-snmp', hostname: 'pc-recepcao', source: 'SNMP' },
          ],
        }),
      },
    ])
    renderView(false)
    fireEvent.click(await screen.findByText('PC-RECEPCAO'))
    expect(await screen.findByText('pc-recepcao')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Separar' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Juntar outro' })).toBeNull()
  })

  it('does not offer adopt to non-admins', async () => {
    mockFetch([
      { match: `${BASE}/summary`, data: summary },
      { match: `${BASE}/devices/dev-d`, data: detail(found) },
      { match: /\/devices\?/, data: page([found]) },
      { match: `${BASE}/alerts`, data: [] },
      { match: `${BASE}/software`, data: page([]) },
    ])
    renderView(false)
    fireEvent.click(await screen.findByText('impressora-3'))
    expect(await screen.findByText(/ainda sem gestão/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Adotar' })).toBeNull()
  })
})
