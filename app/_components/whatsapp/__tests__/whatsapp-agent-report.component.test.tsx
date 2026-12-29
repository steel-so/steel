import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { mockFetch, renderWithQuery } from '@/src/__tests__/component-utils'
import type { WhatsAppAgentReportDTO } from '@/types/whatsapp-agent-report'

import { WhatsappReportsTabs } from '../whatsapp-reports-tabs'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}))
vi.setConfig({ testTimeout: 20_000 })

vi.mock('../whatsapp-sla-report', () => ({
  WhatsappSlaReport: () => <div>Relatório de SLA</div>,
}))
vi.mock('../whatsapp-reports-list', () => ({
  WhatsappReportsList: () => <div>Lista de relatórios</div>,
}))
vi.mock('../costs/whatsapp-costs-tab', () => ({
  WhatsAppCostsTab: () => <div>Custos</div>,
}))
vi.mock('../ads/whatsapp-ads-tab', () => ({
  WhatsAppAdsTab: () => <div>Anúncios</div>,
}))

const BASE = '/api/workspaces/ws_1/whatsapp'

const totals = {
  closed: 3,
  tabulated: 2,
  success: 1,
  failure: 1,
  successRate: 50,
  untabulated: 1,
  avgHandlingSeconds: 5400,
  open: 2,
  byStatus: [
    { label: 'Venda realizada', outcome: 'SUCCESS' as const, count: 1 },
    { label: 'Sem interesse', outcome: 'FAILURE' as const, count: 1 },
  ],
}

const report: WhatsAppAgentReportDTO = {
  fromDay: '2026-10-31',
  toDay: '2026-11-06',
  timeZone: 'America/Sao_Paulo',
  teamId: null,
  connectionId: null,
  visibility: 'ALL',
  rows: [
    { agentId: 'u1', agentName: 'Ana Souza', ...totals },
    {
      agentId: null,
      agentName: 'Sem atendente',
      ...totals,
      closed: 0,
      tabulated: 0,
      success: 0,
      failure: 0,
      successRate: null,
      untabulated: 0,
      avgHandlingSeconds: null,
      open: 1,
      byStatus: [],
    },
  ],
  totals,
  statuses: totals.byStatus,
}

function routes(data: WhatsAppAgentReportDTO = report) {
  return mockFetch([
    { match: `${BASE}/reports/agents`, data },
    { match: `${BASE}/teams`, data: [] },
    { match: `${BASE}/connections`, data: [] },
  ])
}

describe('<WhatsappReportsTabs /> — Atendentes tab', () => {
  it('does not render the tab (nor call the API) when the report is off', () => {
    const fetchSpy = routes()
    renderWithQuery(
      <WhatsappReportsTabs workspaceId='ws_1' slug='acme' canSeeCosts />,
    )
    expect(screen.queryByRole('tab', { name: 'Atendentes' })).toBeNull()
    expect(
      fetchSpy.mock.calls.some((call) =>
        String(call[0]).includes('/reports/agents'),
      ),
    ).toBe(false)
  })
})
