import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import { WhatsappNumberValidationDialog } from '../whatsapp-number-validation-dialog'

vi.setConfig({ testTimeout: 20_000 })

const notify = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('@/lib/notify', () => ({ notify }))

const AVAILABILITY =
  '/api/workspaces/ws_1/whatsapp/number-validation/availability'
const VALIDATIONS = '/api/workspaces/ws_1/whatsapp/number-validations'

function available(source: 'PLATFORM' | null) {
  return { available: source !== null, source }
}

function run(overrides: Record<string, unknown> = {}) {
  return {
    id: 'run1',
    workspaceId: 'ws_1',
    connectionId: 'conn-ZAPI',
    scope: 'CONTACTS',
    scopeId: null,
    status: 'DONE',
    total: 4,
    processed: 4,
    withWhatsapp: 2,
    withoutWhatsapp: 1,
    failed: 1,
    cached: 0,
    errorMessage: null,
    startedAt: null,
    finishedAt: null,
    createdAt: '2026-10-22T12:00:00.000Z',
    ...overrides,
  }
}

function renderDialog() {
  return renderWithQuery(
    <WhatsappNumberValidationDialog
      workspaceId='ws_1'
      open
      onOpenChange={vi.fn()}
      source={{ scope: 'CONTACTS', all: true }}
      subject='todos os contatos'
    />,
  )
}

describe('<WhatsappNumberValidationDialog />', () => {
  it('explains what is missing and blocks the action when unavailable', async () => {
    mockFetch([{ match: AVAILABILITY, data: available(null) }])
    renderDialog()

    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(
      screen.getByText(/linha de verificação da plataforma está desconectada/),
    ).toBeTruthy()
    expect(
      screen.getByText(/peça a um administrador da plataforma/),
    ).toBeTruthy()
    expect(
      (
        screen.getByRole('button', {
          name: 'Validar números',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true)
  })

  it('starts the check and shows the counters when it finishes at once', async () => {
    const spy = mockFetch([
      { match: AVAILABILITY, data: available('PLATFORM') },
      { method: 'POST', match: VALIDATIONS, status: 201, data: run() },
      { match: `${VALIDATIONS}/run1`, data: run() },
      { match: '/whatsapp/contacts', data: [] },
    ])
    renderDialog()
    await waitFor(() =>
      expect(
        (
          screen.getByRole('button', {
            name: 'Validar números',
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(false),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Validar números' }))

    expect(await screen.findByText('Validação concluída')).toBeTruthy()
    expect(fetchBody(spy, VALIDATIONS)).toEqual({
      scope: 'CONTACTS',
      all: true,
      force: false,
    })
    expect(screen.getByText('Com WhatsApp').previousSibling?.textContent).toBe(
      '2',
    )
    expect(screen.getByText('Sem resposta').previousSibling?.textContent).toBe(
      '1',
    )
    expect(screen.getByText(/podem ser conferidos de novo/)).toBeTruthy()
  })
})
