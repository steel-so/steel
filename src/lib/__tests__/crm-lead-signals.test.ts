import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SIGNAL_POINTS,
  detectCommercialSignals,
  parseAiCommercialSignals,
  signalPoints,
  temperatureFromSignals,
} from '../crm-lead-signals'

const kinds = (...list: string[]) =>
  list.map((kind) => ({ kind })) as Parameters<typeof temperatureFromSignals>[0]

describe('temperatureFromSignals', () => {
  it('is cold without signals', () => {
    expect(temperatureFromSignals([])).toBe('COLD')
  })

  it('warms up with content interaction', () => {
    expect(temperatureFromSignals(kinds('newsletter_opened'))).toBe('WARM')
    expect(temperatureFromSignals(kinds('lead_replied'))).toBe('WARM')
  })

  it('heats up with product interest', () => {
    expect(
      temperatureFromSignals(kinds('lead_replied', 'product_interest')),
    ).toBe('HOT')
  })

  it('qualifies on any commercial request and never steps down on a lesser signal', () => {
    for (const kind of [
      'info_requested',
      'price_requested',
      'demo_requested',
      'proposal_requested',
    ]) {
      expect(temperatureFromSignals(kinds(kind, 'newsletter_opened'))).toBe(
        'QUALIFIED',
      )
    }
  })

  it('steps down one level per idle mark', () => {
    expect(
      temperatureFromSignals(kinds('price_requested', 'no_interaction')),
    ).toBe('HOT')
    expect(
      temperatureFromSignals(
        kinds('lead_replied', 'no_interaction', 'no_interaction'),
      ),
    ).toBe('COLD')
  })

  it('resets to cold on a refusal and recovers with later interest', () => {
    expect(
      temperatureFromSignals(kinds('price_requested', 'commercial_refusal')),
    ).toBe('COLD')
    expect(
      temperatureFromSignals(
        kinds('price_requested', 'commercial_refusal', 'lead_replied'),
      ),
    ).toBe('WARM')
  })
})

describe('signalPoints', () => {
  it('uses the default weight without a rule', () => {
    expect(signalPoints('price_requested', [])).toBe(
      DEFAULT_SIGNAL_POINTS.price_requested,
    )
  })

  it('uses the rule points, and zero when the rule is off', () => {
    expect(
      signalPoints('price_requested', [
        { field: 'price_requested', points: 7, active: true },
      ]),
    ).toBe(7)
    expect(
      signalPoints('price_requested', [
        { field: 'price_requested', points: 7, active: false },
      ]),
    ).toBe(0)
  })

  it('penalises absence and refusal by default', () => {
    expect(DEFAULT_SIGNAL_POINTS.no_interaction).toBeLessThan(0)
    expect(DEFAULT_SIGNAL_POINTS.commercial_refusal).toBeLessThan(0)
  })
})

describe('detectCommercialSignals', () => {
  it.each([
    ['Quanto custa o plano?', ['price_requested']],
    ['Podem me enviar uma proposta?', ['proposal_requested']],
    ['Gostaria de agendar uma demonstração', ['demo_requested']],
    ['Quero saber como funciona', ['info_requested']],
    ['Tenho interesse no produto', ['product_interest']],
    ['Bom dia', []],
  ])('reads %s', (text, expected) => {
    expect(detectCommercialSignals(text)).toEqual(expected)
  })

  it.each([
    'Agora não, obrigado',
    'Não preciso agora',
    'Não quero por enquanto',
    'No momento não tenho interesse',
    'Talvez depois, não quero agora',
  ])('does not read the postponement "%s" as a refusal', (text) => {
    expect(detectCommercialSignals(text)).not.toContain('commercial_refusal')
  })

  it.each([
    'Não tenho interesse',
    'Não preciso, obrigado',
    'Pare de enviar mensagens agora',
    'Me remova da lista por favor',
    'Já contratei com outra empresa',
  ])('keeps the clear refusal "%s"', (text) => {
    expect(detectCommercialSignals(text)).toEqual(['commercial_refusal'])
  })

  it.each([
    'Não preciso de suporte, quero vendas',
    'Não quero pagar caro, quanto custa?',
    'Não preciso de outro chip, quero o plano',
    'Não vou contratar hoje, mas me manda a proposta',
  ])('does not read the mixed ask "%s" as a refusal', (text) => {
    expect(detectCommercialSignals(text)).not.toContain('commercial_refusal')
  })

  it('keeps the commercial ask of a mixed message as a signal', () => {
    expect(
      detectCommercialSignals('Não quero pagar caro, quanto custa?'),
    ).toEqual(['price_requested'])
  })

  it('does not read a negated interest as interest', () => {
    expect(detectCommercialSignals('Não tenho interesse por enquanto')).toEqual(
      [],
    )
  })

  it.each([
    'Pode parar de enviar',
    'Pode parar de mandar mensagem por enquanto',
    'Já contratei com outra empresa, quero cancelar',
  ])('keeps the stop request "%s" as a refusal', (text) => {
    expect(detectCommercialSignals(text)).toEqual(['commercial_refusal'])
  })

  it.each([
    'Me deixa em paz',
    'Para de me mandar mensagem',
    'Parem de me ligar',
    'Chega de mensagens',
    'Remove meu número',
    'Tira da lista por favor',
    'Exclui meu contato',
    'Descadastra meu cadastro',
    'Pare',
    'Não me interessa',
    'Pode parar de me enviar',
    'Não tenho mais interesse',
    'Não me incomode',
    'Pare de me mandar mensagens',
    'Não gostaria de receber mais mensagens',
  ])('reads the firm refusal "%s"', (text) => {
    expect(detectCommercialSignals(text)).toEqual(['commercial_refusal'])
  })

  it.each([
    ['Me manda a proposta', ['proposal_requested']],
    ['Chega de dúvida, quero fechar', ['product_interest']],
    ['Pare, deixa eu ver o preço', ['price_requested']],
    ['Não me interessa por enquanto', []],
    ['Me tira uma dúvida sobre o preço', ['price_requested']],
    [
      'Não quero receber o catálogo, só me manda o preço',
      ['price_requested', 'info_requested'],
    ],
    [
      'Não gostaria de receber a proposta agora, mas quero o plano',
      ['proposal_requested'],
    ],
    ['Não quero receber mensagens por WhatsApp, pode mandar por e-mail?', []],
    ['Não me incomode agora, me chama depois', []],
    ['Não tenho mais interesse em outros produtos, mas quero o plano', []],
  ])('does not misread "%s"', (text, expected) => {
    expect(detectCommercialSignals(text)).toEqual(expected)
  })

  it('lets a refusal override the rest of the message', () => {
    expect(
      detectCommercialSignals('Não tenho interesse, não me mande proposta'),
    ).toEqual(['commercial_refusal'])
  })
})

describe('parseAiCommercialSignals', () => {
  it('keeps only known signals, once each', () => {
    expect(
      parseAiCommercialSignals([
        'price_requested',
        'price_requested',
        'newsletter_opened',
        'bogus',
      ]),
    ).toEqual(['price_requested'])
  })

  it('collapses to a refusal and tolerates garbage', () => {
    expect(
      parseAiCommercialSignals(['demo_requested', 'commercial_refusal']),
    ).toEqual(['commercial_refusal'])
    expect(parseAiCommercialSignals('x')).toEqual([])
  })
})
