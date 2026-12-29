import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import { fakeVoiceAgentSecret } from '@/src/__tests__/helpers/fake-tokens'
import type {
  VoiceAgentRouteDTO,
  VoiceAgentSettingsDTO,
} from '@/types/voice-agent'
import { WhatsappSettingsVoiceAgentRoutes } from '../whatsapp-settings-voice-agent-routes'

vi.setConfig({ testTimeout: 20_000 })

const notify = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('@/lib/notify', () => ({ notify }))

const BASE = '/api/workspaces/ws_1/voice-agent'
const SECRET = fakeVoiceAgentSecret()

const ROUTE: VoiceAgentRouteDTO = {
  id: 'r_1',
  kind: 'QUEUE',
  value: 'suporte',
  label: 'Suporte N1',
  enabled: true,
  transferTarget: '200',
}

function settings(
  overrides: Partial<VoiceAgentSettingsDTO> = {},
): VoiceAgentSettingsDTO {
  return {
    workspaceId: 'ws_1',
    enabled: true,
    noticeText: null,
    effectiveNotice: 'x',
    instructions: null,
    voice: 'alloy',
    maxCallSeconds: 300,
    monthlyMinutesCap: 300,
    silenceTimeoutSeconds: 20,
    runAsUserId: 'u_1',
    canOpenTickets: true,
    canLookupTickets: true,
    fallbackTarget: null,
    pabxSecretConfigured: false,
    pabxSecretHint: null,
    serverReady: true,
    ...overrides,
  }
}

function setup(routes: VoiceAgentRouteDTO[], saved = settings()) {
  return mockFetch([
    { method: 'POST', match: `${BASE}/routes`, data: ROUTE, status: 201 },
    { method: 'PATCH', match: `${BASE}/routes/r_1`, data: ROUTE },
    { method: 'DELETE', match: `${BASE}/routes/r_1`, data: { id: 'r_1' } },
    { match: `${BASE}/routes`, data: routes },
    {
      method: 'POST',
      match: `${BASE}/secret`,
      data: { secret: SECRET, hint: '1234' },
    },
    { match: `${BASE}/settings`, data: saved },
  ])
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('<WhatsappSettingsVoiceAgentRoutes />', () => {
  it('adds a queue and clears the form', async () => {
    const fetchSpy = setup([])
    renderWithQuery(<WhatsappSettingsVoiceAgentRoutes workspaceId='ws_1' />)

    const value = (await screen.findByLabelText(
      'Nome da fila',
    )) as HTMLInputElement
    fireEvent.change(value, { target: { value: ' suporte ' } })
    fireEvent.change(screen.getByLabelText('Nome para você (opcional)'), {
      target: { value: 'Suporte N1' },
    })
    fireEvent.change(
      screen.getByLabelText('Ramal ou fila de uma pessoa (opcional)'),
      { target: { value: '200' } },
    )
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }))

    await waitFor(() =>
      expect(fetchBody(fetchSpy, `${BASE}/routes`, 'POST')).toEqual({
        kind: 'QUEUE',
        value: 'suporte',
        label: 'Suporte N1',
        transferTarget: '200',
      }),
    )
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Fila ou número adicionado'),
    )
    await waitFor(() => expect(value.value).toBe(''))
  })

  it('turns a route off and removes it', async () => {
    const fetchSpy = setup([ROUTE])
    renderWithQuery(<WhatsappSettingsVoiceAgentRoutes workspaceId='ws_1' />)

    fireEvent.click(
      await screen.findByRole('switch', { name: 'Atender suporte' }),
    )
    await waitFor(() =>
      expect(fetchBody(fetchSpy, `${BASE}/routes/r_1`, 'PATCH')).toEqual({
        enabled: false,
      }),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Remover' }))
    fireEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Remover',
      }),
    )
    await waitFor(() =>
      expect(
        fetchSpy.mock.calls.some(
          (call) =>
            String(call[0]).includes(`${BASE}/routes/r_1`) &&
            call[1]?.method === 'DELETE',
        ),
      ).toBe(true),
    )
  })

  it('generates the secret, shows it once and copies it', async () => {
    setup([])
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })
    renderWithQuery(<WhatsappSettingsVoiceAgentRoutes workspaceId='ws_1' />)

    expect(await screen.findByText('Nenhum segredo gerado ainda.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Gerar segredo' }))
    expect(await screen.findByText(SECRET)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Copiar segredo' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(SECRET))
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Segredo copiado'),
    )

    writeText.mockRejectedValueOnce(new Error('denied'))
    fireEvent.click(screen.getByRole('button', { name: 'Copiar segredo' }))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith('Não foi possível copiar'),
    )
  })

  it('shows the hint of an existing secret and offers a new one', async () => {
    setup([], settings({ pabxSecretConfigured: true, pabxSecretHint: 'wxyz' }))
    renderWithQuery(<WhatsappSettingsVoiceAgentRoutes workspaceId='ws_1' />)
    expect(
      await screen.findByText('Segredo configurado (termina em wxyz).'),
    ).toBeTruthy()
    expect(
      screen.getByRole('button', { name: 'Gerar novo segredo' }),
    ).toBeTruthy()
  })
})
