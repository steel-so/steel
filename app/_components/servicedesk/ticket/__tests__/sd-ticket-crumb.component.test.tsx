import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { mockFetch, renderWithQuery } from '@/src/__tests__/component-utils'
import { SdTicketCrumb } from '../sd-ticket-crumb'

const WS = 'ws-1'

describe('<SdTicketCrumb />', () => {
  it('mostra a chave do chamado em vez do número da URL', async () => {
    mockFetch([
      {
        match: `/api/workspaces/${WS}/servicedesk/tickets/1`,
        data: { id: 't1', number: 1, code: 'REQ-000001' },
      },
    ])
    renderWithQuery(<SdTicketCrumb workspaceId={WS} ticketRef='1' />)
    expect(await screen.findByText('REQ-000001')).toBeTruthy()
    expect(screen.queryByText('1')).toBeNull()
  })

  it('cai no valor da URL enquanto o chamado não carrega', () => {
    mockFetch([
      {
        match: `/api/workspaces/${WS}/servicedesk/tickets/`,
        status: 404,
        error: 'não encontrado',
      },
    ])
    renderWithQuery(<SdTicketCrumb workspaceId={WS} ticketRef='req-000001' />)
    expect(screen.getByText('REQ-000001')).toBeTruthy()
  })
})
