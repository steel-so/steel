import { describe, expect, it } from 'vitest'
import {
  LEAD_ORIGINS,
  leadOriginOr,
  normalizeLeadOrigin,
} from '@/src/lib/crm-lead-origin'

describe('normalizeLeadOrigin', () => {
  it('keeps canonical origins', () => {
    for (const origin of LEAD_ORIGINS) {
      expect(normalizeLeadOrigin(origin)).toBe(origin)
    }
  })

  it('folds case and accents', () => {
    expect(normalizeLeadOrigin('indicacao')).toBe('Indicação')
    expect(normalizeLeadOrigin(' LINKEDIN ')).toBe('LinkedIn')
  })

  it('maps legacy values', () => {
    expect(normalizeLeadOrigin('Importação CSV')).toBe('Importação de arquivo')
    expect(normalizeLeadOrigin('form')).toBe('Formulário do site')
    expect(normalizeLeadOrigin('Formulário WhatsApp: Promo')).toBe(
      'Formulário do site',
    )
    expect(normalizeLeadOrigin('integration')).toBe('Cadastro manual')
  })

  it('leaves unknown text for validation to reject', () => {
    expect(normalizeLeadOrigin('Feira de negócios')).toBe('Feira de negócios')
  })
})

describe('leadOriginOr', () => {
  it('falls back for unknown text', () => {
    expect(leadOriginOr('Feira', 'Indicação')).toBe('Indicação')
    expect(leadOriginOr('tiktok', 'Indicação')).toBe('TikTok')
  })
})
