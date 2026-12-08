import { describe, expect, it } from 'vitest'
import {
  hasCommercialIntent,
  isDemoMeetingTitle,
} from '@/src/lib/crm-commercial-intent'

describe('hasCommercialIntent', () => {
  it.each([
    'Quanto custa o plano?',
    'Qual o preço do sistema',
    'Pode me mandar um orçamento?',
    'Gostaria de uma demonstração',
    'quero contratar hoje',
    'Tenho interesse em fibra para minha empresa',
  ])('detects intent in %s', (text) => {
    expect(hasCommercialIntent(text)).toBe(true)
  })

  it.each([
    'Bom dia',
    'Obrigado, até logo',
    'Não quero comprar nada, obrigado',
    'Não tenho interesse em preço nenhum',
    '',
    null,
  ])('ignores %s', (text) => {
    expect(hasCommercialIntent(text)).toBe(false)
  })
})

describe('isDemoMeetingTitle', () => {
  it('recognises demo and meeting titles', () => {
    expect(isDemoMeetingTitle('Demo com a Acme')).toBe(true)
    expect(isDemoMeetingTitle('Reunião de apresentação')).toBe(true)
  })

  it('ignores other titles', () => {
    expect(isDemoMeetingTitle('Ligar para o cliente')).toBe(false)
    expect(isDemoMeetingTitle(null)).toBe(false)
  })
})
