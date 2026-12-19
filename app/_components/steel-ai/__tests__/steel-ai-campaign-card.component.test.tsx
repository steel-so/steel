import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { mockFetch } from '@/src/__tests__/component-utils'
import type { AiCampaignCardDTO } from '@/types/steel-ai'
import { SteelAiCampaignCard } from '../steel-ai-campaign-card'
import { renderSteelAi } from './steel-ai-test-utils'

const previewCard: AiCampaignCardDTO = {
  kind: 'apollo_preview',
  totalEntries: 1200,
  segment: 'Clínicas',
  segmentNotFound: false,
  cities: ['São Paulo'],
  employeeRanges: [],
  titles: [],
  seniorities: ['director'],
  funnel: [
    { label: 'Cidade', totalEntries: 9000 },
    { label: 'Cargos de decisão', totalEntries: 1200 },
  ],
  keywords: ['clinica'],
  droppedKeywords: ['xyz'],
  sample: [
    {
      name: 'Ana S.',
      title: 'Diretora',
      organizationName: 'Clínica Sol',
      hasEmail: true,
      directPhone: 'MAYBE',
      alreadyImported: true,
    },
  ],
}

const costCard: AiCampaignCardDTO = {
  kind: 'apollo_cost',
  totalEntries: 500,
  quantity: 50,
  estimatedNew: 40,
  revealPhones: false,
  credits: { expected: 40, maxWithoutPhones: 40, max: 360 },
  balance: { known: false, credits: null },
  sampleChecked: 10,
}

describe('<SteelAiCampaignCard />', () => {
  it('shows the preview count and the masked sample without contacts', () => {
    renderSteelAi(<SteelAiCampaignCard card={previewCard} />)
    const card = screen.getByRole('region', {
      name: 'Prévia da prospecção no Apollo',
    })
    // The total shows in the summary and as the last funnel step.
    expect(within(card).getAllByText(/1\.200/).length).toBeGreaterThan(0)
    expect(within(card).getByText(/0 crédito gasto/)).toBeTruthy()
    expect(within(card).getByText('Ana S.')).toBeTruthy()
    expect(within(card).getByText('Tem e-mail')).toBeTruthy()
    expect(within(card).getByText('Celular: Possível')).toBeTruthy()
    expect(within(card).getByText('Já importado')).toBeTruthy()
    expect(within(card).getByText(/xyz/)).toBeTruthy()
    expect(card.textContent).not.toMatch(/@|\+55/)
  })

  it('warns when the preview segment is not in the active catalog', () => {
    renderSteelAi(
      <SteelAiCampaignCard
        card={{ ...previewCard, segmentNotFound: true } as AiCampaignCardDTO}
      />,
    )
    expect(screen.getByRole('alert').textContent).toMatch(/segmento/)
  })

  it('shows the cost as an estimate with both ceilings and the balance warning', () => {
    renderSteelAi(<SteelAiCampaignCard card={costCard} />)
    expect(screen.getByText(/Estimativa de créditos/)).toBeTruthy()
    expect(screen.getByText('40 (novos × 1)')).toBeTruthy()
    expect(screen.getByText('360 (novos × 9)')).toBeTruthy()
    expect(screen.getByRole('alert').textContent).toMatch(/Saldo desconhecido/)
  })

  it('shows the balance and no warning when it is known', () => {
    renderSteelAi(
      <SteelAiCampaignCard
        card={{
          ...costCard,
          balance: { known: true, credits: 2500 },
        }}
      />,
    )
    expect(screen.getByText('2.500')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('shows the duplicates counts', () => {
    renderSteelAi(
      <SteelAiCampaignCard
        card={{
          kind: 'apollo_duplicates',
          sample: {
            totalEntries: 100,
            checked: 10,
            alreadyImported: 4,
            new: 6,
            estimatedNewTotal: 60,
          },
          provided: null,
        }}
      />,
    )
    expect(screen.getByText('Já importadas do Apollo')).toBeTruthy()
    expect(screen.getByText('60')).toBeTruthy()
  })

  it('lists the draft pendings with where to complete them', () => {
    renderSteelAi(
      <SteelAiCampaignCard
        card={{
          kind: 'campaign_draft',
          campaignId: 'camp_1',
          name: 'Black Friday',
          channel: 'EMAIL',
          created: true,
          lists: 1,
          issues: [
            {
              message: 'Falta domínio de envio',
              where: 'Ajustes > Domínios de e-mail',
            },
          ],
        }}
      />,
    )
    expect(screen.getByText('Rascunho de campanha criado')).toBeTruthy()
    expect(screen.getByText('Black Friday')).toBeTruthy()
    expect(screen.getByText('E-mail')).toBeTruthy()
    expect(screen.getByText(/Falta domínio de envio/)).toBeTruthy()
    expect(
      screen.getByText(/complete em: Ajustes > Domínios de e-mail/),
    ).toBeTruthy()
    expect(
      screen.getByRole('link', { name: /Abrir o rascunho/ }).getAttribute('href'),
    ).toBe('/acme/crm/campaigns/camp_1')
  })

  it('shows both channels on a multichannel draft', () => {
    renderSteelAi(
      <SteelAiCampaignCard
        card={{
          kind: 'campaign_draft',
          campaignId: 'camp_2',
          name: 'Boas-vindas',
          channel: 'EMAIL',
          channels: ['EMAIL', 'WHATSAPP'],
          created: true,
          lists: 1,
          issues: [],
        }}
      />,
    )
    expect(screen.getByText('E-mail e WhatsApp')).toBeTruthy()
  })

  it('shows the launch result', () => {
    renderSteelAi(
      <SteelAiCampaignCard
        card={{
          kind: 'campaign_launch',
          campaignId: 'camp_1',
          name: 'Black Friday',
          status: 'RUNNING',
          messages: 12,
        }}
      />,
    )
    expect(screen.getByText('Disparo iniciado')).toBeTruthy()
    expect(screen.getByText('Iniciada')).toBeTruthy()
    expect(screen.getByText('12')).toBeTruthy()
  })

  it('shows the live import outcome: imported, ignored and credits', async () => {
    mockFetch([
      {
        method: 'GET',
        match: '/crm/apollo/imports',
        data: [
          {
            id: 'imp_1',
            status: 'DONE',
            createdCount: 30,
            skippedCount: 8,
            failedCount: 0,
            creditsConsumed: 38,
          },
        ],
      },
    ])
    renderSteelAi(
      <SteelAiCampaignCard
        card={{
          kind: 'apollo_import',
          importId: 'imp_1',
          mailingListId: 'ml_1',
          listName: 'Clínicas',
          requested: 40,
          revealPhones: false,
          ceilingCredits: 40,
        }}
      />,
    )
    expect(screen.getByText('40 (estimativa)')).toBeTruthy()
    await waitFor(() => expect(screen.getByText('Concluída')).toBeTruthy())
    expect(screen.getByText('30')).toBeTruthy()
    expect(screen.getByText('8')).toBeTruthy()
    expect(screen.getByText('38')).toBeTruthy()
    expect(
      screen.getByRole('link', { name: /Abrir as listas/ }).getAttribute('href'),
    ).toBe('/acme/crm/mailing-lists')
  })

  it('warns when the import failed', async () => {
    mockFetch([
      {
        method: 'GET',
        match: '/crm/apollo/imports',
        data: [
          {
            id: 'imp_1',
            status: 'FAILED',
            createdCount: 0,
            skippedCount: 0,
            failedCount: 5,
            creditsConsumed: 0,
          },
        ],
      },
    ])
    renderSteelAi(
      <SteelAiCampaignCard
        card={{
          kind: 'apollo_import',
          importId: 'imp_1',
          mailingListId: 'ml_1',
          listName: 'Clínicas',
          requested: 5,
          revealPhones: false,
          ceilingCredits: 5,
        }}
      />,
    )
    expect((await screen.findByRole('alert')).textContent).toMatch(/falhou/)
  })
})
