import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchBody, mockFetch } from '@/src/__tests__/component-utils'
import type { AiMessageDTO, AiToolCallDTO } from '@/types/steel-ai'
import { SteelAiChat } from '../steel-ai-chat'
import { allowedSteelAiMode } from '../steel-ai-mode-switch'
import { simulatedActionsLabel } from '../steel-ai-simulated-action-card'
import {
  capabilities,
  conversation,
  renderSteelAi,
  sseResponse,
} from './steel-ai-test-utils'

const notify = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('@/lib/notify', () => ({ notify }))

const push = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/acme/ai/c1',
}))

afterEach(() => {
  window.sessionStorage.clear()
  push.mockClear()
  notify.success.mockClear()
  notify.error.mockClear()
})

const PREVIEW = {
  title: 'Criar o lead “Mariana Souza”',
  summary: 'Novo lead no funil.',
  fields: [{ label: 'Empresa', after: 'Acme Telecom' }],
}

const simulatedCall: AiToolCallDTO = {
  id: 'call_2',
  name: 'crm_create_lead',
  label: 'Criando lead',
  module: 'CRM',
  status: 'simulated',
  summary: PREVIEW.title,
  simulation: { kind: 'CREATE', preview: PREVIEW },
}

const userMessage: AiMessageDTO = {
  id: 'm1',
  conversationId: 'c1',
  role: 'USER',
  content: 'Cadastre a Mariana como lead',
  toolCalls: [],
  pendingActions: [],
  attachments: [],
  createdAt: '2026-10-08T12:00:00.000Z',
}

const testReply: AiMessageDTO = {
  id: 'm2',
  conversationId: 'c1',
  role: 'ASSISTANT',
  content: 'Eu criaria o lead.',
  toolCalls: [
    {
      id: 'call_1',
      name: 'crm_list_leads',
      label: 'Consultando leads',
      module: 'CRM',
      status: 'done',
      summary: 'Nenhum lead encontrado',
    },
    simulatedCall,
  ],
  pendingActions: [],
  attachments: [],
  createdAt: '2026-10-08T12:00:01.000Z',
}

describe('<SteelAiModeSwitch /> — Teste', () => {
  it('never falls back from Teste', () => {
    expect(
      allowedSteelAiMode('TEST', {
        agentModeEnabled: false,
        autopilotEnabled: false,
      }),
    ).toBe('TEST')
    expect(simulatedActionsLabel(1)).toBe('1 ação simulada')
    expect(simulatedActionsLabel(3)).toBe('3 ações simuladas')
  })
})

describe('<SteelAiChat /> — Teste', () => {
  it('shows simulated cards, the summary and re-runs the request in Build', async () => {
    const spy = mockFetch([
      { match: '/ai/capabilities', data: capabilities() },
      {
        match: /\/conversations\/c1\/messages$/,
        data: [userMessage, testReply],
      },
      {
        method: 'POST',
        match: /\/conversations\/c1\/messages$/,
        handler: () =>
          sseResponse([
            { type: 'message.start', conversationId: 'c1', messageId: 'm4' },
            { type: 'text.delta', delta: 'Proposto.' },
          ]),
      },
      {
        match: /\/conversations\/c1$/,
        data: conversation({ mode: 'TEST', title: 'Leads' }),
      },
    ])
    renderSteelAi(<SteelAiChat conversationId='c1' />)

    const card = await screen.findByRole('article', {
      name: `Ação simulada: ${PREVIEW.title}`,
    })
    expect(card.getAttribute('data-status')).toBe('simulated')
    expect(screen.getByText('Simulado')).toBeTruthy()
    expect(screen.getByText(/nada foi alterado · criaria/)).toBeTruthy()
    expect(screen.getByText('Acme Telecom')).toBeTruthy()
    // The read tool keeps its chip; the simulated write becomes the card.
    expect(screen.getByText('Consultando leads')).toBeTruthy()
    expect(screen.queryByText('Criando lead')).toBeNull()
    expect(
      screen.getByText(/Em modo teste: 1 ação simulada, nada foi alterado/),
    ).toBeTruthy()
    expect(screen.getByText(/Modo Teste: o Steel AI consulta/)).toBeTruthy()
    expect(
      screen
        .getByRole('button', { name: /^Teste$/ })
        .getAttribute('aria-pressed'),
    ).toBe('true')

    fireEvent.click(
      screen.getByRole('button', { name: /Executar de verdade em Build/ }),
    )
    await waitFor(() =>
      expect(fetchBody(spy, '/conversations/c1/messages')).toEqual(
        expect.objectContaining({
          content: 'Cadastre a Mariana como lead',
          mode: 'AGENT',
        }),
      ),
    )
    await waitFor(() =>
      expect(
        screen
          .getByRole('button', { name: /^Build$/ })
          .getAttribute('aria-pressed'),
      ).toBe('true'),
    )
  })

  it('explains instead of offering Build when the agent mode is off', async () => {
    mockFetch([
      {
        match: '/ai/capabilities',
        data: capabilities({ agentModeEnabled: false }),
      },
      {
        match: /\/conversations\/c1\/messages$/,
        data: [userMessage, testReply],
      },
      {
        match: /\/conversations\/c1$/,
        data: conversation({ mode: 'TEST', title: 'Leads' }),
      },
    ])
    renderSteelAi(<SteelAiChat conversationId='c1' />)
    expect(await screen.findByText(/O modo Build foi desativado/)).toBeTruthy()
    expect(
      screen.queryByRole('button', { name: /Executar de verdade em Build/ }),
    ).toBeNull()
  })
})
