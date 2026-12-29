import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  type FetchRoute,
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import type { WhatsAppAiCampaignDTO } from '@/types/whatsapp-ai-campaign'
import { WorkspacePermissionsProvider } from '../../workspace/workspace-permissions'
import { AiCampaignNoWhatsapp } from '../ai-campaigns/ai-campaign-no-whatsapp'
import { WhatsappSettingsBroadcasts } from '../settings/whatsapp-settings-broadcasts'
import { WhatsappSettingsNumberCheck } from '../settings/whatsapp-settings-number-check'
import { WhatsappContactsPage } from '../whatsapp-contacts-page'

// Dialog/select flows render Base UI portals and wait on several fetches;
// the project default (5s) is too tight when the suite runs under load.
vi.setConfig({ testTimeout: 20_000 })

const notify = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('@/lib/notify', () => ({ notify }))

const API = '/api/workspaces/ws_1/whatsapp'
const VALIDATIONS = `${API}/number-validations`
const AVAILABILITY = `${API}/number-validation/availability`

function available(source: 'PLATFORM' | null) {
  return { available: source !== null, source }
}

function contact(overrides: Record<string, unknown> = {}) {
  return {
    id: 'c1',
    workspaceId: 'ws_1',
    waId: '5511911111111',
    name: 'Ana Souza',
    avatarUrl: null,
    description: null,
    conversationCount: 0,
    broadcastOptedOutAt: null,
    broadcastOptOutSource: null,
    hasWhatsapp: null,
    whatsappCheckedAt: null,
    createdAt: '2026-03-15T12:00:00.000Z',
    updatedAt: '2026-03-15T12:00:00.000Z',
    ...overrides,
  }
}

function connection(provider: 'ZAPI' | 'META') {
  return {
    id: `conn-${provider}`,
    workspaceId: 'ws_1',
    provider,
    label: provider === 'ZAPI' ? 'Z-API' : 'Oficial',
    phoneNumber: '5511999990000',
    status: 'CONNECTED',
    statusError: null,
    captureLeads: false,
    zapiInstanceId: null,
    metaPhoneNumberId: null,
    metaWabaId: null,
    createdById: 'u1',
    createdAt: '2026-10-01T00:00:00.000Z',
    updatedAt: '2026-10-01T00:00:00.000Z',
  }
}

function run(overrides: Record<string, unknown> = {}) {
  return {
    id: 'run1',
    workspaceId: 'ws_1',
    connectionId: 'conn-ZAPI',
    scope: 'CONTACTS',
    scopeId: null,
    status: 'DONE',
    total: 3,
    processed: 3,
    withWhatsapp: 2,
    withoutWhatsapp: 1,
    failed: 0,
    cached: 0,
    errorMessage: null,
    startedAt: null,
    finishedAt: null,
    createdAt: '2026-10-22T12:00:00.000Z',
    ...overrides,
  }
}

async function pickOption(name: string | RegExp) {
  const option = within(await screen.findByRole('listbox')).getByRole(
    'option',
    { name },
  )
  fireEvent.pointerDown(option)
  fireEvent.click(option)
  await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull())
}

function startRoutes(extra: FetchRoute[] = []): FetchRoute[] {
  return [
    ...extra,
    { method: 'POST', match: VALIDATIONS, status: 201, data: run() },
    { match: `${VALIDATIONS}/run1`, data: run() },
    { match: AVAILABILITY, data: available('PLATFORM') },
    { match: `${API}/connections`, data: [connection('ZAPI')] },
  ]
}

describe('contacts page "tem zap?"', () => {
  const list = [
    contact({
      id: 'c1',
      hasWhatsapp: true,
      whatsappCheckedAt: '2026-10-20T10:00:00.000Z',
    }),
    contact({
      id: 'c2',
      name: 'Bruno',
      waId: '5521988887777',
      hasWhatsapp: false,
    }),
    contact({ id: 'c3', name: 'Carla', waId: '5531977776666' }),
  ]

  it('validates only the listed contacts when a search is on', async () => {
    const spy = mockFetch([
      ...startRoutes(),
      { match: `${API}/contacts?search=bru`, data: [list[1]] },
      { match: `${API}/contacts`, data: list },
    ])
    renderWithQuery(<WhatsappContactsPage workspaceId='ws_1' />)
    await screen.findByText('Carla')

    fireEvent.change(screen.getByPlaceholderText('Buscar contato'), {
      target: { value: 'bru' },
    })
    await waitFor(() => expect(screen.queryByText('Carla')).toBeNull())
    await screen.findByText('Bruno')
    fireEvent.click(screen.getByRole('button', { name: 'Validar números' }))
    const dialog = await screen.findByRole('dialog')
    await waitFor(() =>
      expect(
        (
          within(dialog).getByRole('button', {
            name: 'Validar números',
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(false),
    )
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Validar números' }),
    )

    await within(dialog).findByText('Validação concluída')
    expect(fetchBody(spy, VALIDATIONS)).toMatchObject({
      scope: 'CONTACTS',
      contactIds: ['c2'],
    })
  })

  it('hides the action from members who cannot edit contacts', async () => {
    mockFetch([...startRoutes(), { match: `${API}/contacts`, data: list }])
    renderWithQuery(
      <WorkspacePermissionsProvider
        value={{ isPrivileged: false, permissions: { contacts: ['VIEW'] } }}
      >
        <WhatsappContactsPage workspaceId='ws_1' />
      </WorkspacePermissionsProvider>,
    )
    await screen.findByText('Carla')
    expect(screen.queryByRole('button', { name: 'Validar números' })).toBeNull()
  })
})

describe('broadcast lists "tem zap?"', () => {
  function broadcast(overrides: Record<string, unknown> = {}) {
    return {
      id: 'bc_1',
      workspaceId: 'ws_1',
      connectionId: 'conn-ZAPI',
      name: 'Promo',
      messageBody: 'Oi!',
      mediaUrl: null,
      mediaType: null,
      status: 'DRAFT',
      scheduledAt: null,
      createdById: 'u_1',
      recipientCount: 10,
      sentCount: 0,
      failedCount: 0,
      skippedCount: 0,
      noWhatsappCount: 3,
      skipNoWhatsapp: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      ...overrides,
    }
  }

  const base: FetchRoute[] = [
    {
      match: `${API}/contacts`,
      data: [
        contact({ id: 'c1' }),
        contact({ id: 'c2', name: 'Bruno', hasWhatsapp: false }),
      ],
    },
    { match: `${API}/templates`, data: [] },
  ]

  it('creates a list that skips numbers without WhatsApp', async () => {
    const spy = mockFetch([
      ...startRoutes(base),
      {
        method: 'POST',
        match: `${API}/broadcasts`,
        status: 201,
        data: broadcast(),
      },
      { match: `${API}/broadcasts`, data: [] },
    ])
    renderWithQuery(<WhatsappSettingsBroadcasts workspaceId='ws_1' />)

    fireEvent.click(await screen.findByRole('button', { name: 'Nova lista' }))
    const dialog = await screen.findByRole('dialog')
    expect(await within(dialog).findByText('Sem WhatsApp')).toBeTruthy()
    fireEvent.change(within(dialog).getByLabelText('Nome'), {
      target: { value: 'Lista' },
    })
    fireEvent.click(within(dialog).getByRole('combobox', { name: /Conexão/ }))
    await pickOption('Z-API')
    fireEvent.change(within(dialog).getByLabelText('Mensagem'), {
      target: { value: 'Olá' },
    })
    await waitFor(() =>
      expect(
        within(dialog)
          .getByRole('switch', { name: 'Pular números sem WhatsApp' })
          .getAttribute('aria-disabled'),
      ).not.toBe('true'),
    )
    fireEvent.click(
      within(dialog).getByRole('switch', {
        name: 'Pular números sem WhatsApp',
      }),
    )
    fireEvent.click(within(dialog).getAllByLabelText('Ana Souza')[0])
    fireEvent.click(within(dialog).getByRole('button', { name: 'Criar lista' }))

    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith(
        'Lista de transmissão criada',
      ),
    )
    expect(fetchBody(spy, `${API}/broadcasts`)).toMatchObject({
      skipNoWhatsapp: true,
      contactIds: ['c1'],
    })
  })
})

describe('<AiCampaignNoWhatsapp />', () => {
  const campaign = {
    id: 'cp1',
    skipNoWhatsapp: false,
    stats: { total: 5 },
  } as unknown as WhatsAppAiCampaignDTO

  it('saves the switch and validates the campaign contacts', async () => {
    const spy = mockFetch([
      ...startRoutes(),
      {
        method: 'PATCH',
        match: `${API}/ai-campaigns/cp1`,
        data: { ...campaign, skipNoWhatsapp: true },
      },
      { match: `${API}/ai-campaigns`, data: [] },
    ])
    renderWithQuery(
      <AiCampaignNoWhatsapp workspaceId='ws_1' campaign={campaign} />,
    )

    const toggle = await screen.findByRole('switch', {
      name: 'Pular números sem WhatsApp',
    })
    await waitFor(() =>
      expect(toggle.getAttribute('aria-disabled')).not.toBe('true'),
    )
    fireEvent.click(toggle)
    await waitFor(() =>
      expect(fetchBody(spy, `${API}/ai-campaigns/cp1`, 'PATCH')).toEqual({
        skipNoWhatsapp: true,
      }),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Validar contatos' }))
    const dialog = await screen.findByRole('dialog')
    await waitFor(() =>
      expect(
        (
          within(dialog).getByRole('button', {
            name: 'Validar números',
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(false),
    )
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Validar números' }),
    )
    await within(dialog).findByText('Validação concluída')
    expect(fetchBody(spy, VALIDATIONS)).toMatchObject({
      scope: 'AI_CAMPAIGN',
      campaignId: 'cp1',
    })
  })
})

describe('<WhatsappSettingsNumberCheck />', () => {
  const settings = { workspaceId: 'ws_1', whatsappCheckTtlDays: 30 }

  it('renders nothing for non-admins', async () => {
    mockFetch([{ match: `${API}/settings`, data: settings }])
    const { container } = renderWithQuery(
      <WorkspacePermissionsProvider
        value={{ isPrivileged: false, permissions: null }}
      >
        <WhatsappSettingsNumberCheck workspaceId='ws_1' />
      </WorkspacePermissionsProvider>,
    )
    expect(container.textContent).toBe('')
  })
})
