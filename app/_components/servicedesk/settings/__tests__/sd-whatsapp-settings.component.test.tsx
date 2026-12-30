import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import { sdConnection, WS } from '../../ai/__tests__/sd-ai-fixtures'
import { SdSettingsProvider } from '../sd-settings-kit'

import { SdWhatsappSettingsTab } from '../whatsapp-tab'

const SD_URL = `/api/workspaces/${WS}/servicedesk`
const CONNECTIONS = `${SD_URL}/whatsapp/connections`

const settings = {
  whatsappConnectionId: 'conn-1',
  whatsappSendAcknowledgement: true,
  whatsappAudioTranscription: true,
}

function renderTab(canEdit = true) {
  return renderWithQuery(
    <SdSettingsProvider value={{ workspaceId: WS, canEdit, config: undefined }}>
      <SdWhatsappSettingsTab />
    </SdSettingsProvider>,
  )
}

beforeEach(() => {
  Object.assign(navigator, {
    clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
  })
})

describe('<SdWhatsappSettingsTab />', () => {
  it('switches the active connection of the module', async () => {
    const spy = mockFetch([
      { method: 'PATCH', match: `${SD_URL}/settings`, data: settings },
      {
        match: CONNECTIONS,
        data: [
          sdConnection(),
          sdConnection({
            id: 'conn-2',
            label: 'Plantão',
            provider: 'META',
            active: false,
            zapiInstanceId: null,
            metaPhoneNumberId: 'meta-1',
            webhookPath: '/api/whatsapp/webhook/meta',
          }),
        ],
      },
      { match: `${SD_URL}/settings`, data: settings },
    ])
    renderTab()

    fireEvent.click(
      await screen.findByRole('button', { name: 'Usar esta conexão' }),
    )
    await waitFor(() =>
      expect(fetchBody(spy, `${SD_URL}/settings`, 'PATCH')).toEqual({
        whatsappConnectionId: 'conn-2',
      }),
    )
    expect(screen.getByText(/Cole no app da Meta/)).toBeTruthy()
  })

  it('creates a Meta connection from the dialog', async () => {
    const spy = mockFetch([
      {
        method: 'POST',
        match: CONNECTIONS,
        data: sdConnection({ provider: 'META' }),
      },
      { match: CONNECTIONS, data: [] },
      { match: `${SD_URL}/settings`, data: settings },
    ])
    renderTab()

    fireEvent.click(
      await screen.findByRole('button', { name: 'Adicionar conexão' }),
    )
    fireEvent.change(await screen.findByLabelText('Provedor'), {
      target: { value: 'META' },
    })
    fireEvent.change(screen.getByLabelText('Nome'), {
      target: { value: 'Oficial' },
    })
    fireEvent.change(screen.getByLabelText('Número (DDD + número)'), {
      target: { value: '5511988887777' },
    })
    fireEvent.change(screen.getByLabelText('Phone Number ID'), {
      target: { value: 'pn-1' },
    })
    fireEvent.change(screen.getByLabelText('WhatsApp Business Account ID'), {
      target: { value: 'waba-1' },
    })
    fireEvent.change(screen.getByLabelText('Access Token'), {
      target: { value: 'tok-meta' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar conexão' }))

    await waitFor(() =>
      expect(fetchBody(spy, CONNECTIONS)).toEqual({
        provider: 'META',
        label: 'Oficial',
        phoneNumber: '5511988887777',
        metaPhoneNumberId: 'pn-1',
        metaWabaId: 'waba-1',
        metaAccessToken: 'tok-meta',
      }),
    )
  })

  it('hides every action in read-only mode', async () => {
    mockFetch([
      { match: CONNECTIONS, data: [sdConnection()] },
      { match: `${SD_URL}/settings`, data: settings },
    ])
    renderTab(false)

    expect(await screen.findByText(/modo leitura/)).toBeTruthy()
    expect(
      (
        await screen.findByRole('switch', {
          name: 'Confirmar a abertura pelo WhatsApp',
        })
      ).hasAttribute('data-disabled'),
    ).toBe(true)
    expect(screen.queryByRole('button', { name: 'Testar' })).toBeNull()
    expect(
      screen.queryByRole('button', { name: 'Adicionar conexão' }),
    ).toBeNull()
  })
})
