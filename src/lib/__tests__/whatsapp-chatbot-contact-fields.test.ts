import { describe, expect, it, vi } from 'vitest'
import {
  contactFieldReferences,
  contactFieldValues,
  contactFieldVariables,
  interpolateMessage,
  isReadableContactField,
} from '@/src/lib/whatsapp/chatbot/contact-fields'
import {
  type ChatbotContext,
  resumeFlow,
  startFlow,
} from '@/src/lib/whatsapp/chatbot/engine'
import {
  type ChatbotFlow,
  ChatbotFlowSchema,
} from '@/src/schemas/whatsapp-chatbot.schema'

const position = { x: 0, y: 0 }
const edge = (source: string, sourceHandle: string, target: string) => ({
  id: `${source}-${sourceHandle}`,
  source,
  sourceHandle,
  target,
})

const billFlow: ChatbotFlow = ChatbotFlowSchema.parse({
  nodes: [
    { id: 'start', type: 'start', position, data: {} },
    {
      id: 'has',
      type: 'condition',
      position,
      data: {
        branches: [
          { id: 'none', variable: 'campo_valor', operator: 'is_empty' },
        ],
      },
    },
    {
      id: 'bill',
      type: 'menu',
      position,
      data: {
        text: 'Contrato: {{campo_contrato}}\nValor: R$ {{ campo_valor }}',
        options: [
          { id: 'pay', label: 'Pagar' },
          { id: 'no', label: 'Não' },
        ],
      },
    },
    { id: 'plain', type: 'end', position, data: { text: 'Sem detalhes' } },
    { id: 'end', type: 'end', position, data: { text: '{{campo_valor}}' } },
  ],
  edges: [
    edge('start', 'next', 'has'),
    edge('has', 'none', 'plain'),
    edge('has', 'else', 'bill'),
    edge('bill', 'pay', 'end'),
    edge('bill', 'no', 'end'),
  ],
})

const ctx = (contactFields?: Record<string, string>): ChatbotContext => ({
  contact: { name: 'Ana', phone: '5511999990000' },
  callWebhook: vi.fn(async () => ({ ok: true as const, json: {} })),
  contactFields,
})

const fields = { campo_contrato: '123', campo_valor: '350,00' }

describe('contact fields in a chatbot flow', () => {
  it('writes the fields in messages and menus without saving them', async () => {
    const first = await startFlow(billFlow, ctx(fields))
    expect(first.outputs).toMatchObject([
      { kind: 'menu', text: 'Contrato: 123\nValor: R$ 350,00' },
    ])
    const last = await resumeFlow(
      billFlow,
      first.state,
      { text: 'Pagar' },
      ctx(fields),
    )
    expect(last.outputs).toEqual([{ kind: 'text', text: '350,00' }])
    expect(JSON.stringify([first.state, last.state])).not.toContain('350,00')
  })

  it('sends a menu with the data there is', async () => {
    const run = await startFlow(billFlow, ctx({ campo_valor: '350,00' }))
    expect(run.outputs).toMatchObject([
      { kind: 'menu', text: 'Valor: R$ 350,00' },
    ])
  })

  it('writes them again when a menu is repeated', async () => {
    const first = await startFlow(billFlow, ctx(fields))
    const retry = await resumeFlow(
      billFlow,
      first.state,
      { text: '???' },
      ctx(fields),
    )
    expect(retry.outputs.at(-1)).toMatchObject({
      text: 'Contrato: 123\nValor: R$ 350,00',
    })
  })

  it.each<Record<string, string> | undefined>([
    undefined,
    {},
    { campo_contrato: '123' },
  ])(
    'lets a condition divert a contact without the field: %o',
    async (values) => {
      const run = await startFlow(billFlow, ctx(values))
      expect(run.outputs).toEqual([{ kind: 'text', text: 'Sem detalhes' }])
    },
  )

  it('prefers a flow variable of the same name', async () => {
    const run = await resumeFlow(
      billFlow,
      {
        started: true,
        awaiting: { kind: 'menu', nodeId: 'bill', attempts: 0 },
        variables: { campo_valor: 'da conversa' },
      },
      { text: 'Pagar' },
      ctx(fields),
    )
    expect(run.outputs).toEqual([{ kind: 'text', text: 'da conversa' }])
  })
})

describe('interpolateMessage', () => {
  const template =
    'Oi, {{contact_name}}!\n\nResumo:\n*Contrato:* {{campo_contrato}}\n*Valor:* R$ {{campo_valor}}\n\nComo quer seguir?'

  it('leaves out only the lines without data', () => {
    expect(
      interpolateMessage(template, { contact_name: 'Ana', campo_valor: '10' }),
    ).toBe('Oi, Ana!\n\nResumo:\n*Valor:* R$ 10\n\nComo quer seguir?')
  })

  it('closes the gap a removed paragraph leaves', () => {
    expect(interpolateMessage('A\n\n{{campo_valor}}\n\nB', {})).toBe('A\n\nB')
  })

  it('keeps a line that still has one of its fields', () => {
    expect(
      interpolateMessage('{{campo_a}} / {{campo_b}}', { campo_b: '2' }),
    ).toBe(' / 2')
  })

  it('never removes a line for an empty flow variable', () => {
    expect(interpolateMessage('Oi, {{contact_name}}!', {})).toBe('Oi, !')
  })
})

describe('contactFieldReferences', () => {
  it('finds names in texts and conditions, once per block', () => {
    expect(contactFieldReferences(billFlow)).toEqual([
      { nodeId: 'has', variable: 'campo_valor' },
      { nodeId: 'bill', variable: 'campo_contrato' },
      { nodeId: 'bill', variable: 'campo_valor' },
      { nodeId: 'end', variable: 'campo_valor' },
    ])
  })
})

describe('contactFieldValues', () => {
  const field = (id: string, key: string, type: 'TEXT' | 'DATE' | 'CPF') => ({
    id,
    key,
    type,
  })
  const row = (recordId: string, definitionId: string, value: unknown) => ({
    recordId,
    definitionId,
    value,
  })

  it('formats values and takes the first contact that has one', () => {
    expect(
      contactFieldValues(
        [
          field('f1', 'valor', 'TEXT'),
          field('f2', 'vencimento', 'DATE'),
          field('f3', 'parcela', 'TEXT'),
        ],
        [
          row('twin', 'f1', '999,00'),
          row('own', 'f1', '350,00'),
          row('own', 'f2', null),
          row('twin', 'f2', '2027-01-10'),
        ],
        ['own', 'twin'],
      ),
    ).toEqual({
      campo_valor: '350,00',
      campo_valor_qtd: '1',
      campo_vencimento: '10/01/2027',
    })
  })

  it.each([
    ['1234;4321', '1234, 4321', '2'],
    [' 1234 ; ;4321; ', '1234, 4321', '2'],
    ['1234', '1234', '1'],
    ['350,00;360,00', '350,00; 360,00', '2'],
    ['https://x.com/a;b', 'https://x.com/a;b', '1'],
  ])('reads %s as a list', (stored, shown, count) => {
    expect(
      contactFieldValues(
        [field('f1', 'parcelas', 'TEXT')],
        [row('own', 'f1', stored)],
        ['own'],
      ),
    ).toEqual({ campo_parcelas: shown, campo_parcelas_qtd: count })
  })

  it('ignores a cell with separators only', () => {
    expect(
      contactFieldValues(
        [field('f1', 'parcelas', 'TEXT')],
        [row('own', 'f1', ' ; ')],
        ['own'],
      ),
    ).toEqual({})
  })

  it('keeps the value of a field named like a count', () => {
    expect(
      contactFieldValues(
        [field('f1', 'parcelas', 'TEXT'), field('f2', 'parcelas_qtd', 'TEXT')],
        [row('own', 'f1', '1;2'), row('own', 'f2', '10')],
        ['own'],
      ),
    ).toMatchObject({ campo_parcelas_qtd: '10' })
  })

  it('offers a count only for text fields', () => {
    expect(contactFieldVariables(field('f1', 'parcelas', 'TEXT'))).toEqual([
      'campo_parcelas',
      'campo_parcelas_qtd',
    ])
    expect(contactFieldVariables(field('f1', 'venc', 'DATE'))).toEqual([
      'campo_venc',
    ])
    expect(contactFieldVariables(field('f1', 'cpf', 'CPF'))).toEqual([])
  })

  it('never exposes a CPF or CNPJ', () => {
    expect(
      contactFieldValues(
        [field('f1', 'cpf', 'CPF')],
        [row('own', 'f1', '52998224725')],
        ['own'],
      ),
    ).toEqual({})
    expect(isReadableContactField({ type: 'CNPJ' })).toBe(false)
  })
})
