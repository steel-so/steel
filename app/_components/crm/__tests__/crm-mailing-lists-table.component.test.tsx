import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import { CrmMailingListsTable } from '../crm-mailing-lists-table'

const WS = 'ws_1'

const notify = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
}))
vi.mock('@/lib/notify', () => ({ notify }))
vi.mock('@/src/hooks/use-crm-workspace-lookups', () => {
  const kinds = [
    'users',
    'companies',
    'people',
    'opportunities',
    'pipelines',
    'stages',
    'products',
  ]
  return {
    useCrmWorkspaceLookups: () => ({
      lookups: {
        maps: Object.fromEntries(kinds.map((kind) => [kind, {}])),
        options: Object.fromEntries(kinds.map((kind) => [kind, []])),
      },
    }),
  }
})

const LIST = {
  id: 'l1',
  name: 'Clientes VIP',
  description: 'Quem mais compra',
  rating: null,
  archivedAt: null,
  memberCount: 1,
}
const MEMBERS = [
  {
    id: 'm1',
    email: 'ana@acme.com',
    phone: null,
    name: 'Ana',
    personId: null,
    status: 'ACTIVE',
    company: 'Acme',
    city: 'Recife',
    state: 'PE',
    origin: 'Apollo',
    temperature: 'HOT',
    leadStage: null,
    campaignsSent: 0,
    campaignsRead: 0,
  },
]
const FACETS = {
  companies: ['Acme'],
  locations: ['Recife - PE'],
  origins: ['Apollo'],
  counts: { ACTIVE: 1, INACTIVE: 0, BLOCKED: 0 },
}
const LEADS = [
  {
    id: 'd1',
    name: 'Ana',
    emails: ['ANA@acme.com'],
    phones: [],
    stage: 'RECEIVED',
  },
  {
    id: 'd2',
    name: 'Bruno',
    emails: ['bruno@acme.com'],
    phones: [],
    stage: 'QUALIFIED',
  },
  { id: 'd3', name: 'Sem email', emails: [], phones: [], stage: 'RECEIVED' },
  {
    id: 'd4',
    name: 'Carla',
    emails: ['carla@acme.com'],
    phones: [],
    stage: 'PROPOSAL_SENT',
  },
]

function setup(extra: Parameters<typeof mockFetch>[0] = []) {
  const spy = mockFetch([
    ...extra,
    {
      method: 'POST',
      match: /mailing-lists\/l1\/members$/,
      handler: (_u, init) => ({ id: 'mx', ...JSON.parse(String(init?.body)) }),
    },
    {
      method: 'POST',
      match: /mailing-lists\/l1\/import$/,
      handler: (_u, init) => {
        const n = JSON.parse(String(init?.body)).members.length
        return { added: n, skipped: 0, invalid: 0 }
      },
    },
    { method: 'DELETE', match: '/mailing-lists/l1/members/', data: null },
    { method: 'DELETE', match: /mailing-lists\/l1$/, data: null },
    { method: 'POST', match: /crm\/mailing-lists$/, data: { id: 'l2' } },
    {
      method: 'PATCH',
      match: /mailing-lists\/l1$/,
      handler: (_u, init) => ({ ...LIST, ...JSON.parse(String(init?.body)) }),
    },
    { match: '/mailing-lists/l1/facets', data: FACETS },
    { match: '/mailing-lists/l1/members', data: MEMBERS },
    { match: '/crm/mailing-lists', data: [LIST] },
    { match: '/crm/leads', data: LEADS },
  ])
  renderWithQuery(<CrmMailingListsTable workspaceId={WS} slug='acme' />)
  return spy
}

describe('<CrmMailingListsTable /> create', () => {
  it('requires a name', async () => {
    const spy = setup()
    fireEvent.click(screen.getByRole('button', { name: /nova lista/i }))
    fireEvent.click(await screen.findByRole('button', { name: 'Criar lista' }))
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith('Informe o nome da lista'),
    )
    expect(fetchBody(spy, /crm\/mailing-lists$/)).toBeUndefined()
  })

  it('creates the list with trimmed values and omits an empty description', async () => {
    const spy = setup()
    fireEvent.click(screen.getByRole('button', { name: /nova lista/i }))
    fireEvent.change(await screen.findByPlaceholderText('Ex: Clientes VIP'), {
      target: { value: '  Newsletter  ' },
    })
    fireEvent.change(
      screen.getByPlaceholderText(
        'Ex: Clientes que compraram mais de 3 vezes no último ano',
      ),
      {
        target: { value: '   ' },
      },
    )
    fireEvent.click(screen.getByRole('button', { name: 'Criar lista' }))

    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Lista criada'),
    )
    expect(fetchBody(spy, /crm\/mailing-lists$/)).toEqual({
      name: 'Newsletter',
    })
    await waitFor(() =>
      expect(screen.queryByPlaceholderText('Ex: Clientes VIP')).toBeNull(),
    )
    const urls = spy.mock.calls.map(([input]) => String(input))
    expect(urls.filter((url) => url.includes('mailing-lists//'))).toEqual([])
  })
})

async function chooseMenuItem(name: RegExp) {
  fireEvent.click(screen.getByRole('button', { name: 'Ações da lista' }))
  fireEvent.click(await screen.findByRole('menuitem', { name }))
}

describe('<CrmMailingListsTable /> detail', () => {
  async function openDetail() {
    fireEvent.click(await screen.findByText('Clientes VIP'))
    return screen.findByText('ana@acme.com')
  }

  it('shows the description and members, and removes a member', async () => {
    const spy = setup()
    await openDetail()
    expect(screen.getAllByText('Quem mais compra').length).toBeGreaterThan(0)
    expect(screen.getByText('ana@acme.com')).toBeTruthy()

    fireEvent.click(
      screen.getByRole('button', { name: 'Remover ana@acme.com da lista' }),
    )
    fireEvent.click(
      await screen.findByRole('button', { name: 'Remover e desqualificar' }),
    )
    await waitFor(() =>
      expect(
        spy.mock.calls.some(
          ([u, init]) =>
            String(u).endsWith('/members/m1') && init?.method === 'DELETE',
        ),
      ).toBe(true),
    )
  })

  it('shows the empty members state', async () => {
    setup([{ match: '/mailing-lists/l1/members', data: [] }])
    fireEvent.click(await screen.findByText('Clientes VIP'))
    expect(
      await screen.findByText(
        /Esta lista ainda não tem contatos\. Use as abas acima/,
      ),
    ).toBeTruthy()
  })

  it('lead picker hides existing members (case-insensitive) and leads without e-mail', async () => {
    const spy = setup()
    await openDetail()
    expect(await screen.findByText('Bruno')).toBeTruthy()
    expect(screen.getByText('Carla')).toBeTruthy()
    expect(screen.getByText('Lead qualificado')).toBeTruthy()
    expect(screen.queryByText('Sem email')).toBeNull()
    // "Ana" appears only as the existing member, not as a pickable lead.
    expect(screen.queryByText('ANA@acme.com')).toBeNull()

    const add = screen.getByRole('button', {
      name: 'Adicionar',
    }) as HTMLButtonElement
    expect(add.disabled).toBe(true)

    fireEvent.change(
      screen.getByPlaceholderText('Buscar lead por nome, e-mail ou empresa…'),
      { target: { value: 'carla' } },
    )
    expect(screen.queryByText('Bruno')).toBeNull()
    const carla = screen
      .getByText('Carla')
      .closest('label')
      ?.querySelector('input') as HTMLInputElement
    fireEvent.click(carla)
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar 1' }))

    await waitFor(() =>
      expect(fetchBody(spy, /l1\/import$/)).toEqual({
        members: [{ leadId: 'd4', email: 'carla@acme.com', name: 'Carla' }],
      }),
    )
    expect(fetchBody(spy, /l1\/members$/)).toBeUndefined()
  })

  function manyLeads(count: number) {
    return Array.from({ length: count }, (_, i) => ({
      id: `bulk${i}`,
      name: `Lead ${i}`,
      emails: [`lead${i}@bulk.com`],
      phones: [],
      stage: 'RECEIVED',
    }))
  }
  const importCalls = (spy: ReturnType<typeof mockFetch>) =>
    spy.mock.calls.filter(
      ([u, init]) => /l1\/import$/.test(String(u)) && init?.method === 'POST',
    )

  it('adds 100 selected leads in a single request', async () => {
    const spy = setup([{ match: '/crm/leads', data: manyLeads(100) }])
    await openDetail()
    fireEvent.click(
      await screen.findByRole('button', { name: 'Selecionar todos' }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar 100' }))

    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('100 contatos adicionados'),
    )
    expect(importCalls(spy)).toHaveLength(1)
    expect(fetchBody(spy, /l1\/import$/).members).toHaveLength(100)
    expect(
      spy.mock.calls
        .filter(([u]) => /l1\/members$/.test(String(u)) && true)
        .filter(([, init]) => init?.method === 'POST'),
    ).toHaveLength(0)
  })

  it('splits more than 100 leads into batches of 100', async () => {
    const spy = setup([{ match: '/crm/leads', data: manyLeads(250) }])
    await openDetail()
    fireEvent.click(
      await screen.findByRole('button', { name: 'Selecionar todos' }),
    )
    expect(screen.getByText('Entram em lotes de 100')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar 250' }))

    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('250 contatos adicionados'),
    )
    const sizes = importCalls(spy).map(
      ([, init]) => JSON.parse(String(init?.body)).members.length,
    )
    expect(sizes).toEqual([100, 100, 50])
  })

  it('pasted e-mails also go in one batched request', async () => {
    const spy = setup()
    await openDetail()
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: 'Colar e-mails' }))
    fireEvent.change(
      await screen.findByPlaceholderText(/Um e-mail por linha/),
      {
        target: { value: 'x@new.com, y@new.com\nz@new.com' },
      },
    )
    fireEvent.click(screen.getByRole('button', { name: 'Adicionar 3' }))

    await waitFor(() => expect(importCalls(spy)).toHaveLength(1))
    expect(fetchBody(spy, /l1\/import$/).members).toHaveLength(3)
  })

  it('removes the list and closes the panel', async () => {
    setup()
    await openDetail()
    await chooseMenuItem(/remover lista/i)
    fireEvent.click(
      (await screen.findAllByRole('button', { name: /remover lista/i })).at(
        -1,
      ) as HTMLElement,
    )
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Lista removida'),
    )
  })

  it('reports a failure when removing the list', async () => {
    setup([
      {
        method: 'DELETE',
        match: /mailing-lists\/l1$/,
        status: 403,
        error: 'Sem permissão',
      },
    ])
    await openDetail()
    await chooseMenuItem(/remover lista/i)
    fireEvent.click(
      (await screen.findAllByRole('button', { name: /remover lista/i })).at(
        -1,
      ) as HTMLElement,
    )
    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    expect((notify.error.mock.lastCall?.[0] as Error)?.message).toBe(
      'Sem permissão',
    )
  })

  it('shows the segmentation chips and the status tiles', async () => {
    setup()
    await openDetail()
    expect(screen.getByText('Acme')).toBeTruthy()
    expect(screen.getByText('Recife - PE')).toBeTruthy()
    expect(screen.getByText('Quente')).toBeTruthy()
    expect(await screen.findByText('Ativos')).toBeTruthy()
  })

  it('saves the rating when a score is picked', async () => {
    const spy = setup()
    await openDetail()
    fireEvent.click(screen.getByRole('button', { name: '7' }))
    await waitFor(() =>
      expect(fetchBody(spy, /mailing-lists\/l1$/, 'PATCH')).toEqual({
        rating: 7,
      }),
    )
  })

  it('archives the list from the actions menu', async () => {
    const spy = setup()
    await openDetail()
    await chooseMenuItem(/arquivar lista/i)
    await waitFor(() =>
      expect(fetchBody(spy, /mailing-lists\/l1$/, 'PATCH')).toEqual({
        archived: true,
      }),
    )
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Lista arquivada'),
    )
  })

  it('changes a member status', async () => {
    const spy = setup([
      {
        method: 'PATCH',
        match: /mailing-lists\/l1\/members\/m1$/,
        handler: (_u, init) => ({
          ...MEMBERS[0],
          ...JSON.parse(String(init?.body)),
        }),
      },
    ])
    await openDetail()
    const user = userEvent.setup()
    await user.click(
      screen.getByRole('combobox', { name: 'Status de ana@acme.com' }),
    )
    await user.click(await screen.findByRole('option', { name: /Bloqueado/ }))
    await waitFor(() =>
      expect(fetchBody(spy, /members\/m1$/, 'PATCH')).toEqual({
        status: 'BLOCKED',
      }),
    )
  })
})
