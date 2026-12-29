import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import type { SdAiClassificationDTO } from '@/types/sd-ai'
import { ticketDTO } from '../../ticket/__tests__/sd-ticket-tab-fixtures'
import { SdAiCopilotPanel } from '../copilot-panel'
import { AI_URL, TICKET_ID, WS } from './sd-ai-fixtures'

const TICKET_AI = `${AI_URL}/tickets/${TICKET_ID}`
const KB_SUGGEST = `/api/workspaces/${WS}/servicedesk/knowledge/suggest`

const classification: SdAiClassificationDTO = {
  category: { id: 'cat-1', name: 'Rede' },
  subcategory: { id: 'sub-1', name: 'VPN' },
  service: null,
  impact: null,
  urgency: { id: 'urg-1', name: 'Alta' },
  priority: { id: 'pri-1', name: 'P2' },
  department: { id: 'dep-1', name: 'Infraestrutura' },
  tags: ['vpn', 'acesso'],
  confidence: 0.82,
  reasoning: 'A descrição cita falha de VPN.',
}

const BASE_ROUTES = [
  { match: KB_SUGGEST, data: [] },
  { match: `${TICKET_AI}/chat`, data: null },
]

beforeEach(() => {
  Object.assign(navigator, {
    clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
  })
})

describe('<SdAiCopilotPanel />', () => {
  it('suggests a classification and applies everything in one click', async () => {
    const spy = mockFetch([
      {
        method: 'POST',
        match: `${TICKET_AI}/classification`,
        data: classification,
      },
      {
        method: 'PATCH',
        match: `/api/workspaces/${WS}/servicedesk/tickets/${TICKET_ID}`,
        data: ticketDTO(),
      },
      ...BASE_ROUTES,
    ])
    renderWithQuery(<SdAiCopilotPanel workspaceId={WS} ticket={ticketDTO()} />)

    fireEvent.click(screen.getByRole('button', { name: 'Classificar' }))
    expect(await screen.findByText('Classificação sugerida')).toBeTruthy()
    expect(screen.getByText('82% de confiança')).toBeTruthy()
    expect(screen.getByText('A descrição cita falha de VPN.')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Aplicar tudo' }))
    await waitFor(() =>
      expect(
        fetchBody(spy, `/servicedesk/tickets/${TICKET_ID}`, 'PATCH'),
      ).toEqual({
        categoryId: 'cat-1',
        subcategoryId: 'sub-1',
        urgencyId: 'urg-1',
        priorityId: 'pri-1',
        departmentId: 'dep-1',
        tags: ['vpn', 'acesso'],
      }),
    )
  })
})
