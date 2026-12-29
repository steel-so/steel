import { fireEvent, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import type { WebhookEndpointDTO } from '@/types/webhook'
import { WebhooksManager } from '../webhooks-manager'

const WS = 'ws-1'
const BASE = `/api/workspaces/${WS}/webhooks`

function endpoint(
  overrides: Partial<WebhookEndpointDTO> = {},
): WebhookEndpointDTO {
  return {
    id: 'e1',
    workspaceId: WS,
    url: 'https://erp.example.com/steel',
    description: 'ERP',
    events: ['crm.deal.won'],
    active: true,
    secretHint: 'whsec_…a1b2',
    disabledAt: null,
    disabledReason: null,
    failingSince: null,
    lastSuccessAt: '2026-10-08T15:30:00.000Z',
    lastFailureAt: null,
    createdById: 'u1',
    createdAt: '2026-10-01T10:00:00.000Z',
    updatedAt: '2026-10-01T10:00:00.000Z',
    ...overrides,
  }
}

function render() {
  return renderWithQuery(<WebhooksManager workspaceId={WS} />)
}

beforeEach(() => {
  Object.assign(navigator, {
    clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
  })
})

describe('<WebhooksManager />', () => {
  it('creates an endpoint and shows the secret once', async () => {
    const spy = mockFetch([
      { match: `${BASE}/endpoints`, data: { items: [], nextCursor: null } },
      { match: `${BASE}/deliveries`, data: { items: [], nextCursor: null } },
      {
        method: 'POST',
        match: `${BASE}/endpoints`,
        status: 201,
        data: { endpoint: endpoint(), secret: 'whsec_created_secret' },
      },
    ])
    render()
    await screen.findByText('Nenhum webhook cadastrado')
    fireEvent.click(screen.getByRole('button', { name: /Novo webhook/ }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('URL do endpoint'), {
      target: { value: 'https://erp.example.com/steel' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cadastrar' }))
    expect(await screen.findByDisplayValue('whsec_created_secret')).toBeTruthy()
    expect(fetchBody(spy, `${BASE}/endpoints`)).toEqual({
      url: 'https://erp.example.com/steel',
      events: ['*'],
    })
  })
})
