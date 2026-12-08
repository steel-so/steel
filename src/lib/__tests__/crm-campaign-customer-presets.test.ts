import { describe, expect, it } from 'vitest'
import {
  CUSTOMER_CAMPAIGN_PRESETS,
  findCustomerCampaignPreset,
  presetEmailHtml,
} from '@/src/lib/crm-campaign/customer-presets'
import { applyVariables } from '@/src/lib/crm-email-builder/variables'
import {
  CRM_CUSTOMER_CAMPAIGN_PRESET_IDS,
  CrmCampaignCustomerFiltersSchema,
} from '@/src/schemas/crm-customer-campaign.schema'

describe('CUSTOMER_CAMPAIGN_PRESETS', () => {
  it('should offer one preset per id of the schema', () => {
    expect(CUSTOMER_CAMPAIGN_PRESETS.map((preset) => preset.id)).toEqual([
      ...CRM_CUSTOMER_CAMPAIGN_PRESET_IDS,
    ])
  })

  it('should carry valid audience filters', () => {
    for (const preset of CUSTOMER_CAMPAIGN_PRESETS) {
      expect(
        CrmCampaignCustomerFiltersSchema.safeParse(preset.filters).success,
      ).toBe(true)
    }
  })

  it('should recover the inactive customers', () => {
    expect(findCustomerCampaignPreset('winback-inactive')).toMatchObject({
      name: 'Recuperação de clientes inativos',
      filters: { statuses: ['INACTIVE'] },
    })
  })

  it('should reactivate the customers with an expired contract', () => {
    expect(
      findCustomerCampaignPreset('winback-expired-contract')?.filters,
    ).toMatchObject({ contractExpired: true })
  })

  it('should watch the active customers at risk', () => {
    expect(findCustomerCampaignPreset('at-risk')?.filters).toMatchObject({
      statuses: ['ACTIVE'],
      atRisk: true,
      noActivityDays: 60,
    })
  })

  it('should wait for the second channel and cap the attempts', () => {
    for (const preset of CUSTOMER_CAMPAIGN_PRESETS) {
      expect(preset.whatsappDelayHours).toBeGreaterThan(0)
      expect(preset.maxAttemptsPerLead).toBeGreaterThanOrEqual(1)
      expect(preset.maxAttemptsPerLead).toBeLessThanOrEqual(5)
    }
  })

  it('should return nothing for an unknown preset', () => {
    expect(findCustomerCampaignPreset('nope')).toBeUndefined()
  })
})

describe('presetEmailHtml', () => {
  it('should render the paragraphs with the e-mail variables intact', () => {
    const preset = findCustomerCampaignPreset('winback-expired-contract')
    if (!preset) throw new Error('preset missing')
    const html = presetEmailHtml(preset)
    expect(html).toContain('{{primeiro_nome}}')
    expect(html).toContain('{{produto_contratado}}')
    expect(html).toContain('{{vencimento_contrato}}')
  })

  it('should fill the customer variables of the builder', () => {
    const preset = findCustomerCampaignPreset('winback-expired-contract')
    if (!preset) throw new Error('preset missing')
    const text = applyVariables(
      presetEmailHtml(preset),
      {
        primeiro_nome: 'Maria',
        produto_contratado: 'Plano Pro',
        vencimento_contrato: '05/01/2027',
      },
      'html',
    )
    expect(text).toContain('Olá, Maria!')
    expect(text).toContain('Plano Pro')
    expect(text).toContain('05/01/2027')
    expect(text).not.toContain('{{')
  })
})
