import { describe, expect, it } from 'vitest'
import {
  renderZapiText,
  resolveTemplateValues,
  ZAPI_TEXT_TOKENS,
} from '@/src/lib/crm-campaign/whatsapp-rules'
import {
  applyVariables,
  contactToVariables,
  EMAIL_VARIABLES,
} from '@/src/lib/crm-email-builder/variables'
import { CrmCampaignWhatsAppVariablesSchema } from '@/src/schemas/crm-campaign.schema'

const CTX = {
  name: 'Maria Souza',
  link: 'https://x.test/c/abc',
  linkCode: 'abc',
}

describe('customer variables of the e-mail builder', () => {
  it('should offer the two customer variables in the picker', () => {
    const keys = EMAIL_VARIABLES.filter((v) => v.pickable).map((v) => v.key)
    expect(keys).toContain('produto_contratado')
    expect(keys).toContain('vencimento_contrato')
  })

  it('should fill them from the contact', () => {
    const values = contactToVariables({
      email: 'maria@acme.com',
      name: 'Maria Souza',
      contractedProduct: 'Plano Pro',
      contractDueDate: '05/01/2027',
    })
    expect(
      applyVariables(
        'Seu {{produto_contratado}} vence em {{vencimento_contrato}}',
        values,
        'text',
      ),
    ).toBe('Seu Plano Pro vence em 05/01/2027')
  })

  it('should use the fallback when the contact is not a customer', () => {
    const values = contactToVariables({ email: 'a@b.com' })
    expect(
      applyVariables('{{produto_contratado|seu plano}}', values, 'text'),
    ).toBe('seu plano')
  })
})

describe('customer variables of the Z-API text', () => {
  it('should replace both tokens', () => {
    expect(
      renderZapiText(
        `Olá ${ZAPI_TEXT_TOKENS.firstName}, ${ZAPI_TEXT_TOKENS.contractedProduct} vence em ${ZAPI_TEXT_TOKENS.contractDueDate}`,
        {
          ...CTX,
          contractedProduct: 'Plano Pro',
          contractDueDate: '05/01/2027',
        },
      ),
    ).toBe('Olá Maria, Plano Pro vence em 05/01/2027')
  })

  it('should word the fallbacks for a contact with no data', () => {
    expect(
      renderZapiText('{produto_contratado} · {vencimento_contrato}', CTX),
    ).toBe('seu produto · em breve')
  })
})

describe('customer variables of the Meta template', () => {
  const fields = {
    header: { variableCount: 0 },
    body: { variableCount: 2 },
    urlButtonVariables: [],
  } as unknown as Parameters<typeof resolveTemplateValues>[0]

  it('should accept the new sources in the campaign variables', () => {
    const parsed = CrmCampaignWhatsAppVariablesSchema.safeParse({
      body: {
        '1': { source: 'contracted_product' },
        '2': { source: 'contract_due_date' },
      },
    })
    expect(parsed.success).toBe(true)
  })

  it('should resolve them for a customer and fall back otherwise', () => {
    const variables = CrmCampaignWhatsAppVariablesSchema.parse({
      body: {
        '1': { source: 'contracted_product' },
        '2': { source: 'contract_due_date' },
      },
    })
    expect(
      resolveTemplateValues(fields, variables, {
        ...CTX,
        contractedProduct: 'Plano Pro',
        contractDueDate: '05/01/2027',
      }).body,
    ).toEqual({ 1: 'Plano Pro', 2: '05/01/2027' })
    expect(resolveTemplateValues(fields, variables, CTX).body).toEqual({
      1: 'seu produto',
      2: 'em breve',
    })
  })
})
