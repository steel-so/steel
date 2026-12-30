import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  type FetchRoute,
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import type { PermissionMap } from '@/src/lib/permissions'
import { WorkspacePermissionsProvider } from '../../workspace/workspace-permissions'
import { WhatsappContactsPage } from '../whatsapp-contacts-page'

// Dialog/select flows render Base UI portals and wait on several fetches;
// the project default (5s) is too tight when the suite runs under load.
vi.setConfig({ testTimeout: 20_000 })

const notify = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('@/lib/notify', () => ({ notify }))

const BASE = '/api/workspaces/ws_1/whatsapp/contacts'

function contact(overrides: Record<string, unknown> = {}) {
  return {
    id: 'c1',
    workspaceId: 'ws_1',
    waId: '5511911111111',
    username: null,
    hasPhone: true,
    name: 'Ana Souza',
    avatarUrl: null,
    description: 'Cliente VIP',
    conversationCount: 4,
    broadcastOptedOutAt: null,
    broadcastOptOutSource: null,
    hasWhatsapp: null,
    whatsappCheckedAt: null,
    createdAt: '2026-03-15T12:00:00.000Z',
    updatedAt: '2026-03-15T12:00:00.000Z',
    ...overrides,
  }
}

const contacts = [
  contact(),
  contact({
    id: 'c2',
    name: null,
    waId: '5521988887777',
    description: null,
    conversationCount: 0,
  }),
]

function setup(extra: FetchRoute[] = [], list: unknown[] = contacts) {
  return mockFetch([
    ...extra,
    { match: `${BASE}?search=ana`, data: [contacts[0]] },
    { match: BASE, data: list },
  ])
}

describe('<WhatsappContactsPage />', () => {
  it('renders contacts with fallbacks and formatted date', async () => {
    setup()
    renderWithQuery(<WhatsappContactsPage workspaceId='ws_1' />)

    expect(await screen.findByText('Ana Souza')).toBeTruthy()
    expect(screen.getByText('Cliente VIP')).toBeTruthy()
    expect(screen.getByText('4')).toBeTruthy()
    expect(screen.getAllByText('15/03/2026')).toHaveLength(2)
    // Missing name/description render an em dash.
    expect(screen.getAllByText('—')).toHaveLength(2)
  })

  it('shows the empty state', async () => {
    setup([], [])
    renderWithQuery(<WhatsappContactsPage workspaceId='ws_1' />)
    expect(await screen.findByText('Nenhum contato cadastrado.')).toBeTruthy()
  })

  it('shows an error with a retry when the list is rate limited', async () => {
    mockFetch([{ match: BASE, status: 429 }])
    renderWithQuery(<WhatsappContactsPage workspaceId='ws_1' />)

    expect(
      await screen.findByText(/Muitas requisições em pouco tempo/),
    ).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeTruthy()
  })

  it('searches server-side as the user types', async () => {
    const fetchSpy = setup()
    renderWithQuery(<WhatsappContactsPage workspaceId='ws_1' />)
    await screen.findByText('5521988887777')

    fireEvent.change(screen.getByPlaceholderText('Buscar contato'), {
      target: { value: 'ana' },
    })
    await waitFor(() => expect(screen.queryByText('5521988887777')).toBeNull())
    expect(
      fetchSpy.mock.calls.some(([url]) =>
        String(url).includes('?search=ana&limit='),
      ),
    ).toBe(true)
  })

  it('creates a contact, dropping empty optional fields', async () => {
    const fetchSpy = setup([
      { method: 'POST', match: BASE, data: contact({ id: 'c3' }) },
    ])
    renderWithQuery(<WhatsappContactsPage workspaceId='ws_1' />)
    await screen.findByText('Ana Souza')

    fireEvent.click(screen.getByRole('button', { name: 'Novo contato' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Número (DDD + número)'), {
      target: { value: '5511977776666' },
    })
    fireEvent.change(within(dialog).getByLabelText('Nome'), {
      target: { value: 'Bruno' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }))

    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Contato cadastrado'),
    )
    expect(fetchBody(fetchSpy, BASE)).toEqual({
      waId: '5511977776666',
      name: 'Bruno',
    })
  })

  it('does not submit a contact without a number', async () => {
    const fetchSpy = setup()
    renderWithQuery(<WhatsappContactsPage workspaceId='ws_1' />)
    await screen.findByText('Ana Souza')

    fireEvent.click(screen.getByRole('button', { name: 'Novo contato' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Nome'), {
      target: { value: 'Sem número' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }))

    await new Promise((r) => setTimeout(r, 50))
    expect(fetchBody(fetchSpy, BASE)).toBeUndefined()
  })

  it('edits a contact with the number locked', async () => {
    const fetchSpy = setup([
      { method: 'PATCH', match: `${BASE}/c1`, data: contact() },
    ])
    renderWithQuery(<WhatsappContactsPage workspaceId='ws_1' />)
    await screen.findByText('Ana Souza')

    fireEvent.click(screen.getAllByRole('button', { name: 'Editar' })[0])
    const dialog = await screen.findByRole('dialog')
    const number = within(dialog).getByLabelText(
      'Número (DDD + número)',
    ) as HTMLInputElement
    expect(number.value).toBe('(11) 91111-1111')
    expect(number.disabled).toBe(true)

    fireEvent.change(within(dialog).getByLabelText('Descrição / recado'), {
      target: { value: 'Prefere contato à tarde' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }))

    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Contato atualizado'),
    )
    expect(fetchBody(fetchSpy, `${BASE}/c1`, 'PATCH')).toEqual({
      name: 'Ana Souza',
      avatarUrl: null,
      description: 'Prefere contato à tarde',
    })
  })

  it('sends null for emptied fields so they are cleared', async () => {
    const fetchSpy = setup([
      { method: 'PATCH', match: `${BASE}/c1`, data: contact() },
    ])
    renderWithQuery(<WhatsappContactsPage workspaceId='ws_1' />)
    await screen.findByText('Ana Souza')

    fireEvent.click(screen.getAllByRole('button', { name: 'Editar' })[0])
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Nome'), {
      target: { value: '' },
    })
    fireEvent.change(within(dialog).getByLabelText('Descrição / recado'), {
      target: { value: '   ' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }))

    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Contato atualizado'),
    )
    expect(fetchBody(fetchSpy, `${BASE}/c1`, 'PATCH')).toEqual({
      name: null,
      avatarUrl: null,
      description: null,
    })
  })

  it('syncs the profile photo and reports provider limitations', async () => {
    setup([
      {
        method: 'POST',
        match: `${BASE}/c1/sync-avatar`,
        status: 400,
        error: 'Conexão Meta não suporta',
      },
    ])
    renderWithQuery(<WhatsappContactsPage workspaceId='ws_1' />)
    await screen.findByText('Ana Souza')

    fireEvent.click(
      screen.getAllByRole('button', { name: 'Buscar foto de perfil' })[0],
    )
    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    expect((notify.error.mock.calls[0][0] as Error).message).toBe(
      'Conexão Meta não suporta',
    )
  })

  it('confirms before removing, naming the contact (or number)', async () => {
    const fetchSpy = setup([
      { method: 'DELETE', match: `${BASE}/c2`, data: null },
    ])
    renderWithQuery(<WhatsappContactsPage workspaceId='ws_1' />)
    await screen.findByText('Ana Souza')

    fireEvent.click(screen.getAllByRole('button', { name: 'Remover' })[1])
    const alert = await screen.findByRole('alertdialog')
    expect(
      within(alert).getByText(/5521988887777 será removido da lista/),
    ).toBeTruthy()
    fireEvent.click(within(alert).getByRole('button', { name: 'Remover' }))

    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Contato removido'),
    )
    expect(
      fetchSpy.mock.calls.some(
        ([url, init]) =>
          init?.method === 'DELETE' && String(url).endsWith('/contacts/c2'),
      ),
    ).toBe(true)
  })

  describe('broadcast opt-out (LGPD)', () => {
    function renderAs(isPrivileged: boolean) {
      renderWithQuery(
        <WorkspacePermissionsProvider
          value={{ isPrivileged, permissions: null }}
        >
          <WhatsappContactsPage workspaceId='ws_1' />
        </WorkspacePermissionsProvider>,
      )
    }

    it('shows the opted-out state but hides the action from non-admins', async () => {
      setup(
        [],
        [
          contact({
            broadcastOptedOutAt: '2026-09-01T12:00:00.000Z',
            broadcastOptOutSource: 'KEYWORD',
          }),
        ],
      )
      renderAs(false)

      expect(await screen.findByText('Descadastrado')).toBeTruthy()
      expect(screen.queryByRole('button', { name: 'Reinscrever' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'Descadastrar' })).toBeNull()
    })

    it('lets an admin re-subscribe only after confirming the contact asked', async () => {
      const fetchSpy = setup(
        [
          {
            method: 'PUT',
            match: `${BASE}/c1/broadcast-opt-out`,
            data: contact(),
          },
        ],
        [
          contact({
            broadcastOptedOutAt: '2026-09-01T12:00:00.000Z',
            broadcastOptOutSource: 'KEYWORD',
          }),
        ],
      )
      renderAs(true)

      fireEvent.click(
        await screen.findByRole('button', { name: 'Reinscrever' }),
      )
      const alert = await screen.findByRole('alertdialog')
      const confirm = within(alert).getByRole('button', {
        name: 'Reinscrever',
      })
      expect(confirm.hasAttribute('disabled')).toBe(true)

      fireEvent.click(within(alert).getByRole('checkbox'))
      await waitFor(() => expect(confirm.hasAttribute('disabled')).toBe(false))
      fireEvent.click(confirm)

      await waitFor(() =>
        expect(notify.success).toHaveBeenCalledWith(
          'Contato reinscrito nas transmissões',
        ),
      )
      expect(
        fetchBody(fetchSpy, `${BASE}/c1/broadcast-opt-out`, 'PUT'),
      ).toEqual({
        optedOut: false,
        contactRequested: true,
      })
    })
  })
  describe('CRM link panel (ADR 0066)', () => {
    const LINKS = '/api/workspaces/ws_1/crm/customer-links/suggestions'
    const state = {
      kind: 'whatsapp-contact',
      id: 'c1',
      sourceName: 'Ana Souza',
      linked: { id: 'p1', name: 'Ana Souza', detail: 'ana@acme.com' },
      suggestions: [],
    }

    function renderWith(permissions: PermissionMap) {
      renderWithQuery(
        <WorkspacePermissionsProvider
          value={{ isPrivileged: false, permissions }}
        >
          <WhatsappContactsPage workspaceId='ws_1' />
        </WorkspacePermissionsProvider>,
      )
    }

    it('shows the CRM registration of the contact in the edit dialog', async () => {
      setup([{ match: LINKS, data: state }])
      renderWith({ contacts: ['VIEW', 'EDIT'], people: ['VIEW', 'EDIT'] })

      fireEvent.click(
        (await screen.findAllByRole('button', { name: 'Editar' }))[0],
      )
      const dialog = await screen.findByRole('dialog')
      const panel = await within(dialog).findByLabelText('Vínculo com o CRM')
      expect(within(panel).getByText('Cadastro no CRM')).toBeTruthy()
      expect(within(panel).getByText(/Ana Souza/)).toBeTruthy()
    })

    it('hides the panel from users who cannot edit CRM people', async () => {
      const fetchSpy = setup([{ match: LINKS, data: state }])
      renderWith({ contacts: ['VIEW', 'EDIT'], people: ['VIEW'] })

      fireEvent.click(
        (await screen.findAllByRole('button', { name: 'Editar' }))[0],
      )
      const dialog = await screen.findByRole('dialog')
      expect(
        within(dialog).getByLabelText('Número (DDD + número)'),
      ).toBeTruthy()
      expect(within(dialog).queryByLabelText('Vínculo com o CRM')).toBeNull()
      expect(
        fetchSpy.mock.calls.some(([url]) => String(url).includes(LINKS)),
      ).toBe(false)
    })
  })
})
