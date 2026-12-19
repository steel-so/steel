import { describe, expect, it } from 'vitest'
import {
  CAMPAIGN_CARD_TOOLS,
  CAMPAIGN_READ_CARD_TOOLS,
  readCampaignCard,
} from '../ai/campaign/campaign-card'

describe('readCampaignCard()', () => {
  it('should build the preview card with only the masked sample fields', () => {
    const card = readCampaignCard(CAMPAIGN_CARD_TOOLS.preview, {
      totalEntries: 120,
      funnel: [
        { label: 'Cidade', totalEntries: 9000 },
        { label: 'Cargos de decisão', totalEntries: 120 },
        { label: 'sem total' },
      ],
      applied: {
        segment: { name: 'Clínicas SP', id: 'seg_secret' },
        cities: ['São Paulo'],
        employeeRanges: ['11,50'],
        titles: ['Diretor'],
        seniorities: ['director'],
        keywords: ['clinica'],
        naicsCodes: ['621'],
        sicCodes: ['8011'],
        droppedKeywords: ['x'],
      },
      sample: [
        {
          name: 'Ana S.',
          title: 'Diretora',
          organizationName: 'Clínica Sol',
          hasEmail: true,
          directPhone: 'MAYBE',
          alreadyImported: false,
          email: 'ana@sol.com',
          phone: '+5511999999999',
          apolloId: 'ap_1',
        },
      ],
    })
    expect(card).toEqual({
      kind: 'apollo_preview',
      totalEntries: 120,
      segment: 'Clínicas SP',
      segmentNotFound: false,
      cities: ['São Paulo'],
      employeeRanges: ['11,50'],
      titles: ['Diretor'],
      seniorities: ['director'],
      funnel: [
        { label: 'Cidade', totalEntries: 9000 },
        { label: 'Cargos de decisão', totalEntries: 120 },
      ],
      keywords: ['clinica'],
      naicsCodes: ['621'],
      sicCodes: ['8011'],
      droppedKeywords: ['x'],
      sample: [
        {
          name: 'Ana S.',
          title: 'Diretora',
          organizationName: 'Clínica Sol',
          hasEmail: true,
          directPhone: 'MAYBE',
          alreadyImported: false,
        },
      ],
    })
    const json = JSON.stringify(card)
    expect(json).not.toContain('ana@sol.com')
    expect(json).not.toContain('5511999999999')
    expect(json).not.toContain('ap_1')
    expect(json).not.toContain('seg_secret')
  })

  it('should cap the sample and normalize unknown phone values', () => {
    const sample = Array.from({ length: 30 }, (_, i) => ({
      name: `P${i}`,
      directPhone: 'weird',
    }))
    const card = readCampaignCard(CAMPAIGN_CARD_TOOLS.preview, {
      totalEntries: 30,
      sample,
    })
    expect(card?.kind === 'apollo_preview' && card.sample).toHaveLength(10)
    expect(card?.kind === 'apollo_preview' && card.sample[0].directPhone).toBe(
      'NO',
    )
  })

  it('should build the cost card keeping the unknown balance', () => {
    const card = readCampaignCard(CAMPAIGN_CARD_TOOLS.cost, {
      totalEntries: 500,
      quantity: 50,
      estimatedNew: 40,
      revealPhones: false,
      credits: { expected: 40, maxWithoutPhones: 40, max: 360 },
      balance: { known: false, credits: 99 },
      sampleChecked: 10,
    })
    expect(card).toEqual({
      kind: 'apollo_cost',
      totalEntries: 500,
      quantity: 50,
      estimatedNew: 40,
      revealPhones: false,
      credits: { expected: 40, maxWithoutPhones: 40, max: 360 },
      balance: { known: false, credits: null },
      sampleChecked: 10,
    })
  })

  it('should build the duplicates card with counts only', () => {
    const card = readCampaignCard(CAMPAIGN_CARD_TOOLS.duplicates, {
      sample: {
        totalEntries: 100,
        checked: 10,
        alreadyImported: 4,
        new: 6,
        estimatedNewTotal: 60,
      },
      provided: {
        emails: { total: 3, existing: 1, new: 2, keys: ['a@b.com'] },
        phones: { total: 0, existing: 0, new: 0 },
        domains: { total: 1, existing: 0, new: 1 },
        invalid: 2,
        ignoredGenericDomains: ['gmail.com'],
        notice: 'Aviso',
      },
    })
    expect(card).toMatchObject({
      kind: 'apollo_duplicates',
      sample: { alreadyImported: 4, estimatedNewTotal: 60 },
      provided: {
        emails: { total: 3, existing: 1, new: 2 },
        invalid: 2,
        ignoredGenericDomains: ['gmail.com'],
      },
    })
    expect(JSON.stringify(card)).not.toContain('a@b.com')
  })

  it('should build the import card from the proposal result', () => {
    expect(
      readCampaignCard(CAMPAIGN_CARD_TOOLS.import, {
        importId: 'imp_1',
        mailingListId: 'ml_1',
        listName: 'Clínicas',
        requested: 40,
        revealPhones: true,
        ceilingCredits: 360,
        extra: 'x',
      }),
    ).toEqual({
      kind: 'apollo_import',
      importId: 'imp_1',
      mailingListId: 'ml_1',
      listName: 'Clínicas',
      requested: 40,
      revealPhones: true,
      ceilingCredits: 360,
    })
    expect(readCampaignCard(CAMPAIGN_CARD_TOOLS.import, {})).toBeNull()
  })

  it('should build the draft card with where to complete each issue', () => {
    const card = readCampaignCard(CAMPAIGN_CARD_TOOLS.draft, {
      id: 'c1',
      name: 'Black Friday',
      channel: 'EMAIL',
      created: true,
      mailingListIds: ['a', 'b'],
      issues: [
        { step: 'SENDING', message: 'Falta domínio', fix: 'SENDING_DOMAINS' },
        { step: 'AUDIENCE', message: 'Sem lista' },
      ],
    })
    expect(card).toMatchObject({
      kind: 'campaign_draft',
      campaignId: 'c1',
      name: 'Black Friday',
      channel: 'EMAIL',
      created: true,
      lists: 2,
    })
    const issues = card?.kind === 'campaign_draft' ? card.issues : []
    expect(issues).toHaveLength(2)
    expect(issues[0]).toEqual({
      message: 'Falta domínio',
      where: 'Ajustes > Domínios de e-mail',
    })
    expect(issues[1].message).toBe('Sem lista')
    expect(issues[1].where).toBeTruthy()
  })

  it('should list both channels of a multichannel draft card', () => {
    const card = readCampaignCard(CAMPAIGN_CARD_TOOLS.draft, {
      id: 'c1',
      name: 'Boas-vindas',
      channel: 'EMAIL',
      channels: ['EMAIL', 'WHATSAPP', 'SMS'],
      created: true,
      mailingListIds: ['a'],
      issues: [],
    })
    expect(card).toMatchObject({
      kind: 'campaign_draft',
      channel: 'EMAIL',
      channels: ['EMAIL', 'WHATSAPP'],
    })
  })

  it('should build the launch card', () => {
    expect(
      readCampaignCard(CAMPAIGN_CARD_TOOLS.launch, {
        id: 'c1',
        name: 'Black Friday',
        status: 'SCHEDULED',
        messages: 12,
      }),
    ).toEqual({
      kind: 'campaign_launch',
      campaignId: 'c1',
      name: 'Black Friday',
      status: 'SCHEDULED',
      messages: 12,
    })
  })

  it('should build the wizard card with the draft to resume, if any', () => {
    expect(
      readCampaignCard(CAMPAIGN_CARD_TOOLS.wizard, {
        wizard: true,
        campaignId: 'c1',
        secret: 'x',
      }),
    ).toEqual({ kind: 'campaign_wizard', campaignId: 'c1' })
    expect(
      readCampaignCard(CAMPAIGN_CARD_TOOLS.wizard, {
        wizard: true,
        campaignId: null,
      }),
    ).toEqual({ kind: 'campaign_wizard', campaignId: null })
    expect(readCampaignCard(CAMPAIGN_CARD_TOOLS.wizard, {})).toBeNull()
    expect(CAMPAIGN_READ_CARD_TOOLS.has(CAMPAIGN_CARD_TOOLS.wizard)).toBe(true)
  })

  it('should return null for other tools and malformed data', () => {
    expect(readCampaignCard('sd_list', { id: 'x', name: 'y' })).toBeNull()
    expect(readCampaignCard(CAMPAIGN_CARD_TOOLS.preview, null)).toBeNull()
    expect(readCampaignCard(CAMPAIGN_CARD_TOOLS.preview, [])).toBeNull()
    expect(readCampaignCard(CAMPAIGN_CARD_TOOLS.cost, { credits: 1 })).toBeNull()
    expect(CAMPAIGN_READ_CARD_TOOLS.has(CAMPAIGN_CARD_TOOLS.import)).toBe(false)
    expect(CAMPAIGN_READ_CARD_TOOLS.has(CAMPAIGN_CARD_TOOLS.preview)).toBe(true)
  })
})
