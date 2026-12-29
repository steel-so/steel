import { describe, expect, it } from 'vitest'
import { mockFetch, renderWithQuery } from '@/src/__tests__/component-utils'

import type { SdTicketDTO } from '@/types/sd-ticket'
import { SdTicketIntegrationLinks } from '../sd-ticket-integration-links'

const WS = 'ws-1'
const LINKS = `/api/workspaces/${WS}/servicedesk/integrations/links`
const PROVIDERS = `/api/workspaces/${WS}/servicedesk/integrations/providers`
const GITHUB_ONLY = [
  { provider: 'GITHUB', project: 'owner/repo', allowIssueFromTicket: true },
]

function ticket(type: SdTicketDTO['type'] = 'PROBLEM'): SdTicketDTO {
  return {
    id: 't1',
    number: 7,
    code: 'PRB-000007',
    type,
    title: 'Fila travando',
  } as unknown as SdTicketDTO
}

function render(
  type: SdTicketDTO['type'] = 'PROBLEM',
  mode: 'agent' | 'requester' = 'agent',
) {
  return renderWithQuery(
    <SdTicketIntegrationLinks
      workspaceId={WS}
      ticket={ticket(type)}
      mode={mode}
    />,
  )
}

describe('<SdTicketIntegrationLinks />', () => {
  it('não renderiza nada para o solicitante (a rota é só de agente)', () => {
    const spy = mockFetch([
      { match: PROVIDERS, data: GITHUB_ONLY },
      { match: LINKS, data: [] },
    ])
    const { container } = render('PROBLEM', 'requester')
    expect(container.textContent).toBe('')
    expect(spy).not.toHaveBeenCalled()
  })
})
