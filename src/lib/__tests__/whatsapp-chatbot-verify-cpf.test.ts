import { describe, expect, it, vi } from 'vitest'
import {
  defaultNodeData,
  SIMULATED_CPF,
} from '@/src/lib/whatsapp/chatbot/editor-model'
import {
  type ChatbotContext,
  parseChatbotState,
  resumeFlow,
  startFlow,
} from '@/src/lib/whatsapp/chatbot/engine'
import { matchesCpfEnding } from '@/src/lib/whatsapp/chatbot/text'
import {
  hasFlowErrors,
  nodeHandles,
  validateChatbotFlow,
} from '@/src/lib/whatsapp/chatbot/validate'
import {
  type ChatbotFlow,
  ChatbotFlowSchema,
} from '@/src/schemas/whatsapp-chatbot.schema'

const CPF = '52998224725'
const pos = { x: 0, y: 0 }
const edge = (source: string, sourceHandle: string, target: string) => ({
  id: `${source}-${sourceHandle}`,
  source,
  sourceHandle,
  target,
})

function ctx(cpf: string | null = CPF): ChatbotContext {
  return {
    contact: { name: 'Ana', phone: '5511999990000' },
    callWebhook: vi.fn(async () => ({ ok: true as const, json: {} })),
    readContactField: vi.fn(async () => cpf),
  }
}

function cpfFlow(
  options: { handles?: string[]; data?: object } = {},
): ChatbotFlow {
  const { handles = ['next'], data = {} } = options
  const message = (id: string) => ({
    id,
    type: 'message',
    position: pos,
    data: { text: id },
  })
  return ChatbotFlowSchema.parse({
    nodes: [
      { id: 'start', type: 'start', position: pos, data: {} },
      {
        id: 'cpf',
        type: 'verify-cpf',
        position: pos,
        data: {
          text: 'Final do CPF, {{contact_name}}?',
          fieldId: 'f1',
          ...data,
        },
      },
      ...handles.map(message),
    ],
    edges: [
      edge('start', 'next', 'cpf'),
      ...handles.map((handle) => edge('cpf', handle, handle)),
    ],
  })
}

async function answer(flow: ChatbotFlow, ...texts: string[]) {
  const context = ctx()
  let run = await startFlow(flow, context, { text: 'Confirmar identidade' })
  for (const text of texts) {
    run = await resumeFlow(
      flow,
      parseChatbotState(JSON.parse(JSON.stringify(run.state))),
      { text },
      context,
    )
  }
  return run
}

describe('verify-cpf block', () => {
  it('asks for the digits and waits', async () => {
    const context = ctx()
    const run = await startFlow(cpfFlow(), context)
    expect(context.readContactField).toHaveBeenCalledWith('f1')
    expect(run.status).toBe('WAITING')
    expect(run.outputs).toEqual([{ kind: 'text', text: 'Final do CPF, Ana?' }])
    expect(run.state.awaiting).toEqual({
      kind: 'verify-cpf',
      nodeId: 'cpf',
      attempts: 0,
    })
  })

  it.each(['25', ' 2 5 ', 'final 25', '529.982.247-25'])(
    'confirms the answer %j',
    async (text) => {
      const run = await answer(cpfFlow(), text)
      expect(run.outputs).toEqual([{ kind: 'text', text: 'next' }])
      expect(run.exited).toContain('cpf')
    },
  )

  it('asks again on a wrong answer, then confirms', async () => {
    const flow = cpfFlow({ data: { errorText: 'Tente de novo' } })
    const wrong = await answer(flow, '99')
    expect(wrong.status).toBe('WAITING')
    expect(wrong.outputs).toEqual([{ kind: 'text', text: 'Tente de novo' }])
    expect(wrong.state.awaiting).toMatchObject({ attempts: 1 })

    const right = await answer(flow, '99', '25')
    expect(right.outputs).toEqual([{ kind: 'text', text: 'next' }])
  })

  it('hands off to a person when the attempts run out', async () => {
    const run = await answer(cpfFlow(), '99', '98')
    expect(run.status).toBe('HANDED_OFF_HUMAN')
    expect(run.endReason).toBe('cpf_mismatch')
  })

  it('takes the "invalid" exit when it is drawn', async () => {
    const run = await answer(
      cpfFlow({ handles: ['next', 'invalid'], data: { maxAttempts: 1 } }),
      '99',
    )
    expect(run.outputs).toEqual([{ kind: 'text', text: 'invalid' }])
  })

  it.each([null, '', '123', '11111111111'])(
    'never asks nor confirms without a valid CPF on file (%j)',
    async (stored) => {
      const handoff = await startFlow(cpfFlow(), ctx(stored))
      expect(handoff.status).toBe('HANDED_OFF_HUMAN')
      expect(handoff.endReason).toBe('cpf_missing')

      const drawn = await startFlow(
        cpfFlow({ handles: ['next', 'missing'] }),
        ctx(stored),
      )
      expect(drawn.outputs).toEqual([{ kind: 'text', text: 'missing' }])
    },
  )

  it('does not confirm when the CPF is erased while waiting', async () => {
    const flow = cpfFlow({ handles: ['next', 'missing'] })
    const started = await startFlow(flow, ctx())
    const run = await resumeFlow(flow, started.state, { text: '25' }, ctx(null))
    expect(run.outputs).toEqual([{ kind: 'text', text: 'missing' }])
  })

  it('keeps the CPF and the typed digits out of the variables', async () => {
    const run = await answer(cpfFlow(), '99', '25')
    expect(run.state.variables).toEqual({
      contact_name: 'Ana',
      contact_phone: '5511999990000',
      last_message: 'Confirmar identidade',
    })
  })
})

describe('matchesCpfEnding', () => {
  it('needs exactly the digits asked for, or the whole CPF', () => {
    expect(matchesCpfEnding(CPF, '4725', 4)).toBe(true)
    expect(matchesCpfEnding(CPF, '25', 4)).toBe(false)
    expect(matchesCpfEnding(CPF, '725', 2)).toBe(false)
    expect(matchesCpfEnding(CPF, '', 2)).toBe(false)
    expect(matchesCpfEnding(CPF, CPF, 11)).toBe(true)
  })
})

describe('verify-cpf validation', () => {
  it('requires the field and the confirmed exit', () => {
    const [, node] = cpfFlow().nodes
    expect(nodeHandles(node)).toEqual(['next', 'invalid', 'missing'])
    expect(hasFlowErrors(validateChatbotFlow(cpfFlow()))).toBe(false)

    const messages = (flow: ChatbotFlow) =>
      validateChatbotFlow(flow).map((issue) => issue.message)
    expect(messages(cpfFlow({ data: { fieldId: '' } }))).toContain(
      'Confirmar CPF: escolha o campo do contato',
    )
    expect(messages(cpfFlow({ handles: ['invalid'] }))).toContain(
      'Confirmar CPF: há uma saída sem destino',
    )
  })

  it('starts from a savable draft and simulates with a valid CPF', async () => {
    const node = {
      id: 'n',
      type: 'verify-cpf',
      position: pos,
      data: defaultNodeData('verify-cpf'),
    }
    expect(
      ChatbotFlowSchema.safeParse({ nodes: [node], edges: [] }).success,
    ).toBe(true)
    const run = await startFlow(cpfFlow(), ctx(SIMULATED_CPF))
    expect(run.status).toBe('WAITING')
  })
})
