import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { mockFetch, renderWithQuery } from '@/src/__tests__/component-utils'
import type { SdConfigBootstrapDTO } from '@/types/sd-config'
import type {
  SdIntegrationDTO,
  SdIntegrationsOverviewDTO,
} from '@/types/sd-integration'
import { SdIntegrationsTab } from '../integrations-tab'
import { SdSettingsProvider } from '../sd-settings-kit'

const WS = 'ws-1'
const BASE = `/api/workspaces/${WS}/servicedesk/integrations`
const CHANNELS = `${BASE}/slack/channels`
const MANAGE = '/acme/settings/integrations'

const config = {
  departments: [
    { id: 'dep-1', name: 'Suporte N1', children: [] },
    { id: 'dep-2', name: 'Infra', children: [{ id: 'dep-3', name: 'Redes' }] },
  ],
} as unknown as SdConfigBootstrapDTO

const SLACK_CONFIG: NonNullable<SdIntegrationDTO['slack']> = {
  channels: [{ departmentId: 'dep-1', channelId: 'C1', channelName: 'redes' }],
  allowTicketFromMessage: true,
  mirrorThreadReplies: true,
  ticketType: 'INCIDENT',
  departmentId: null,
}

function connection(
  overrides: Partial<SdIntegrationDTO> = {},
): SdIntegrationDTO {
  return {
    id: 'int-slack',
    kind: 'SLACK',
    status: 'ACTIVE',
    statusError: null,
    externalId: 'T0001',
    externalName: 'Stratus',
    baseUrl: null,
    hasWebhookSecret: false,
    lastEventAt: null,
    slack: SLACK_CONFIG,
    repo: null,
    createdAt: '2026-10-02T10:00:00.000Z',
    updatedAt: '2026-10-02T10:00:00.000Z',
    ...overrides,
  }
}

function overview(
  overrides: Partial<SdIntegrationsOverviewDTO> = {},
): SdIntegrationsOverviewDTO {
  return {
    slackConfigured: true,
    manageHref: MANAGE,
    slack: null,
    github: null,
    gitlab: null,
    ...overrides,
  }
}

function renderTab(canEdit = true) {
  return renderWithQuery(
    <SdSettingsProvider value={{ workspaceId: WS, canEdit, config }}>
      <SdIntegrationsTab />
    </SdSettingsProvider>,
  )
}

describe('<SdIntegrationsTab /> — Slack', () => {
  it('disables the switches in read-only mode', async () => {
    mockFetch([
      { match: CHANNELS, data: [] },
      { match: BASE, data: overview({ slack: connection() }) },
    ])
    renderTab(false)
    const toggle = await screen.findByRole('switch', {
      name: /Respostas da thread/,
    })
    expect(
      toggle.hasAttribute('disabled') ||
        toggle.getAttribute('aria-disabled') === 'true' ||
        toggle.hasAttribute('data-disabled'),
    ).toBe(true)
  })
})
