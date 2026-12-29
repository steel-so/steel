import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import type { SdConfigBootstrapDTO } from '@/types/sd-config'
import type {
  SdInventoryDiscoveryRangeDTO,
  SdInventorySettingsDTO,
  SdInventorySnmpTargetDTO,
} from '@/types/sd-inventory'
import { SdInventoryTab } from '../inventory-tab'
import { SdSettingsProvider } from '../sd-settings-kit'

const WS = 'ws-1'
const BASE = `/api/workspaces/${WS}/servicedesk/inventory`
const SETTINGS = `${BASE}/settings`
const TARGETS = `${BASE}/snmp-targets`
const RANGES = `${BASE}/discovery-ranges`

const settings: SdInventorySettingsDTO = {
  diskThresholdPercent: 90,
  ramThresholdPercent: 85,
  staleAfterDays: 7,
  syncConfigItems: true,
  defaultTypeId: null,
}

const target: SdInventorySnmpTargetDTO = {
  id: 'tgt-1',
  name: 'Rede da matriz',
  ranges: ['10.0.0.0/24'],
  port: 161,
  intervalMinutes: 1440,
  active: true,
  customerId: null,
  snmpVersion: 'V2C',
  hasCommunity: true,
  v3Username: null,
  v3AuthProtocol: null,
  v3PrivProtocol: null,
  hasV3AuthKey: false,
  hasV3PrivKey: false,
  nextRunAt: '2026-10-02T12:00:00.000Z',
  lastRunAt: '2026-10-01T12:00:00.000Z',
  lastStatus: 'PARTIAL',
  lastFound: 12,
  lastError: '2 endereço(s) com falha na varredura',
  createdAt: '2026-10-01T10:00:00.000Z',
}

const range: SdInventoryDiscoveryRangeDTO = {
  id: 'rng-1',
  name: 'VLAN de estações',
  cidr: '10.0.1.0/24',
  enabled: true,
  intervalMinutes: 1440,
  customerId: null,
  nextRunAt: '2026-10-02T12:00:00.000Z',
  lastRunAt: '2026-10-01T12:00:00.000Z',
  lastStatus: 'SUCCESS',
  lastProbed: 254,
  lastFound: 12,
  lastError: null,
  createdAt: '2026-10-01T10:00:00.000Z',
}

function renderTab(canEdit = true) {
  return renderWithQuery(
    <SdSettingsProvider
      value={{
        workspaceId: WS,
        canEdit,
        config: {} as unknown as SdConfigBootstrapDTO,
      }}
    >
      <SdInventoryTab />
    </SdSettingsProvider>,
  )
}

describe('<SdInventoryTab />', () => {
  it('hides targets for non-admins and warns they are read only', async () => {
    const spy = mockFetch([{ match: SETTINGS, data: settings }])
    renderTab(false)
    expect(await screen.findByText(/modo leitura/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Novo alvo/ })).toBeNull()
    expect(spy).not.toHaveBeenCalledWith(
      expect.stringContaining('/snmp-targets'),
      expect.anything(),
    )
  })

  it('keeps the community when editing a target without typing a new one', async () => {
    const spy = mockFetch([
      { match: SETTINGS, data: settings },
      { match: TARGETS, data: [target] },
      { method: 'PATCH', match: `${TARGETS}/tgt-1`, data: target },
    ])
    renderTab()
    fireEvent.click(
      await screen.findByRole('button', { name: 'Editar Rede da matriz' }),
    )
    fireEvent.change(screen.getByPlaceholderText('Rede da matriz'), {
      target: { value: 'Rede nova' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => {
      const body = fetchBody(spy, `${TARGETS}/tgt-1`, 'PATCH')
      expect(body.name).toBe('Rede nova')
      expect(body).not.toHaveProperty('community')
    })
  })

  it('creates an SNMPv3 target without sending a community', async () => {
    const spy = mockFetch([
      { match: SETTINGS, data: settings },
      { match: TARGETS, data: [] },
      { match: RANGES, data: [] },
      { method: 'POST', match: TARGETS, status: 201, data: target },
    ])
    renderTab()
    fireEvent.click(await screen.findByRole('button', { name: /Novo alvo/ }))
    fireEvent.change(screen.getByPlaceholderText('Rede da matriz'), {
      target: { value: 'Core' },
    })
    fireEvent.change(screen.getByPlaceholderText(/10\.0\.0\.0\/24/), {
      target: { value: '10.2.0.0/30' },
    })
    fireEvent.click(screen.getByText('SNMP v2c (community)'))
    const v3Option = await screen.findByRole('option', { name: /SNMP v3/ })
    fireEvent.pointerDown(v3Option)
    fireEvent.pointerUp(v3Option)
    fireEvent.click(v3Option)

    const username = await screen.findByLabelText('Usuário SNMPv3')
    const save = screen.getByRole('button', {
      name: 'Salvar',
    }) as HTMLButtonElement
    // v3 sem usuário: ainda não dá para salvar.
    expect(save.disabled).toBe(true)
    fireEvent.change(username, {
      target: { value: 'monitor' },
    })
    expect(save.disabled).toBe(false)

    // Chave curta demais trava; privacidade sem autenticação também.
    const [authKey, privKey] = Array.from(
      document.querySelectorAll('input[type="password"]'),
    ) as HTMLInputElement[]
    fireEvent.change(authKey as HTMLInputElement, {
      target: { value: 'curta' },
    })
    expect(save.disabled).toBe(true)
    fireEvent.change(authKey as HTMLInputElement, {
      target: { value: 'auth-secret-1' },
    })
    fireEvent.change(privKey as HTMLInputElement, {
      target: { value: 'priv-secret-1' },
    })
    expect(save.disabled).toBe(false)
    fireEvent.click(save)

    await waitFor(() => {
      const body = fetchBody(spy, TARGETS)
      expect(body).toMatchObject({
        name: 'Core',
        snmpVersion: 'V3',
        v3Username: 'monitor',
        v3AuthProtocol: 'SHA',
        v3AuthKey: 'auth-secret-1',
        v3PrivProtocol: 'AES',
        v3PrivKey: 'priv-secret-1',
      })
      expect(body).not.toHaveProperty('community')
    })
  })

  it('keeps stored v3 keys when editing without typing new ones', async () => {
    const v3Target: SdInventorySnmpTargetDTO = {
      ...target,
      snmpVersion: 'V3',
      hasCommunity: false,
      v3Username: 'monitor',
      v3AuthProtocol: 'SHA256',
      v3PrivProtocol: 'AES',
      hasV3AuthKey: true,
      hasV3PrivKey: true,
    }
    const spy = mockFetch([
      { match: SETTINGS, data: settings },
      { match: TARGETS, data: [v3Target] },
      { match: RANGES, data: [] },
      { method: 'PATCH', match: `${TARGETS}/tgt-1`, data: v3Target },
    ])
    renderTab()
    expect(await screen.findByText(/SNMPv3/)).toBeTruthy()
    fireEvent.click(
      await screen.findByRole('button', { name: 'Editar Rede da matriz' }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => {
      const body = fetchBody(spy, `${TARGETS}/tgt-1`, 'PATCH')
      expect(body).toMatchObject({
        snmpVersion: 'V3',
        v3Username: 'monitor',
        v3AuthProtocol: 'SHA256',
      })
      expect(body).not.toHaveProperty('v3AuthKey')
      expect(body).not.toHaveProperty('v3PrivKey')
    })
  })

  it('creates a discovery range switched off by default (opt-in)', async () => {
    const spy = mockFetch([
      { match: SETTINGS, data: settings },
      { match: TARGETS, data: [] },
      { match: RANGES, data: [] },
      { method: 'POST', match: RANGES, status: 201, data: range },
    ])
    renderTab()
    expect(await screen.findByText(/Nenhuma faixa cadastrada/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Nova faixa/ }))
    fireEvent.change(screen.getByPlaceholderText('VLAN de estações'), {
      target: { value: 'Filial' },
    })
    fireEvent.change(screen.getByPlaceholderText('10.0.1.0/24'), {
      target: { value: '192.168.5.0/24' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(fetchBody(spy, RANGES)).toEqual({
        name: 'Filial',
        cidr: '192.168.5.0/24',
        intervalMinutes: 1440,
        enabled: false,
      }),
    )
  })
})
