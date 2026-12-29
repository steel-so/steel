import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import type { SdConfigBootstrapDTO } from '@/types/sd-config'
import type { SdMailboxDTO } from '@/types/sd-mailbox'
import { SdMailSettingsTab } from '../mail-tab'
import { SdSettingsProvider } from '../sd-settings-kit'

const WS = 'ws-1'
const MAILBOXES = `/api/workspaces/${WS}/servicedesk/mailboxes`

const mailbox = (overrides: Partial<SdMailboxDTO> = {}): SdMailboxDTO => ({
  id: 'mb-1',
  workspaceId: WS,
  name: 'Suporte',
  address: 'suporte@empresa.com.br',
  status: 'ACTIVE',
  statusError: null,
  imapHost: 'imap.empresa.com.br',
  imapPort: 993,
  imapSecure: true,
  imapUser: 'suporte',
  folder: 'INBOX',
  processedFolder: null,
  smtpHost: null,
  smtpPort: null,
  smtpSecure: true,
  smtpUser: null,
  smtpConfigured: false,
  defaultType: 'INCIDENT',
  defaultDepartmentId: null,
  defaultCategoryId: null,
  defaultPriorityId: null,
  allowedSenders: [],
  blockedSenders: [],
  createUnknownContacts: true,
  sendAcknowledgement: true,
  lastSyncAt: null,
  lastSeenUid: null,
  createdAt: '2026-10-01T12:00:00.000Z',
  updatedAt: '2026-10-01T12:00:00.000Z',
  ...overrides,
})

const config = {
  departments: [
    {
      id: 'dep-1',
      name: 'Infra',
      children: [{ id: 'dep-2', name: 'Redes' }],
    },
  ],
  categories: [{ id: 'cat-1', name: 'Hardware' }],
  priorities: [{ id: 'pri-1', name: 'Alta' }],
} as unknown as SdConfigBootstrapDTO

function renderTab(canEdit = true, bootstrap = config) {
  return renderWithQuery(
    <SdSettingsProvider value={{ workspaceId: WS, canEdit, config: bootstrap }}>
      <SdMailSettingsTab />
    </SdSettingsProvider>,
  )
}

beforeEach(() => {
  // Nenhum teste depende de relógio ou clipboard aqui.
})

describe('<SdMailSettingsTab />', () => {
  it('creates a mailbox from the dialog, with the SMTP fields', async () => {
    const spy = mockFetch([
      { method: 'POST', match: MAILBOXES, data: mailbox() },
      { match: MAILBOXES, data: [] },
    ])
    renderTab()

    fireEvent.click(
      await screen.findByRole('button', { name: 'Adicionar caixa' }),
    )
    fireEvent.change(await screen.findByLabelText('Nome'), {
      target: { value: 'Central' },
    })
    fireEvent.change(screen.getByLabelText('Endereço'), {
      target: { value: 'Central@Empresa.com.br' },
    })
    fireEvent.change(screen.getByLabelText('Servidor IMAP'), {
      target: { value: 'imap.empresa.com.br' },
    })
    fireEvent.change(screen.getByLabelText('Usuário'), {
      target: { value: 'central' },
    })
    fireEvent.change(screen.getByLabelText('Senha'), {
      target: { value: 'segredo' },
    })
    fireEvent.change(screen.getByLabelText('Servidor SMTP'), {
      target: { value: 'smtp.empresa.com.br' },
    })
    fireEvent.change(await screen.findByLabelText('Senha SMTP'), {
      target: { value: 'smtp-segredo' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar caixa' }))

    await waitFor(() =>
      expect(fetchBody(spy, MAILBOXES)).toMatchObject({
        name: 'Central',
        address: 'central@empresa.com.br',
        imapHost: 'imap.empresa.com.br',
        imapPort: 993,
        imapUser: 'central',
        imapPassword: 'segredo',
        folder: 'INBOX',
        processedFolder: null,
        smtpHost: 'smtp.empresa.com.br',
        smtpPort: 465,
        smtpUser: 'central',
        smtpPassword: 'smtp-segredo',
        defaultType: 'INCIDENT',
        createUnknownContacts: true,
        sendAcknowledgement: true,
      }),
    )
  })

  it('sends no SMTP when the dialog leaves it blank', async () => {
    const spy = mockFetch([
      { method: 'POST', match: MAILBOXES, data: mailbox() },
      { match: MAILBOXES, data: [] },
    ])
    renderTab()

    fireEvent.click(
      await screen.findByRole('button', { name: 'Adicionar caixa' }),
    )
    fireEvent.change(await screen.findByLabelText('Nome'), {
      target: { value: 'Central' },
    })
    fireEvent.change(screen.getByLabelText('Endereço'), {
      target: { value: 'central@empresa.com.br' },
    })
    fireEvent.change(screen.getByLabelText('Servidor IMAP'), {
      target: { value: 'imap.empresa.com.br' },
    })
    fireEvent.change(screen.getByLabelText('Senha'), {
      target: { value: 'segredo' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar caixa' }))

    await waitFor(() =>
      expect(fetchBody(spy, MAILBOXES)).toMatchObject({
        imapUser: 'central@empresa.com.br',
        smtpHost: null,
        smtpPort: null,
        smtpUser: null,
        smtpPassword: null,
      }),
    )
  })

  it('saves the sender lists', async () => {
    const spy = mockFetch([
      { method: 'PATCH', match: `${MAILBOXES}/mb-1`, data: mailbox() },
      { match: MAILBOXES, data: [mailbox()] },
    ])
    renderTab()

    fireEvent.change(
      await screen.findByLabelText('Remetentes aceitos de Suporte'),
      { target: { value: '@cliente.com.br\nana@x.com' } },
    )
    fireEvent.change(
      screen.getByLabelText('Remetentes bloqueados de Suporte'),
      {
        target: { value: 'spam@x.com' },
      },
    )
    fireEvent.click(screen.getByRole('button', { name: 'Salvar listas' }))

    await waitFor(() =>
      expect(fetchBody(spy, `${MAILBOXES}/mb-1`, 'PATCH')).toEqual({
        allowedSenders: ['@cliente.com.br', 'ana@x.com'],
        blockedSenders: ['spam@x.com'],
      }),
    )
  })

  it('hides every action in read-only mode', async () => {
    mockFetch([{ match: MAILBOXES, data: [mailbox()] }])
    renderTab(false)

    expect(await screen.findByText(/modo leitura/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Testar conexão' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Adicionar caixa' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Salvar listas' })).toBeNull()
  })
})
