import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  type FetchRoute,
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import type { WhatsAppAiCampaignDTO } from '@/types/whatsapp-ai-campaign'
import type { WhatsAppContactDTO } from '@/types/whatsapp-contact'
import { actionDraftProblem } from '../ai-campaign-actions-editor'
import { WhatsappAiCampaignDetail } from '../ai-campaign-detail'
import { AiCampaignStepContacts } from '../ai-campaign-step-contacts'
import { WhatsappAiCampaignWizard } from '../ai-campaign-wizard'
import { WhatsappAiCampaignsPage } from '../ai-campaigns-page'

const push = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
}))
vi.setConfig({ testTimeout: 20_000 })

const notify = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('@/lib/notify', () => ({ notify }))

const BASE = '/api/workspaces/ws_1/whatsapp/ai-campaigns'

function campaign(
  overrides: Partial<WhatsAppAiCampaignDTO> = {},
): WhatsAppAiCampaignDTO {
  return {
    id: 'c1',
    name: 'Cobrança de outubro',
    objective: 'Lembrar dos boletos',
    connectionId: 'conn_1',
    templateId: 'tpl_1',
    template: {
      id: 'tpl_1',
      name: 'lembrete_boleto',
      language: 'pt_BR',
      status: 'APPROVED',
    },
    variables: { header: {}, body: {}, buttons: {} },
    headerMediaUrl: null,
    instructions: 'Seja cordial.',
    actions: [
      {
        id: 'a1',
        kind: 'TRANSFER_TEAM',
        label: 'Falar com o financeiro',
        when: 'Quando pedir segunda via',
        teamId: 'team_1',
      },
    ],
    intervalSeconds: 30,
    aiReplies: true,
    skipNoWhatsapp: true,
    teamId: null,
    status: 'PAUSED',
    lastSentAt: null,
    lastError: null,
    startedAt: null,
    finishedAt: null,
    createdAt: '2026-10-01T12:00:00.000Z',
    updatedAt: '2026-10-01T12:00:00.000Z',
    stats: {
      total: 10,
      pending: 6,
      sent: 4,
      failed: 0,
      skipped: 0,
      replied: 2,
      success: 1,
      failure: 0,
      closedWithoutOutcome: 0,
      open: 3,
    },
    problems: [],
    ...overrides,
  }
}

async function pickOption(name: string) {
  const option = within(await screen.findByRole('listbox')).getByRole(
    'option',
    { name },
  )
  fireEvent.pointerDown(option)
  fireEvent.click(option)
  await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull())
}

describe('<WhatsappAiCampaignsPage />', () => {
  function setup(list: WhatsAppAiCampaignDTO[], extra: FetchRoute[] = []) {
    return mockFetch([...extra, { match: BASE, data: list }])
  }

  it('lists campaigns and filters them by status', async () => {
    setup([
      campaign(),
      campaign({ id: 'c2', name: 'Pesquisa NPS', status: 'DRAFT' }),
    ])
    renderWithQuery(<WhatsappAiCampaignsPage workspaceId='ws_1' slug='acme' />)

    expect(await screen.findByText('Cobrança de outubro')).toBeTruthy()
    expect(screen.getByText('Pesquisa NPS')).toBeTruthy()

    const filters = screen.getByRole('group', { name: 'Filtrar por situação' })
    fireEvent.click(within(filters).getByRole('button', { name: 'Rascunho' }))
    expect(screen.queryByText('Cobrança de outubro')).toBeNull()
    expect(screen.getByText('Pesquisa NPS')).toBeTruthy()
  })

  it('shows the empty state', async () => {
    setup([])
    renderWithQuery(<WhatsappAiCampaignsPage workspaceId='ws_1' slug='acme' />)
    expect(await screen.findByText('Nenhuma campanha ainda')).toBeTruthy()
  })

  it('starts a paused campaign from its card', async () => {
    const fetchSpy = setup(
      [campaign()],
      [{ method: 'POST', match: `${BASE}/c1/play`, data: campaign() }],
    )
    renderWithQuery(<WhatsappAiCampaignsPage workspaceId='ws_1' slug='acme' />)
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Iniciar Cobrança de outubro',
      }),
    )
    await waitFor(() =>
      expect(
        fetchSpy.mock.calls.some(
          ([url, init]) =>
            String(url).includes(`${BASE}/c1/play`) && init?.method === 'POST',
        ),
      ).toBe(true),
    )
  })

  it('creates a campaign from a model and opens the wizard', async () => {
    const fetchSpy = setup(
      [],
      [
        {
          method: 'POST',
          match: BASE,
          data: campaign({ id: 'new_1', status: 'DRAFT' }),
        },
      ],
    )
    renderWithQuery(<WhatsappAiCampaignsPage workspaceId='ws_1' slug='acme' />)
    fireEvent.click(
      await screen.findByRole('button', { name: /Nova campanha/ }),
    )
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Nome'), {
      target: { value: 'Confirmação de consultas' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: /Agendamento/ }))
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Criar e configurar' }),
    )

    await waitFor(() =>
      expect(push).toHaveBeenCalledWith(
        '/acme/zap/campanhas-ia/new_1/editar?modelo=scheduling',
      ),
    )
    expect(fetchBody(fetchSpy, BASE)).toMatchObject({
      name: 'Confirmação de consultas',
    })
  })
})

describe('<WhatsappAiCampaignDetail />', () => {
  it('shows the numbers and pauses a running campaign', async () => {
    const running = campaign({ status: 'RUNNING' })
    const fetchSpy = mockFetch([
      { method: 'POST', match: `${BASE}/c1/pause`, data: running },
      { match: `${BASE}/c1/recipients`, data: { items: [], nextCursor: null } },
      { match: `${BASE}/c1/action-runs`, data: [] },
      { match: `${BASE}/c1`, data: running },
    ])
    renderWithQuery(
      <WhatsappAiCampaignDetail
        workspaceId='ws_1'
        slug='acme'
        campaignId='c1'
      />,
    )

    expect(await screen.findByText('Progresso dos envios')).toBeTruthy()
    expect(screen.getByText('4 de 10 · 40%', { exact: false })).toBeTruthy()
    expect(screen.getByText('Falar com o financeiro')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Pausar/ }))
    await waitFor(() =>
      expect(
        fetchSpy.mock.calls.some(([url]) =>
          String(url).includes(`${BASE}/c1/pause`),
        ),
      ).toBe(true),
    )
  })

  it('lists recipients with a link to their conversation', async () => {
    mockFetch([
      {
        match: `${BASE}/c1/recipients`,
        data: {
          items: [
            {
              id: 'r1',
              contactId: 'ct_1',
              contactName: 'Maria',
              waId: '5511999990000',
              contactCreatedAt: '2026-10-28T01:30:00.000Z',
              status: 'SENT',
              errorMessage: null,
              values: {},
              sentAt: '2026-10-01T13:00:00.000Z',
              repliedAt: null,
              conversationId: 'conv_1',
              conversationStatus: 'CLOSED',
              closeOutcome: 'SUCCESS',
            },
          ],
          nextCursor: null,
        },
      },
      { match: `${BASE}/c1/action-runs`, data: [] },
      { match: `${BASE}/c1`, data: campaign() },
    ])
    renderWithQuery(
      <WhatsappAiCampaignDetail
        workspaceId='ws_1'
        slug='acme'
        campaignId='c1'
      />,
    )

    const link = await screen.findByRole('link', { name: 'Deu certo' })
    expect(link.getAttribute('href')).toBe('/acme/zap?conversa=conv_1')
    expect(screen.getByText('Maria')).toBeTruthy()
    // Insertion date in São Paulo time (UTC already turned the day).
    expect(screen.getByText('27/10/2026 22:30')).toBeTruthy()
  })
})

describe('<WhatsappAiCampaignDetail /> quality gate', () => {
  const QUALITY_REASON =
    'Envios bloqueados pela qualidade: o número desta conexão está com qualidade "Baixa" (vermelha) na Meta. Aguarde a Meta recuperar a classificação.'

  function routesFor(data: WhatsAppAiCampaignDTO, extra: FetchRoute[] = []) {
    return mockFetch([
      ...extra,
      { match: `${BASE}/c1/recipients`, data: { items: [], nextCursor: null } },
      { match: `${BASE}/c1/action-runs`, data: [] },
      { match: `${BASE}/c1`, data },
    ])
  }

  function renderDetail() {
    renderWithQuery(
      <WhatsappAiCampaignDetail
        workspaceId='ws_1'
        slug='acme'
        campaignId='c1'
      />,
    )
  }

  it('shows the quality reason as a prominent alert on a campaign paused by the gate', async () => {
    routesFor(campaign({ status: 'PAUSED', lastError: QUALITY_REASON }))
    renderDetail()

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain(
      'Envios bloqueados pela qualidade do WhatsApp',
    )
    expect(alert.textContent).toContain('O número desta conexão')
    expect(alert.textContent).toContain('Aguarde a Meta recuperar')
    expect(screen.queryByText('Último erro:', { exact: false })).toBeNull()
  })

  it('keeps the generic last error for any other automatic pause', async () => {
    routesFor(
      campaign({ status: 'PAUSED', lastError: 'Limite de gasto atingido' }),
    )
    renderDetail()

    expect(await screen.findByText('Limite de gasto atingido')).toBeTruthy()
    expect(screen.getByText('Último erro:', { exact: false })).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('shows the server reason when starting is refused', async () => {
    notify.error.mockClear()
    routesFor(campaign({ status: 'PAUSED' }), [
      {
        method: 'POST',
        match: `${BASE}/c1/play`,
        status: 409,
        error: QUALITY_REASON,
      },
    ])
    renderDetail()

    fireEvent.click(await screen.findByRole('button', { name: /Continuar/ }))
    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    const [error] = notify.error.mock.calls[0]
    expect((error as Error).message).toBe(QUALITY_REASON)
  })
})

describe('<AiCampaignStepContacts /> "Inseridos hoje"', () => {
  function contact(id: string, extra: Partial<WhatsAppContactDTO> = {}) {
    return {
      id,
      workspaceId: 'ws_1',
      waId: `55119999900${id.slice(-2)}`,
      name: `Contato ${id}`,
      avatarUrl: null,
      description: null,
      hasWhatsapp: true,
      broadcastOptedOutAt: null,
      conversationCount: 0,
      createdAt: '2026-10-27T12:15:00.000Z',
      updatedAt: '2026-10-27T12:15:00.000Z',
      ...extra,
    } as unknown as WhatsAppContactDTO
  }

  it('filters by today and marks exactly the opted-in contacts of today', async () => {
    const contactsUrl = '/api/workspaces/ws_1/whatsapp/contacts'
    const fetchSpy = mockFetch([
      {
        method: 'POST',
        match: `${BASE}/c1/recipients`,
        data: { added: 2, rejected: 0, optedOut: 0 },
      },
      {
        match: `${contactsUrl}?created=today`,
        data: [
          contact('ct_01'),
          contact('ct_02'),
          contact('ct_03', { broadcastOptedOutAt: '2026-10-27T12:30:00.000Z' }),
        ],
      },
      {
        match: contactsUrl,
        data: [contact('ct_09', { createdAt: '2026-09-01T15:00:00.000Z' })],
      },
    ])
    renderWithQuery(
      <AiCampaignStepContacts
        workspaceId='ws_1'
        campaign={campaign()}
        onDone={vi.fn()}
      />,
    )

    expect(await screen.findByText('01/09/2026 12:00')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Inseridos hoje' }))
    expect(await screen.findByText('Contato ct_01')).toBeTruthy()
    expect(screen.queryByText('Contato ct_09')).toBeNull()
    expect(screen.getAllByText('27/10/2026 09:15')).toHaveLength(3)

    fireEvent.click(
      screen.getByRole('button', { name: 'Marcar só os filtrados (2)' }),
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Adicionar 2 selecionado(s)' }),
    )

    await waitFor(() =>
      expect(fetchBody(fetchSpy, `${BASE}/c1/recipients`)).toEqual({
        contactIds: ['ct_01', 'ct_02'],
      }),
    )
  })

  it('shows the reimport date instead of the creation date', async () => {
    mockFetch([
      {
        match: '/api/workspaces/ws_1/whatsapp/contacts',
        data: [
          contact('ct_07', {
            createdAt: '2026-09-01T15:00:00.000Z',
            importedAt: '2026-10-27T12:15:00.000Z',
          }),
        ],
      },
    ])
    renderWithQuery(
      <AiCampaignStepContacts
        workspaceId='ws_1'
        campaign={campaign()}
        onDone={vi.fn()}
      />,
    )

    expect(await screen.findByText('27/10/2026 09:15')).toBeTruthy()
    expect(screen.queryByText('01/09/2026 12:00')).toBeNull()
  })
})

describe('<AiCampaignStepContacts /> import', () => {
  it('sends where each column goes on the contact', async () => {
    const fetchSpy = mockFetch([
      {
        method: 'POST',
        match: `${BASE}/c1/recipients`,
        data: { ...campaign(), added: 1, requeued: 0, rejected: 0 },
      },
      {
        match: '/whatsapp/contact-fields',
        data: [
          { id: 'f_cpf', label: 'CPF', type: 'CPF', options: [] },
          { id: 'f_amount', label: 'Valor da parcela', type: 'TEXT' },
        ],
      },
      { match: '/whatsapp/contacts', data: [] },
      { match: BASE, data: [] },
    ])
    renderWithQuery(
      <AiCampaignStepContacts
        workspaceId='ws_1'
        campaign={campaign()}
        onDone={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('tab', { name: 'Importar planilha' }))
    const csv =
      'Nome;Telefone;CPF;Valor;Banco;Obs\nAna;5511999990000;52998224725;519,40;X;Y'
    const file = new File([csv], 'base.csv', { type: 'text/csv' })
    file.text = async () => csv
    fireEvent.change(await screen.findByLabelText('Planilha de contatos'), {
      target: { files: [file] },
    })

    fireEvent.click(await screen.findByRole('combobox', { name: 'Obs' }))
    await pickOption('Não salvar no contato')
    fireEvent.click(
      screen.getByRole('button', { name: 'Importar 1 contato(s)' }),
    )

    await waitFor(() =>
      expect(
        fetchBody(fetchSpy, `${BASE}/c1/recipients`, 'POST'),
      ).toMatchObject({
        contactFields: { CPF: 'f_cpf', Valor: 'f_amount', Banco: 'new' },
      }),
    )
  })
})

describe('<WhatsappAiCampaignWizard />', () => {
  function setup(data: WhatsAppAiCampaignDTO, extra: FetchRoute[] = []) {
    return mockFetch([
      ...extra,
      {
        match: '/api/workspaces/ws_1/whatsapp/connections',
        data: [
          {
            id: 'conn_1',
            provider: 'META',
            label: 'Comercial',
            phoneNumber: '+55 11 4000-0000',
          },
        ],
      },
      {
        match: '/api/workspaces/ws_1/whatsapp/business-hours',
        data: {
          enabled: true,
          start: '08:00',
          end: '18:00',
          days: [1, 2, 3, 4, 5],
          open: true,
          nextOpeningAt: null,
        },
      },
      { match: `${BASE}/c1`, data },
    ])
  }

  it('saves the basics and moves to the contacts step', async () => {
    const fetchSpy = setup(campaign({ status: 'DRAFT' }), [
      { method: 'PATCH', match: `${BASE}/c1`, data: campaign() },
      { match: '/whatsapp/contacts', data: [] },
      { match: '/whatsapp/teams', data: [{ id: 'team_1', name: 'Cobrança' }] },
    ])
    renderWithQuery(
      <WhatsappAiCampaignWizard
        workspaceId='ws_1'
        slug='acme'
        campaignId='c1'
      />,
    )

    const name = await screen.findByLabelText('Nome da campanha')
    fireEvent.change(name, { target: { value: 'Cobrança de novembro' } })
    fireEvent.click(screen.getByRole('combobox', { name: 'Equipe' }))
    await pickOption('Cobrança')
    fireEvent.click(screen.getByRole('button', { name: 'Salvar e continuar' }))

    await waitFor(() =>
      expect(fetchBody(fetchSpy, `${BASE}/c1`, 'PATCH')).toMatchObject({
        name: 'Cobrança de novembro',
        teamId: 'team_1',
      }),
    )
    await waitFor(() =>
      expect(
        screen
          .getByRole('button', { name: /Contatos/ })
          .getAttribute('aria-current'),
      ).toBe('step'),
    )
  })

  it('lists what is missing on the review step and blocks the start', async () => {
    setup(
      campaign({
        status: 'DRAFT',
        problems: ['Adicione contatos à campanha'],
      }),
    )
    renderWithQuery(
      <WhatsappAiCampaignWizard
        workspaceId='ws_1'
        slug='acme'
        campaignId='c1'
      />,
    )

    fireEvent.click(await screen.findByRole('button', { name: /Revisão/ }))
    expect(await screen.findByText('Adicione contatos à campanha')).toBeTruthy()
    expect(
      (
        screen.getByRole('button', {
          name: /Iniciar campanha/,
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true)
    expect(await screen.findByText(/08:00–18:00/)).toBeTruthy()
    expect(
      screen
        .getByRole('switch', { name: 'Pular números sem WhatsApp' })
        .getAttribute('aria-checked'),
    ).toBe('true')
  })

  it('starts a ready campaign from the review step', async () => {
    const fetchSpy = setup(campaign({ status: 'DRAFT' }), [
      {
        method: 'POST',
        match: `${BASE}/c1/play`,
        data: campaign({ status: 'RUNNING' }),
      },
    ])
    renderWithQuery(
      <WhatsappAiCampaignWizard
        workspaceId='ws_1'
        slug='acme'
        campaignId='c1'
      />,
    )

    fireEvent.click(await screen.findByRole('button', { name: /Revisão/ }))
    fireEvent.click(
      await screen.findByRole('button', { name: /Iniciar campanha/ }),
    )
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith('/acme/zap/campanhas-ia/c1'),
    )
    expect(
      fetchSpy.mock.calls.some(([url]) =>
        String(url).includes(`${BASE}/c1/play`),
      ),
    ).toBe(true)
  })
})

describe('actionDraftProblem', () => {
  const base = { id: 'a1', label: 'Transferir', when: 'Quando pedir' }

  it('requires a destination for transfers', () => {
    expect(actionDraftProblem({ ...base, kind: 'TRANSFER_USER' })).toMatch(
      /atendente/,
    )
    expect(
      actionDraftProblem({ ...base, kind: 'TRANSFER_USER', userId: 'u1' }),
    ).toBeNull()
  })

  it('requires a name and when to use it', () => {
    expect(
      actionDraftProblem({ ...base, label: ' ', kind: 'OPT_OUT' }),
    ).toMatch(/nome/)
    expect(actionDraftProblem({ ...base, when: '', kind: 'OPT_OUT' })).toMatch(
      /quando/,
    )
  })

  it('validates follow-up hours and webhook settings', () => {
    expect(
      actionDraftProblem({ ...base, kind: 'FOLLOW_UP', delayHours: 200 }),
    ).toMatch(/168/)
    expect(
      actionDraftProblem({ ...base, kind: 'WEBHOOK', url: 'http://x.test' }),
    ).toMatch(/https/)
    expect(
      actionDraftProblem({
        ...base,
        kind: 'WEBHOOK',
        url: 'https://x.test/hook',
        fields: [{ key: 'Valor', description: 'valor' }],
      }),
    ).toMatch(/campos/)
    expect(
      actionDraftProblem({
        ...base,
        kind: 'WEBHOOK',
        url: 'https://x.test/hook',
        fields: [{ key: 'valor', description: 'Valor combinado' }],
      }),
    ).toBeNull()
  })
})
