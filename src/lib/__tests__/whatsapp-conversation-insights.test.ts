import { describe, expect, it } from 'vitest'
import {
  type ConversationInsights,
  formatInsightsForNotification,
  hasInsightsContent,
  matchCatalogProduct,
  parseInsightsResponse,
} from '@/src/lib/whatsapp/conversation-insights'

const base: ConversationInsights = {
  needs: [],
  questions: [],
  objections: [],
  buyIntent: 'NONE',
  interestProduct: null,
  interestProductId: null,
}

describe('parseInsightsResponse', () => {
  it('parses a full answer and trims the lists', () => {
    const parsed = parseInsightsResponse(
      JSON.stringify({
        needs: ['  internet   estável  ', '', 3],
        questions: ['Tem fidelidade?'],
        objections: ['Achou caro'],
        buyIntent: 'HIGH',
        interestProduct: ' Fibra 500 ',
      }),
    )
    expect(parsed).toEqual({
      needs: ['internet estável'],
      questions: ['Tem fidelidade?'],
      objections: ['Achou caro'],
      buyIntent: 'HIGH',
      interestProduct: 'Fibra 500',
      interestProductId: null,
    })
  })

  it('caps each list at five items', () => {
    const parsed = parseInsightsResponse(
      JSON.stringify({
        needs: ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
        buyIntent: 'LOW',
      }),
    )
    expect(parsed?.needs).toHaveLength(5)
  })

  it('rejects an unknown intent and invalid JSON', () => {
    expect(parseInsightsResponse('{"buyIntent":"MAYBE"}')).toBeNull()
    expect(parseInsightsResponse('nope')).toBeNull()
  })
})

describe('matchCatalogProduct', () => {
  const catalog = [{ id: 'p1', name: 'Fibra 500' }]
  it('matches ignoring case and spaces', () => {
    expect(matchCatalogProduct(' fibra 500 ', catalog)?.id).toBe('p1')
  })
  it('returns null for no name or no match', () => {
    expect(matchCatalogProduct(null, catalog)).toBeNull()
    expect(matchCatalogProduct('Telefonia', catalog)).toBeNull()
  })
})

describe('hasInsightsContent', () => {
  it('is false for an empty reading and true with any signal', () => {
    expect(hasInsightsContent(base)).toBe(false)
    expect(hasInsightsContent({ ...base, buyIntent: 'LOW' })).toBe(true)
    expect(hasInsightsContent({ ...base, objections: ['preço'] })).toBe(true)
  })
})

describe('formatInsightsForNotification', () => {
  it('lists product, intent, needs, questions and objections', () => {
    const text = formatInsightsForNotification({
      needs: ['internet estável'],
      questions: ['Tem fidelidade?', 'Instala quando?'],
      objections: ['Achou caro'],
      buyIntent: 'HIGH',
      interestProduct: 'Fibra 500',
      interestProductId: 'p1',
    })
    expect(text).toBe(
      [
        'Produto de interesse: Fibra 500',
        'Intenção de compra: alta',
        'Necessidades: internet estável',
        'Dúvidas: Tem fidelidade?; Instala quando?',
        'Objeções: Achou caro',
      ].join('\n'),
    )
  })

  it('skips empty sections', () => {
    expect(formatInsightsForNotification({ ...base, buyIntent: 'LOW' })).toBe(
      'Intenção de compra: baixa',
    )
  })
})
