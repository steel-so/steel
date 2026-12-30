import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import type { WhatsAppAiCampaignDTO } from '@/types/whatsapp-ai-campaign'
import { AiCampaignStepTemplate } from '../../ai-campaigns/ai-campaign-step-template'

vi.setConfig({ testTimeout: 20_000 })

const notify = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('@/lib/notify', () => ({ notify }))

const API = '/api/workspaces/ws_1/whatsapp'

function template(overrides: Record<string, unknown> = {}) {
  return {
    id: 'tpl_1',
    workspaceId: 'ws_1',
    connectionId: 'conn_1',
    name: 'apresentacao',
    language: 'pt_BR',
    category: 'MARKETING',
    status: 'APPROVED',
    components: [{ type: 'BODY', text: 'Olá! Quer conhecer?' }],
    quality: 'GREEN',
    qualityUpdatedAt: null,
    statusReason: null,
    headerFormat: null,
    headerMediaUrl: null,
    buttons: [
      { id: 'b1', type: 'REPLY', label: 'Quero conhecer', actions: [] },
      { id: 'b2', type: 'REPLY', label: 'Agora não', actions: [] },
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function campaign(
  overrides: Partial<WhatsAppAiCampaignDTO> = {},
): WhatsAppAiCampaignDTO {
  return {
    id: 'c1',
    name: 'Teste',
    objective: 'Apresentar',
    connectionId: 'conn_1',
    templateId: 'tpl_1',
    template: {
      id: 'tpl_1',
      name: 'apresentacao',
      language: 'pt_BR',
      status: 'APPROVED',
    },
    variables: { header: {}, body: {}, buttons: {} },
    headerMediaUrl: null,
    instructions: '',
    actions: [],
    intervalSeconds: 30,
    aiReplies: true,
    skipNoWhatsapp: false,
    teamId: null,
    status: 'PAUSED',
    lastSentAt: null,
    lastError: null,
    startedAt: null,
    finishedAt: null,
    createdAt: '2026-10-01T12:00:00.000Z',
    updatedAt: '2026-10-01T12:00:00.000Z',
    stats: {
      total: 0,
      pending: 0,
      sent: 0,
      failed: 0,
      skipped: 0,
      replied: 0,
      success: 0,
      failure: 0,
      closedWithoutOutcome: 0,
      open: 0,
    },
    problems: [],
    ...overrides,
  } as WhatsAppAiCampaignDTO
}

function setup(patchExtra: Parameters<typeof mockFetch>[0] = []) {
  notify.success.mockClear()
  notify.error.mockClear()
  return mockFetch([
    ...patchExtra,
    {
      method: 'PATCH',
      match: `${API}/templates/tpl_1/buttons`,
      data: template(),
    },
    { match: `${API}/ai-campaigns/c1/recipients`, data: { items: [] } },
    {
      match: `${API}/templates`,
      data: [
        template(),
        template({ id: 'tpl_2', name: 'sem_botoes', buttons: [] }),
        template({
          id: 'tpl_3',
          name: 'outro',
          buttons: [{ id: 'c1', type: 'REPLY', label: 'Sim', actions: [] }],
        }),
      ],
    },
  ])
}

function renderStep(c = campaign()) {
  return renderWithQuery(
    <AiCampaignStepTemplate workspaceId='ws_1' campaign={c} onDone={vi.fn()} />,
  )
}

async function addReplyAction() {
  fireEvent.click(
    await screen.findByRole('button', { name: 'Adicionar ação ao botão 1' }),
  )
  fireEvent.click(
    await screen.findByRole('menuitem', { name: /Responder automaticamente/ }),
  )
  await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
}

describe('<AiCampaignStepTemplate /> template buttons', () => {
  it('keeps the existing step and adds the buttons section with the notice', async () => {
    setup()
    renderStep()

    expect(await screen.findByText('Botões')).toBeTruthy()
    expect(screen.getByText('Template')).toBeTruthy()
    expect(screen.getByText('Prévia')).toBeTruthy()
    expect(
      screen.getByRole('button', { name: 'Salvar e continuar' }),
    ).toBeTruthy()
    expect(
      screen.getByText(
        'Estas ações valem para o template e para todas as campanhas que o usam.',
      ),
    ).toBeTruthy()
  })

  it('hides the section when the template has no buttons', async () => {
    setup()
    renderStep(campaign({ templateId: 'tpl_2' }))

    expect(await screen.findByText('Prévia')).toBeTruthy()
    await waitFor(() => expect(screen.queryByText('Botões')).toBeNull())
    expect(screen.queryByRole('button', { name: 'Salvar botões' })).toBeNull()
  })

  it('adds an action, refuses an empty one and saves on the template', async () => {
    const fetchSpy = setup()
    renderStep()
    await addReplyAction()

    fireEvent.click(screen.getByRole('button', { name: 'Salvar botões' }))
    expect(notify.error).toHaveBeenCalledWith(
      'Botão 1, ação 1: escreva a resposta',
    )

    fireEvent.change(screen.getByLabelText('Texto da resposta'), {
      target: { value: ' Legal! ' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar botões' }))
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Botões salvos'),
    )
    const body = fetchBody(
      fetchSpy,
      `${API}/templates/tpl_1/buttons`,
      'PATCH',
    ) as { buttons: { actions: unknown[] }[] }
    expect(body.buttons[0]?.actions).toEqual([
      { kind: 'REPLY', text: 'Legal!' },
    ])
  })

  it('refuses a webhook that is not https', async () => {
    setup()
    renderStep()
    fireEvent.click(
      await screen.findByRole('button', { name: 'Adicionar ação ao botão 1' }),
    )
    fireEvent.click(
      await screen.findByRole('menuitem', { name: /webhook|Chamar/i }),
    )
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
    const url = screen.getByPlaceholderText(/https:\/\//)
    fireEvent.change(url, { target: { value: 'http://x.test/hook' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar botões' }))
    expect(notify.error).toHaveBeenCalledWith(
      'Botão 1, ação 1: informe uma URL https válida',
    )
  })

  it('stops at 5 actions per button', async () => {
    const buttons = [
      {
        id: 'b1',
        type: 'REPLY',
        label: 'Quero conhecer',
        actions: Array.from({ length: 5 }, (_, i) => ({
          kind: 'REPLY',
          text: `r${i}`,
        })),
      },
    ]
    setup([
      {
        match: `${API}/templates`,
        data: [template({ buttons })],
      },
    ])
    renderStep()
    expect(await screen.findByText('Botões')).toBeTruthy()
    expect(
      screen.queryByRole('button', { name: 'Adicionar ação ao botão 1' }),
    ).toBeNull()
  })

  it('asks before discarding unsaved changes when switching template', async () => {
    setup()
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    renderStep()
    await addReplyAction()

    await user.click(screen.getByRole('combobox', { name: 'Template' }))
    await user.click(await screen.findByRole('option', { name: /outro/ }))
    await waitFor(() => expect(confirm).toHaveBeenCalled())
    // Declined: still on the first template, draft kept.
    expect(screen.getByLabelText('Texto da resposta')).toBeTruthy()

    confirm.mockReturnValue(true)
    await user.click(screen.getByRole('combobox', { name: 'Template' }))
    await user.click(await screen.findByRole('option', { name: /outro/ }))
    await waitFor(() =>
      expect(screen.queryByLabelText('Texto da resposta')).toBeNull(),
    )
    expect(screen.getByText('Sim')).toBeTruthy()
    confirm.mockRestore()
  })

  it('shows but does not edit the buttons while the campaign is running', async () => {
    setup()
    renderStep(campaign({ status: 'RUNNING' }))

    expect(await screen.findByText('Botões')).toBeTruthy()
    expect(
      screen.getByText('Pause a campanha para editar os botões.'),
    ).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Salvar botões' })).toBeNull()
    const section = screen.getByRole('region', { name: 'Botões do template' })
    expect(
      within(section)
        .getAllByRole('button')
        .every((button) => button.matches(':disabled')),
    ).toBe(true)
  })
})
