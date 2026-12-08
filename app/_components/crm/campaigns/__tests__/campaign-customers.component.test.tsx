import { fireEvent, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import { CampaignCustomersAudience } from '../campaign-customers-audience'
import { type CampaignDraft, draftFromCampaign } from '../campaign-draft'
import { CampaignRecoveryCard } from '../campaign-recovery-card'
import { CrmCampaignsList } from '../crm-campaigns-list'
import { campaign, options, SLUG, WS } from './fixtures'

const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
vi.mock('@/lib/notify', () => ({
  notify: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}))

const kpis = {
  recipients: 0,
  emailSent: 0,
  emailDelivered: 0,
  emailOpened: 0,
  emailClicked: 0,
  emailFailed: 0,
  whatsappSent: 0,
  whatsappDelivered: 0,
  whatsappRead: 0,
  whatsappReplied: 0,
  whatsappFailed: 0,
  conversions: 0,
}

const PRESETS = [
  {
    id: 'winback-inactive',
    name: 'Recuperação de clientes inativos',
    description: 'Convida quem ficou inativo a voltar.',
    filters: { statuses: ['INACTIVE'] },
    emailSubject: 'Sentimos a sua falta',
    whatsappDelayHours: 48,
    maxAttemptsPerLead: 3,
  },
  {
    id: 'at-risk',
    name: 'Ativos em risco',
    description: 'Cuida de quem está esfriando.',
    filters: { statuses: ['ACTIVE'], atRisk: true },
    emailSubject: 'Tudo certo por aí?',
    whatsappDelayHours: 48,
    maxAttemptsPerLead: 2,
  },
]

const customersCampaign = {
  ...campaign({
    id: 'c9',
    name: 'Recuperação',
    audience: {
      mailingListIds: [],
      allPeople: false,
      leadStages: [],
      customers: { statuses: ['INACTIVE'] },
    } as never,
  }),
  kpis,
}

describe('CrmCampaignsList for customers', () => {
  it('should filter the customers campaigns and badge them', async () => {
    mockFetch([
      {
        match: `/api/workspaces/${WS}/crm/campaigns`,
        data: [
          { ...campaign({ name: 'Black Friday' }), kpis },
          customersCampaign,
        ],
      },
    ])
    renderWithQuery(<CrmCampaignsList workspaceId={WS} slug={SLUG} />)
    expect(await screen.findByText('Black Friday')).toBeTruthy()
    expect(screen.getByText('Recuperação')).toBeTruthy()

    fireEvent.click(screen.getByRole('tab', { name: /^Clientes/ }))
    await waitFor(() => expect(screen.queryByText('Black Friday')).toBeNull())
    expect(screen.getByText('Recuperação')).toBeTruthy()
  })

  it('should create a draft from a preset and open it', async () => {
    const spy = mockFetch([
      {
        method: 'POST',
        match: `/api/workspaces/${WS}/crm/campaigns/presets`,
        data: {
          id: 'p1',
          name: 'Recuperação de clientes inativos',
          slug: 'recuperacao',
          whatsappEnabled: true,
        },
      },
      { match: `/api/workspaces/${WS}/crm/campaigns/presets`, data: PRESETS },
      { match: `/api/workspaces/${WS}/crm/campaigns`, data: [] },
    ])
    renderWithQuery(<CrmCampaignsList workspaceId={WS} slug={SLUG} />)
    fireEvent.click(
      await screen.findByRole('button', { name: 'Campanhas para clientes' }),
    )
    expect(await screen.findByText('Ativos em risco')).toBeTruthy()

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Usar Recuperação de clientes inativos',
      }),
    )
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith(`/${SLUG}/crm/campaigns/p1`),
    )
    expect(fetchBody(spy, '/crm/campaigns/presets')).toEqual({
      presetId: 'winback-inactive',
    })
  })
})

describe('CampaignRecoveryCard', () => {
  it('should show the recovery figures and the recovered customers', async () => {
    mockFetch([
      {
        match: `/api/workspaces/${WS}/crm/campaigns/c9/recovery`,
        data: {
          enrolled: 4,
          wereInactive: 4,
          recovered: 1,
          reactivated: 1,
          wonDeal: 0,
          rate: 0.25,
          customers: [
            {
              customerId: 'cu1',
              name: 'Acme',
              reasons: ['REACTIVATED'],
              recoveredAt: '2026-12-10T12:00:00.000Z',
            },
          ],
        },
      },
    ])
    renderWithQuery(<CampaignRecoveryCard workspaceId={WS} campaignId='c9' />)
    expect(await screen.findByText('Clientes recuperados')).toBeTruthy()
    expect(screen.getByText('25%')).toBeTruthy()
    expect(screen.getByText('Acme')).toBeTruthy()
    expect(screen.getByText(/Voltou a ser ativo/)).toBeTruthy()
  })

  it('should show a dash for the rate without customers', async () => {
    mockFetch([
      {
        match: `/api/workspaces/${WS}/crm/campaigns/c9/recovery`,
        data: {
          enrolled: 0,
          wereInactive: 0,
          recovered: 0,
          reactivated: 0,
          wonDeal: 0,
          rate: null,
          customers: [],
        },
      },
    ])
    renderWithQuery(<CampaignRecoveryCard workspaceId={WS} campaignId='c9' />)
    expect(await screen.findByText('—')).toBeTruthy()
  })
})

describe('CampaignCustomersAudience', () => {
  function setup(initial: CampaignDraft) {
    mockFetch([{ match: `/api/workspaces/${WS}/crm/members`, data: [] }])
    const onChange = vi.fn()
    function Harness() {
      const [draft, setDraft] = useState(initial)
      return (
        <CampaignCustomersAudience
          workspaceId={WS}
          draft={draft}
          options={options()}
          onChange={(patch) => {
            onChange(patch)
            setDraft((d) => ({ ...d, ...patch }))
          }}
        />
      )
    }
    renderWithQuery(<Harness />)
    return onChange
  }

  it('should turn the source on and make the campaign a relationship one', () => {
    const onChange = setup(draftFromCampaign(campaign()))
    fireEvent.click(screen.getByRole('switch', { name: /^Falar com clientes/ }))
    const patch = onChange.mock.lastCall?.[0]
    expect(patch.purpose).toBe('RELATIONSHIP')
    expect(patch.audience.customers).toBeDefined()
  })

  it('should keep the purpose when a sales product was chosen', () => {
    const onChange = setup(draftFromCampaign(campaign({ productId: 'prod1' })))
    fireEvent.click(screen.getByRole('switch', { name: /^Falar com clientes/ }))
    expect(onChange.mock.lastCall?.[0]).not.toHaveProperty('purpose')
  })

  it('should edit the filters and drop the source when turned off', () => {
    const onChange = setup(draftFromCampaign(campaign()))
    fireEvent.click(screen.getByRole('switch', { name: /^Falar com clientes/ }))

    fireEvent.click(screen.getByRole('checkbox', { name: 'Inativos' }))
    expect(onChange.mock.lastCall?.[0].audience.customers.statuses).toEqual([
      'INACTIVE',
    ])

    fireEvent.change(screen.getByLabelText('Contrato vence em até (dias)'), {
      target: { value: '30' },
    })
    expect(
      onChange.mock.lastCall?.[0].audience.customers.contractExpiringInDays,
    ).toBe(30)

    fireEvent.click(screen.getByRole('switch', { name: /^Ativos em risco/ }))
    expect(onChange.mock.lastCall?.[0].audience.customers.atRisk).toBe(true)

    fireEvent.click(screen.getByRole('switch', { name: /^Falar com clientes/ }))
    expect(onChange.mock.lastCall?.[0].audience).not.toHaveProperty('customers')
  })
})
