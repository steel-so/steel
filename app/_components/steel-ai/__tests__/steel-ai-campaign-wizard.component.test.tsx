import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { fetchBody, mockFetch } from '@/src/__tests__/component-utils'
import { SteelAiCampaignWizard } from '../steel-ai-campaign-wizard'
import { renderSteelAi } from './steel-ai-test-utils'

const template = (id: string) => ({
  id,
  name: `Modelo ${id}`,
  language: 'pt_BR',
  category: 'MARKETING',
  status: 'APPROVED',
  quality: 'GREEN',
  headerFormat: null,
  headerMediaUrl: null,
  buttons: [] as { type: string; label: string }[],
  blockedReason: null,
  fields: {
    headerVariables: 0,
    bodyVariables: 0,
    bodyText: `Texto ${id}`,
    urlButtons: [] as number[],
  },
})

function options(connections: number, available = true) {
  return {
    emailTemplates: [
      { id: 'et1', name: 'Boas-vindas', subject: 'Olá', editor: 'v2' },
    ],
    forms: [],
    sites: [],
    customFields: [],
    mailingLists: [],
    whatsapp: {
      available,
      reason: null,
      connections: Array.from({ length: connections }, (_, i) => ({
        id: `c${i + 1}`,
        label: `Número ${i + 1}`,
        provider: 'META',
        phoneNumber: '+5500000000',
        templates: [template(`t${i + 1}`)],
      })),
    },
  }
}

const variableTemplate = {
  ...template('v1'),
  fields: {
    headerVariables: 0,
    bodyVariables: 1,
    bodyText: 'Oi {{1}}, veja a oferta',
    urlButtons: [0],
  },
  buttons: [{ type: 'URL', label: 'Ver oferta' }],
}

const lists = Array.from({ length: 13 }, (_, i) => ({
  id: `l${i + 1}`,
  name: `Lista ${i + 1}`,
  memberCount: (i + 1) * 10,
}))

function patchBodies(spy: ReturnType<typeof mockFetch>) {
  return spy.mock.calls
    .filter(
      ([url, init]) =>
        /\/crm\/campaigns\/c1$/.test(String(url)) && init?.method === 'PATCH',
    )
    .map(([, init]) => JSON.parse(String(init?.body)))
}

function routes(opts: ReturnType<typeof options>, draft?: object) {
  return [
    { match: '/crm/campaigns/options', data: opts },
    { match: '/crm/mailing-lists', data: lists },
    {
      match: '/crm/email-senders',
      data: { platformDomain: 'steel.test', verifiedDomains: [] },
    },
    {
      match: '/email-ai/campaign-copy',
      method: 'POST',
      data: { options: ['Assunto A', 'Assunto B'] },
    },
    { match: /\/crm\/campaigns\/c1$/, data: draft },
    { match: /\/crm\/campaigns$/, method: 'POST', data: { id: 'c1' } },
    {
      match: /\/crm\/campaigns\/c1$/,
      method: 'PATCH',
      handler: (_url: string, init?: RequestInit) => ({
        id: 'c1',
        status: 'DRAFT',
        ...JSON.parse(String(init?.body)),
      }),
    },
    { match: /\/crm\/campaigns$/, data: [] },
  ]
}

describe('<SteelAiCampaignWizard />', () => {
  beforeEach(() => window.localStorage.clear())

  it('offers only e-mail when WhatsApp is unavailable and shows progress', async () => {
    mockFetch(routes(options(0, false)))
    renderSteelAi(<SteelAiCampaignWizard campaignId={null} />)
    expect(await screen.findByRole('checkbox', { name: 'E-mail' })).toBeTruthy()
    expect(screen.queryByRole('checkbox', { name: 'WhatsApp' })).toBeNull()
    expect(screen.getByText('Passo 1')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Avançar' })).toHaveProperty(
      'disabled',
      true,
    )
  })

  it('starts empty and ignores a stored draft when the card has no campaign', async () => {
    window.localStorage.setItem('steel-ai:campaign-wizard:ws_1', 'c1')
    const spy = mockFetch(routes(options(0, false)))
    renderSteelAi(<SteelAiCampaignWizard campaignId={null} />)
    expect(await screen.findByRole('checkbox', { name: 'E-mail' })).toBeTruthy()
    expect(screen.getByText('Passo 1')).toBeTruthy()
    const calls = spy.mock.calls.map(([url]) => String(url))
    expect(calls.some((url) => /\/crm\/campaigns\/c1$/.test(url))).toBe(false)
  })

  it('runs e-mail only through the phases and creates only the draft', async () => {
    const user = userEvent.setup()
    const spy = mockFetch(routes(options(0, false)))
    renderSteelAi(<SteelAiCampaignWizard campaignId={null} />)
    await user.click(await screen.findByRole('checkbox', { name: 'E-mail' }))
    await user.click(screen.getByRole('button', { name: 'Avançar' }))
    await user.click(
      await screen.findByLabelText('Template de e-mail Boas-vindas'),
    )
    await user.click(await screen.findByLabelText('Assunto: Assunto A'))
    await user.click(screen.getByRole('button', { name: 'Avançar' }))
    expect(await screen.findByText('Link da campanha')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Avançar' }))
    await user.click(await screen.findByLabelText('Lista Lista 1'))
    await user.click(screen.getByRole('button', { name: 'Avançar' }))
    expect(await screen.findByText('Remetente e base legal')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Avançar' })).toHaveProperty(
      'disabled',
      true,
    )
    await user.type(await screen.findByLabelText('Remetente'), 'marketing')
    await user.selectOptions(
      screen.getByLabelText('Base legal (LGPD)'),
      'LEGITIMATE_INTEREST',
    )
    await user.click(screen.getByRole('button', { name: 'Avançar' }))
    expect(await screen.findByText('Resumo da campanha')).toBeTruthy()
    await user.clear(await screen.findByLabelText('Nome da campanha'))
    await user.type(screen.getByLabelText('Nome da campanha'), 'Black Friday')
    await user.click(screen.getByRole('button', { name: 'Criar rascunho' }))
    expect(await screen.findByText('Rascunho de campanha criado')).toBeTruthy()
    const calls = spy.mock.calls.map(([url]) => String(url))
    expect(calls.some((url) => /launch|schedule/.test(url))).toBe(false)
    expect(fetchBody(spy, /\/crm\/campaigns\/c1$/, 'PATCH')).toBeTruthy()
    const bodies = patchBodies(spy)
    expect(bodies).toContainEqual(
      expect.objectContaining({
        emailFrom: 'marketing@steel.test',
        emailLegalBasis: 'LEGITIMATE_INTEREST',
        whatsappLegalBasis: 'LEGITIMATE_INTEREST',
      }),
    )
    expect(bodies).toContainEqual(
      expect.objectContaining({ destinationType: null, externalUrl: null }),
    )
  })

  it('saves an external link destination for the e-mail', async () => {
    const user = userEvent.setup()
    const spy = mockFetch(
      routes(options(0, false), {
        id: 'c1',
        status: 'DRAFT',
        name: 'Nova campanha',
        emailEnabled: true,
        whatsappEnabled: false,
        emailTemplateId: 'et1',
        emailSubject: 'Olá',
        audience: { mailingListIds: ['l1'], allPeople: false, leadStages: [] },
        emailFrom: 'marketing@steel.test',
        emailLegalBasis: 'CONSENT',
      }),
    )
    renderSteelAi(<SteelAiCampaignWizard campaignId='c1' />)
    expect(await screen.findByText('Resumo da campanha')).toBeTruthy()
    const back = () =>
      user.click(
        screen.getByRole('button', { name: 'Voltar para a fase anterior' }),
      )
    await back()
    await back()
    await back()
    expect(await screen.findByText('Link da campanha')).toBeTruthy()
    await user.selectOptions(
      screen.getByLabelText('Destino do link'),
      'EXTERNAL_URL',
    )
    expect(screen.getByRole('button', { name: 'Avançar' })).toHaveProperty(
      'disabled',
      true,
    )
    await user.type(screen.getByLabelText('Link externo'), 'ftp://x.com')
    expect(screen.getByRole('button', { name: 'Avançar' })).toHaveProperty(
      'disabled',
      true,
    )
    await user.clear(screen.getByLabelText('Link externo'))
    await user.type(
      screen.getByLabelText('Link externo'),
      'https://x.com/oferta',
    )
    await user.click(screen.getByRole('button', { name: 'Avançar' }))
    await waitFor(() =>
      expect(patchBodies(spy)).toContainEqual(
        expect.objectContaining({
          destinationType: 'EXTERNAL_URL',
          externalUrl: 'https://x.com/oferta',
          formId: null,
        }),
      ),
    )
  })

  it('maps the template variables and asks for the link of a URL button', async () => {
    const user = userEvent.setup()
    const opts = options(1)
    opts.whatsapp.connections[0]?.templates.push(variableTemplate)
    const spy = mockFetch(routes(opts))
    renderSteelAi(<SteelAiCampaignWizard campaignId={null} />)
    await user.click(await screen.findByRole('checkbox', { name: 'WhatsApp' }))
    await user.click(screen.getByRole('button', { name: 'Avançar' }))
    await user.click(await screen.findByLabelText('Template Modelo v1'))
    const body = await screen.findByLabelText('Valor de Mensagem {{1}}')
    expect(screen.getByRole('button', { name: 'Avançar' })).toHaveProperty(
      'disabled',
      true,
    )
    await user.selectOptions(body, 'first_name')
    await user.click(screen.getByRole('button', { name: 'Avançar' }))
    expect(await screen.findByText('Link da campanha')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Avançar' })).toHaveProperty(
      'disabled',
      true,
    )
    await waitFor(() =>
      expect(patchBodies(spy)).toContainEqual(
        expect.objectContaining({
          whatsappTemplateId: 'v1',
          whatsappVariables: {
            header: {},
            body: { '1': { source: 'first_name' } },
            buttons: { '0': { source: 'link_code' } },
          },
        }),
      ),
    )
  })

  it('lists 13 lists with contact counts behind "mostrar mais"', async () => {
    const user = userEvent.setup()
    mockFetch(
      routes(options(0, false), {
        id: 'c1',
        status: 'DRAFT',
        name: 'Nova campanha',
        emailEnabled: true,
        whatsappEnabled: false,
        emailTemplateId: 'et1',
        emailSubject: 'Olá',
        whatsappConnectionId: null,
        whatsappTemplateId: null,
        audience: { mailingListIds: [], allPeople: false, leadStages: [] },
      }),
    )
    renderSteelAi(<SteelAiCampaignWizard campaignId='c1' />)
    expect(await screen.findByLabelText('Lista Lista 10')).toBeTruthy()
    expect(screen.getByText('100 contatos')).toBeTruthy()
    expect(screen.queryByLabelText('Lista Lista 13')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Mostrar mais listas' }))
    expect(await screen.findByLabelText('Lista Lista 13')).toBeTruthy()
    const create = screen.getByRole('link', { name: 'Criar lista nova' })
    expect(create.getAttribute('href')).toMatch(/\/crm\/mailing-lists$/)
  })

  it('picks the only WhatsApp number automatically and asks with several', async () => {
    const user = userEvent.setup()
    mockFetch(routes(options(1)))
    const { unmount } = renderSteelAi(<SteelAiCampaignWizard campaignId={null} />)
    await user.click(await screen.findByRole('checkbox', { name: 'WhatsApp' }))
    await user.click(screen.getByRole('button', { name: 'Avançar' }))
    expect(await screen.findByLabelText('Template Modelo t1')).toBeTruthy()
    expect(screen.queryByLabelText('Número do WhatsApp')).toBeNull()
    expect(screen.getByText('Texto t1')).toBeTruthy()
    unmount()

    window.localStorage.clear()
    mockFetch(routes(options(2)))
    renderSteelAi(<SteelAiCampaignWizard campaignId={null} />)
    await user.click(await screen.findByRole('checkbox', { name: 'WhatsApp' }))
    await user.click(screen.getByRole('button', { name: 'Avançar' }))
    expect(await screen.findByLabelText('Número do WhatsApp')).toBeTruthy()
  })

  it('reopens at the first incomplete phase of the saved draft', async () => {
    mockFetch(
      routes(options(1), {
        id: 'c1',
        status: 'DRAFT',
        name: 'Nova campanha',
        emailEnabled: true,
        whatsappEnabled: true,
        emailTemplateId: null,
        emailSubject: null,
        whatsappConnectionId: 'c1',
        whatsappTemplateId: null,
        audience: { mailingListIds: [], allPeople: false, leadStages: [] },
      }),
    )
    renderSteelAi(<SteelAiCampaignWizard campaignId='c1' />)
    await waitFor(() =>
      expect(screen.getByText('Template do WhatsApp')).toBeTruthy(),
    )
    expect(screen.getByText('2/7')).toBeTruthy()
  })
})
